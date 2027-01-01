package com.zhiyu.web;

import com.zhiyu.Problem;
import com.zhiyu.accounts.Accounts;
import com.zhiyu.accounts.Current;
import com.zhiyu.accounts.Mailer;
import com.zhiyu.accounts.RateLimit;
import com.zhiyu.store.Store;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 账户端点（register/login/logout/me + 找回）。登录类请求体一律 {@code {name,password}}，
 * 成功 200 返回 {@code {name}}；注册额外带一次性 {@code codes}（备用码明文，仅此时可见）。
 *
 * <p>会话只通过 {@code zhiyu_session} 这个 HttpOnly Cookie 传递：脚本读不到它，
 * 也就不会被 XSS 直接顺走登录态；SameSite=Lax 与 {@link GuardFilter} 的
 * Sec-Fetch 关口叠起来防 CSRF。
 *
 * <p>默认模式（未开账户）下只有 {@code GET /api/auth/me} 有意义——它恒 200，
 * 让前端启动流程无感通过；register/login/logout/recover 在这种模式下没有对象可认证，
 * 明确回 400 中文而不是假装成功，而且第一个动作就返回，既不碰账户库也不动限流计数。
 */
@RestController
public class AuthController {

    /** 小请求体上限：用户名 24 字符 + 密码 256 字符，8 KiB 绰绰有余。 */
    private static final long AUTH_BODY_LIMIT = 8 * 1024;
    /** 找回限流（design.md 决策 4 / 规格“找回限流”）：按账户 5 分钟 1 次，按来源 IP 每小时 5 次。 */
    static final int RECOVER_PER_NAME = 1;
    static final int RECOVER_PER_IP = 5;
    private static final String RECOVER_THROTTLED = "操作太频繁，请稍后再试。";
    private static final String NEED_RECOVER_FIELDS = "请填写用户名、备用码和新密码。";

    /** 邮件找回（可选通道）的统一回执：无论账户是否存在都这一句，不给枚举留缝。 */
    static final String FORGOT_MESSAGE =
            "若该用户名存在，重置邮件已发出，30 分钟内有效。请检查收件箱与垃圾箱。";
    private static final String MAIL_NOT_OPEN = "邮件找回尚未开通，请改用备用码找回。";
    private static final String BAD_RESET_LINK = "重置链接无效或已过期，请重新申请。";
    private static final String MAIL_SUBJECT = "知屿行舟 密码重置";
    private static final String MAIL_CHANGED_SUBJECT = "知屿行舟 密码已修改";
    private static final String MAIL_SUBJECT_EN = "ZhiYu Voyage password reset";
    private static final String MAIL_CHANGED_SUBJECT_EN = "ZhiYu Voyage password changed";
    /** 收件地址长度上限（RFC 5321 的邮箱上限），也是单次请求体里可能出现的最大邮箱。 */
    private static final int MAX_MAIL = 254;

    private final Accounts accounts;
    private final Store store;
    private final boolean openRegistration;
    private final Mailer mailer;
    private final String allowedHost;
    private final RateLimit perName = new RateLimit(RECOVER_PER_NAME, Duration.ofMinutes(5));
    private final RateLimit perIp = new RateLimit(RECOVER_PER_IP, Duration.ofHours(1));

    public AuthController(Accounts accounts, Store store, Mailer mailer,
                          @Value("${zhiyu.open-registration:}") String openRegistration,
                          @Value("${zhiyu.allowed.host:}") String allowedHost) {
        this.accounts = accounts;
        this.store = store;
        this.mailer = mailer;
        this.allowedHost = allowedHost == null ? "" : allowedHost.trim();
        this.openRegistration = Accounts.openRegistration(openRegistration);
    }

    /** 测试缝：找回限流按来源与账户累积，用例之间需要各自干净。 */
    public void resetRateLimits() {
        perName.reset();
        perIp.reset();
    }

    @PostMapping("/api/auth/register")
    public void register(HttpServletRequest request, HttpServletResponse response) throws IOException {
        requireOpen();
        Map<String, Object> body = Req.jsonObject(request, AUTH_BODY_LIMIT);
        // 注册可选留一个找回邮箱；留空则日后只能靠备用码找回。
        String uid = accounts.register(text(body, "name"), text(body, "password"), optionalMail(body));
        // 备用码只在注册这一刻随响应下发（规格“注册即得备用码”），此后任何接口都不再返回
        signIn(request, response, uid, accounts.nameOf(uid), accounts.issueRecoveryCodes(uid));
    }

    @PostMapping("/api/auth/login")
    public void login(HttpServletRequest request, HttpServletResponse response) throws IOException {
        requireOpen();
        Map<String, Object> body = Req.jsonObject(request, AUTH_BODY_LIMIT);
        String uid = accounts.login(text(body, "name"), text(body, "password"));
        signIn(request, response, uid, accounts.nameOf(uid), null);
    }

    /**
     * 备用码找回：{@code {name,code,password}} → 改密 → 吊销该用户全部会话与剩余备用码
     * → 回发新签发的一套 {@code {codes:[...5 个 XXXX-XXXX...]}}。
     *
     * <p>不认账号存在性：用户名不存在与备用码错回同一个 401 同一段文案。
     * 限流先于任何库查询，所以连“猜哪个用户名存在”都要按 IP 每小时 5 次的配额付账。
     */
    @PostMapping("/api/auth/recover")
    public void recover(HttpServletRequest request, HttpServletResponse response) throws IOException {
        requireOpen();
        if (!perIp.allow(AuthFilter.sourceIp(request))) {
            throw new Problem(RECOVER_THROTTLED, 429);
        }
        Map<String, Object> body = Req.jsonObject(request, AUTH_BODY_LIMIT);
        String name = text(body, "name", NEED_RECOVER_FIELDS);
        String code = text(body, "code", NEED_RECOVER_FIELDS);
        String password = text(body, "password", NEED_RECOVER_FIELDS);
        if (!perName.allow(throttleKey(name))) {
            throw new Problem(RECOVER_THROTTLED, 429);
        }
        List<String> codes = accounts.recover(name, code, password);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("codes", codes);
        ApiController.write(response, request, out);
    }

    /** 账户维度的限流键：用户名不区分大小写唯一，桶也按小写合并，换大小写刷不出额外配额。 */
    private static String throttleKey(String name) {
        return name.trim().toLowerCase(java.util.Locale.ROOT);
    }

    /**
     * 邮件找回（可选叠加通道）：{@code {name,mail?}} → 签发 30 分钟一次性令牌 → 发含链接的邮件。
     *
     * <p>没配 SMTP 凭据时第一个动作就回 503（前端的“收重置邮件”按钮此时根本不出现）；
     * 配了之后无论用户名存在与否都回同一段文案、同一个 200——不发信与不签发在响应上不可见。
     * 限流与 {@code /recover} 共用同一对桶：找回是一条通道，不该因为多开一个入口就翻倍配额。
     *
     * <p>令牌只出现在发给申请人自己邮箱的那条 URL 里，响应体与日志都不带它。
     */
    @PostMapping("/api/auth/forgot")
    public void forgot(HttpServletRequest request, HttpServletResponse response) throws IOException {
        requireOpen();
        if (!mailer.enabled()) {
            throw new Problem(MAIL_NOT_OPEN, 503);
        }
        if (!perIp.allow(AuthFilter.sourceIp(request))) {
            throw new Problem(RECOVER_THROTTLED, 429);
        }
        Map<String, Object> body = Req.jsonObject(request, AUTH_BODY_LIMIT);
        String name = text(body, "name", "请填写用户名。");
        if (!perName.allow(throttleKey(name))) {
            throw new Problem(RECOVER_THROTTLED, 429);
        }
        String uid = accounts.uidByName(name);
        // 安全铁律：重置链接只发往该账户注册时绑定的邮箱，绝不发往申请人当场填的地址——
        // 否则任何人拿别人的用户名 + 自己的邮箱即可劫持账户。未绑定邮箱则不发（响应仍同一文案）。
        String mail = uid == null ? null : accounts.emailOf(uid);
        if (uid != null && mail != null && !mail.isBlank()) {
            // 只有拿到可靠收件地址才真的挂一个活令牌，没人收的令牌不留 30 分钟窗口
            String token = accounts.issueResetToken(uid, mail);
            if (ApiMessages.prefersEnglish(request)) {
                mailer.send(mail, MAIL_SUBJECT_EN, resetMailEn(resetLink(request, token)));
            } else {
                mailer.send(mail, MAIL_SUBJECT, resetMail(resetLink(request, token)));
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("message", ApiMessages.localize(request, FORGOT_MESSAGE));
        ApiController.write(response, request, out);
    }

    /**
     * 凭邮件令牌设新密码：{@code {token,password}} → 改密 → 吊销全部会话、剩余令牌与备用码
     * → 给申请人补一封“密码已修改”通知。
     *
     * <p>口令形状先判再消费令牌：填错一次弱口令不该把 30 分钟的链接一起烧掉。
     * 令牌不认识/已过期/已用过都是同一句 400，不给“差一点就成”的反馈。
     */
    @PostMapping("/api/auth/reset")
    public void reset(HttpServletRequest request, HttpServletResponse response) throws IOException {
        requireOpen();
        Map<String, Object> body = Req.jsonObject(request, AUTH_BODY_LIMIT);
        String token = text(body, "token", BAD_RESET_LINK);
        String password = text(body, "password", "请填写新密码。");
        checkNewPassword(password);
        Accounts.ResetGrant grant = accounts.consumeResetToken(token);
        if (grant == null) {
            throw new Problem(BAD_RESET_LINK, 400);
        }
        accounts.resetPasswordByToken(grant.uid(), password);
        if (!grant.mail().isBlank()) {
            if (ApiMessages.prefersEnglish(request)) {
                mailer.send(grant.mail(), MAIL_CHANGED_SUBJECT_EN, changedMailEn());
            } else {
                mailer.send(grant.mail(), MAIL_CHANGED_SUBJECT, changedMail());
            }
        }
        // 会话已整体吊销，顺手把手里那枚废 Cookie 清掉，别让浏览器带着它反复碰壁
        response.addHeader("Set-Cookie", sessionCookie("", 0, https(request)));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("message", ApiMessages.localize(request, "密码已重置，请用新密码登录。"));
        ApiController.write(response, request, out);
    }

    /** 收件地址：缺省、超长、含控制字符或没有 @ 都按“没填”处理（不报错，避免探测行为差异）。 */
    private static String optionalMail(Map<String, Object> body) {
        Object value = body.get("mail");
        if (!(value instanceof String)) {
            return null;
        }
        String mail = ((String) value).trim();
        if (mail.isEmpty() || mail.codePointCount(0, mail.length()) > MAX_MAIL || mail.indexOf('@') < 0) {
            return null;
        }
        for (int i = 0; i < mail.length(); i++) {
            if (Character.isISOControl(mail.charAt(i)) || Character.isWhitespace(mail.charAt(i))) {
                return null;
            }
        }
        return mail;
    }

    /** 与账户内核同一套口令下限，只是提前到消费令牌之前判（文案保持一致）。 */
    private static void checkNewPassword(String password) {
        long length = password.codePoints().count();
        if (length < Accounts.MIN_PASSWORD) {
            throw new Problem("密码至少 " + Accounts.MIN_PASSWORD + " 个字符。", 400);
        }
        if (length > Accounts.MAX_PASSWORD) {
            throw new Problem("密码过长（最多 " + Accounts.MAX_PASSWORD + " 个字符）。", 400);
        }
        for (int i = 0; i < password.length(); i++) {
            if (Character.isISOControl(password.charAt(i))) {
                throw new Problem("密码不能包含控制字符。", 400);
            }
        }
    }

    /** 重置链接：站点根取 {@code ZHIYU_ALLOWED_HOST} 首项，没配则退回本次请求的 Host（本机自测用）。 */
    private String resetLink(HttpServletRequest request, String token) {
        return siteRoot(request) + "/#reset?t=" + token;
    }

    private String siteRoot(HttpServletRequest request) {
        for (String raw : allowedHost.split(",")) {
            String host = raw.trim();
            if (!host.isEmpty()) {
                return "https://" + host;
            }
        }
        String host = request.getHeader("Host");
        return host == null || host.isBlank()
                ? "https://zhiyuxingzhou.online" : "https://" + host.trim();
    }

    /** 重置邮件正文：朴素主题 + 一句话 + 链接，不含口令、哈希与备用码；30 分钟后自行失效。 */
    static String resetMail(String link) {
        return "<p>你在知屿行舟申请重置口令。</p>"
                + "<p><a href=\"" + link + "\">点这里重设密码</a></p>"
                + "<p>链接 30 分钟内有效，只用一次。若不是你本人申请，请忽略这封邮件，你的口令不会被改动。</p>";
    }

    /** 英文重置邮件正文（Accept-Language: en 时发送）；与中文版同义，不含任何凭据。 */
    static String resetMailEn(String link) {
        return "<p>You requested a password reset for ZhiYu Voyage.</p>"
                + "<p><a href=\"" + link + "\">Reset your password</a></p>"
                + "<p>The link is valid for 30 minutes and can be used once. "
                + "If you did not request this, ignore this email; your password will not be changed.</p>";
    }

    /** 改密成功通知：只有事实与提醒，同样不含任何凭据。 */
    static String changedMail() {
        return "<p>你的知屿行舟口令刚刚被修改。</p>"
                + "<p>如果这不是你本人的操作，请立刻用备用码重新找回并改回口令——本次重置已使原有登录状态与备用码全部失效。</p>";
    }

    /** 英文改密通知（Accept-Language: en 时发送）。 */
    static String changedMailEn() {
        return "<p>Your ZhiYu Voyage password was just changed.</p>"
                + "<p>If this was not you, immediately recover your account with a backup code and change "
                + "your password — this reset has invalidated all existing sign-ins and backup codes.</p>";
    }

    /**
     * 重新生成备用码（设置页动作，须已登录）：旧的一套全部作废，回发新一套明文 {@code {codes}}。
     * 与注册时的首次签发走同一条路（{@link Accounts#issueRecoveryCodes}），因此同样“只显示这一次”。
     */
    @PostMapping("/api/auth/codes")
    public void codes(HttpServletRequest request, HttpServletResponse response) throws IOException {
        requireOpen();
        String uid = Current.uid();
        if (uid == null) {
            AuthFilter.reject(request, response);
            return;
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("codes", accounts.issueRecoveryCodes(uid));
        ApiController.write(response, request, out);
    }

    /** 注册即登录 / 登录即发会话：下发 Cookie 并只回用户名（口令与哈希都不出境）。 */
    private void signIn(HttpServletRequest request, HttpServletResponse response, String uid, String name,
                        List<String> codes) throws IOException {
        if (uid == null || name == null) {
            throw new Problem("账户不存在。", 401);
        }
        String token = accounts.issueSession(uid);
        response.addHeader("Set-Cookie", sessionCookie(token, Accounts.SESSION_SECONDS, https(request)));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("name", name);
        if (codes != null) {
            out.put("codes", codes);
        }
        ApiController.write(response, request, out);
    }

    @PostMapping("/api/auth/logout")
    public void logout(HttpServletRequest request, HttpServletResponse response) throws IOException {
        String token = AuthFilter.sessionToken(request);
        if (openRegistration && token != null) {
            accounts.revokeSession(token);
        }
        // 无论是否认识这个令牌都清 Cookie 并回成功：登出必须是幂等的
        response.addHeader("Set-Cookie", sessionCookie("", 0, https(request)));
        ApiController.write(response, request, Map.of("ok", true));
    }

    /**
     * 绑定/更换找回邮箱：{@code {mail}} → 更新当前会话账户的邮箱（空串解绑）。
     * 必须已登录（uid 取自会话，不接受请求体里的用户名，否则又成劫持入口）。
     */
    @PostMapping("/api/auth/email")
    public void bindEmail(HttpServletRequest request, HttpServletResponse response) throws IOException {
        requireOpen();
        String uid = Current.uid();
        if (uid == null) {
            AuthFilter.write(request, response, 401, Map.of("login", true));
            return;
        }
        Map<String, Object> body = Req.jsonObject(request, AUTH_BODY_LIMIT);
        Object raw = body.get("mail");
        String mail = raw instanceof String ? (String) raw : "";
        accounts.bindEmail(uid, mail);
        ApiController.write(response, request, Map.of("ok", true, "mail", mail.trim()));
    }

    /**
     * 当前身份。账户模式看上下文（{@link Current} 由 {@link AuthFilter} 写入）；
     * 默认模式没有登录概念，直接回本机档案里的称呼，前端因此完全无感。
     */
    @GetMapping("/api/auth/me")
    public void me(HttpServletRequest request, HttpServletResponse response) throws IOException {
        if (!openRegistration) {
            ApiController.write(response, request, Map.of("name", store.getName(), "account", false));
            return;
        }
        String uid = Current.uid();
        String name = uid == null ? null : accounts.nameOf(uid);
        if (name == null) {
            // 登录页也要知道邮件通道开没开（me 是它进页面后唯一必然拿到的响应），
            // 因此这条 401 在“请先登录。”与 login 之外额外带 mail；其余 /api/* 的门保持原形状。
            AuthFilter.write(request, response, 401, Map.of("mail", mailer.enabled()));
            return;
        }
        ApiController.write(response, request, identity(name, true, accounts.emailOf(uid), accounts.isAdmin(uid)));
    }

    /** 账户身份的形状：{@code {name, account, mail, email, admin}}；邮箱与管理员标记只回给本人。 */
    private Map<String, Object> identity(String name, boolean account, String email, boolean admin) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("name", name);
        out.put("account", account);
        out.put("mail", mailer.enabled());
        out.put("admin", admin);
        if (email != null && !email.isBlank()) {
            out.put("email", email);
        }
        return out;
    }


    private void requireOpen() {
        if (!openRegistration) {
            throw new Problem("本机模式无需注册或登录。", 400);
        }
    }

    private static String text(Map<String, Object> body, String key) {
        return text(body, key, "请填写用户名和密码。");
    }

    private static String text(Map<String, Object> body, String key, String missingMessage) {
        Object value = body.get(key);
        if (!(value instanceof String)) {
            throw new Problem(missingMessage, 400);
        }
        return (String) value;
    }

    /** 会话 Cookie 的形状（tasks 1.3）：HttpOnly + Path=/ + SameSite=Lax + Max-Age。 */
    static String sessionCookie(String token, long maxAge, boolean secure) {
        String cookie = AuthFilter.COOKIE + "=" + token
                + "; HttpOnly; Path=/; SameSite=Lax; Max-Age=" + maxAge;
        return secure ? cookie + "; Secure" : cookie;
    }

    /** 反代终结 TLS 时 request.isSecure() 为假，靠 X-Forwarded-Proto 判定。 */
    static boolean https(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-Proto");
        if (forwarded != null && "https".equalsIgnoreCase(forwarded.split(",")[0].trim())) {
            return true;
        }
        return request.isSecure();
    }
}
