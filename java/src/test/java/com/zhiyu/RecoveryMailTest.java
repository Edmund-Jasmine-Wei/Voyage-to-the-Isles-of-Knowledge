package com.zhiyu;

import com.zhiyu.accounts.Accounts;
import com.zhiyu.accounts.Mailer;
import com.zhiyu.store.Json;
import com.zhiyu.web.AuthController;
import com.zhiyu.web.AuthFilter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.invocation.Invocation;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mockingDetails;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 邮件找回通道（password-recovery 组 2.3）：SMTP 未配的降级、forgot 不泄露存在性、
 * 令牌单次/过期/重发作废、重置成功后的连带吊销。
 *
 * <p>{@code Mailer} 用 {@link MockBean} 替换（对既有代码零侵入：控制器只认 Mailer 这个类型）——
 * 测试期一律不碰真实网络，断言只看提交给它的收件地址、主题与正文。
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class RecoveryMailTest {

    @LocalServerPort
    int port;

    @Autowired
    AuthFilter authFilter;

    @Autowired
    AuthController authController;

    @Autowired
    Accounts accounts;

    /** 假 Mailer 的注入缝。 */
    @MockBean
    Mailer mailer;

    private static final String PASSWORD = "chaojia-mima-2026";
    private static final String NEW_PASSWORD = "huansuo-mima-2026";
    private static final String MAILBOX = "owner@example.com";
    private static final Pattern LINK = Pattern.compile("#reset\\?t=([A-Za-z0-9._~+/=-]+)");

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry registry) throws Exception {
        Path publicDir = Files.createTempDirectory("zhiyu-mail-public");
        Files.writeString(publicDir.resolve("index.html"), "OK");
        Path data = Files.createTempDirectory("zhiyu-mail-data");
        registry.add("zhiyu.public", publicDir::toString);
        registry.add("zhiyu.data-dir", data::toString);
        registry.add("zhiyu.open-registration", () -> "1");
        // 逗号分隔清单：链接的站点根只认首项
        registry.add("zhiyu.allowed.host", () -> "zhiyuxingzhou.online,app.example");
    }

    /** 每用例从干净的限流桶开始，并把邮件通道默认打开（讲降级的用例自己关掉）。 */
    @BeforeEach
    void cleanSlate() {
        authFilter.resetRateLimits();
        authController.resetRateLimits();
        reset(mailer);
        when(mailer.enabled()).thenReturn(true);
    }

    record Resp(int status, Map<String, Object> json, String text, List<String> cookies) {
        String session() {
            for (String raw : cookies) {
                String pair = raw.split(";")[0].trim();
                if (pair.startsWith("zhiyu_session=")) {
                    return pair.substring("zhiyu_session=".length());
                }
            }
            return null;
        }

        /** 本次响应下发的第一枚 Set-Cookie（重置/登出用它清会话）。 */
        String cookie() {
            return cookies.isEmpty() ? null : cookies.get(0);
        }
    }

    record Mail(String to, String subject, String html) {
    }

    private Resp call(String method, String path, Object body, String session, String... headers)
            throws Exception {
        HttpClient client = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(Duration.ofSeconds(10)).build();
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(Duration.ofSeconds(30));
        if (method.equals("GET")) {
            builder.GET();
        } else if (body == null) {
            builder.method(method, HttpRequest.BodyPublishers.noBody());
        } else {
            builder.method(method, HttpRequest.BodyPublishers.ofByteArray(
                    PyJson.dumps(body).getBytes(StandardCharsets.UTF_8)));
            builder.header("Content-Type", "application/json");
        }
        if (session != null) {
            builder.header("Cookie", "zhiyu_session=" + session);
        }
        for (int i = 0; i + 1 < headers.length; i += 2) {
            builder.header(headers[i], headers[i + 1]);
        }
        HttpResponse<byte[]> response = client.send(builder.build(), HttpResponse.BodyHandlers.ofByteArray());
        String text = new String(response.body(), StandardCharsets.UTF_8);
        @SuppressWarnings("unchecked")
        Map<String, Object> json = text.trim().startsWith("{") ? (Map<String, Object>) Json.parse(text) : null;
        return new Resp(response.statusCode(), json, text, response.headers().allValues("Set-Cookie"));
    }

    private Resp get(String path) throws Exception {
        return call("GET", path, null, null);
    }

    private Resp get(String path, String session) throws Exception {
        return call("GET", path, null, session);
    }

    private Resp post(String path, Object body) throws Exception {
        return call("POST", path, body, null);
    }

    private Resp post(String path, Object body, String session) throws Exception {
        return call("POST", path, body, session);
    }

    private static Map<String, Object> map(Object... kv) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            out.put((String) kv[i], kv[i + 1]);
        }
        return out;
    }

    private String signUp(String name) throws Exception {
        return signUp(name, MAILBOX);
    }

    /** 注册并绑定找回邮箱（新模型：forgot 只发绑定地址，不接受申请人当场填的收件人）。 */
    private String signUp(String name, String mail) throws Exception {
        Map<String, Object> body = mail == null ? map("name", name, "password", PASSWORD)
                : map("name", name, "password", PASSWORD, "mail", mail);
        Resp resp = post("/api/auth/register", body);
        assertEquals(200, resp.status(), resp.text());
        return resp.session();
    }

    /** 交给假 Mailer 的全部邮件，按提交顺序。 */
    private List<Mail> mails() {
        List<Mail> out = new ArrayList<>();
        for (Invocation call : mockingDetails(mailer).getInvocations()) {
            Object[] args = call.getArguments();
            if ("send".equals(call.getMethod().getName()) && args.length == 3) {
                out.add(new Mail(String.valueOf(args[0]), String.valueOf(args[1]), String.valueOf(args[2])));
            }
        }
        return out;
    }

    /** 从最后一封重置邮件里取出令牌——它只出现在那条 URL 中，HTTP 响应里没有。 */
    private String lastToken() {
        List<Mail> sent = mails();
        assertFalse(sent.isEmpty(), "forgot 之后应有一封重置邮件");
        Matcher matcher = LINK.matcher(sent.get(sent.size() - 1).html());
        assertTrue(matcher.find(), "邮件正文里应有 #reset?t= 链接");
        return matcher.group(1);
    }

    private Resp forgot(String name, String mail) throws Exception {
        return post("/api/auth/forgot", map("name", name, "mail", mail));
    }

    private Resp resetWith(String token, String password) throws Exception {
        return post("/api/auth/reset", map("token", token, "password", password));
    }

    // ---------------------------------------------------------------- 未配置优雅降级

    @Test
    void mailChannelClosedMeansNoButtonAnd503() throws Exception {
        when(mailer.enabled()).thenReturn(false);
        String session = signUp("没通邮件的人");
        Resp me = get("/api/auth/me", session);
        assertEquals(200, me.status());
        assertEquals(Boolean.FALSE, me.json().get("mail"), "前端据此隐藏“收重置邮件”");
        assertEquals(Boolean.TRUE, me.json().get("account"));
        // 未登录时 me 的 401 回执带同一个标志：登录页拿得到
        Resp gate = get("/api/auth/me");
        assertEquals(401, gate.status());
        assertEquals(Boolean.TRUE, gate.json().get("login"));
        assertEquals(Boolean.FALSE, gate.json().get("mail"));
        Resp resp = forgot("没通邮件的人", MAILBOX);
        assertEquals(503, resp.status(), resp.text());
        assertTrue(resp.text().contains("邮件"), resp.text());
        assertTrue(resp.text().contains("备用码"), "关闭邮件通道时要指路备用码");
        verify(mailer, never()).send(anyString(), anyString(), anyString());
        // 降级只影响邮件这条路：登录照常，备用码找回照常
        assertEquals(200, post("/api/auth/login", map("name", "没通邮件的人", "password", PASSWORD)).status());
    }

    @Test
    void meCarriesTheMailFlagBothWays() throws Exception {
        // 未登录：门回执带 mail，登录页据此决定“发送重置邮件”按钮出不出现
        Resp gate = get("/api/auth/me");
        assertEquals(401, gate.status());
        assertEquals("请先登录。", gate.json().get("error"));
        assertEquals(Boolean.TRUE, gate.json().get("login"));
        assertEquals(Boolean.TRUE, gate.json().get("mail"), "SMTP 已配 → mail:true");
        String session = signUp("带标志的人");
        Resp me = get("/api/auth/me", session);
        assertEquals(200, me.status());
        assertEquals(Boolean.TRUE, me.json().get("account"));
        assertEquals(Boolean.TRUE, me.json().get("mail"));
    }

    // ---------------------------------------------------------------- 不泄露存在性

    @Test
    void forgotAnswersIdenticallyForKnownAndUnknownNames() throws Exception {
        signUp("收件人");
        authController.resetRateLimits();
        Resp known = forgot("收件人", MAILBOX);
        authController.resetRateLimits();
        Resp unknown = forgot("没这个人", MAILBOX);
        assertEquals(200, known.status(), known.text());
        assertEquals(unknown.status(), known.status());
        assertEquals(unknown.text(), known.text());
        String message = String.valueOf(known.json().get("message"));
        assertTrue(message.contains("若该用户名存在"), message);
        assertTrue(message.contains("30 分钟"), message);
        assertTrue(message.contains("垃圾箱"), "统一文案要提示查垃圾箱");
        assertEquals(Boolean.TRUE, known.json().get("ok"));
        assertFalse(known.text().contains("#reset"), "令牌只进邮件，不进响应");
        assertFalse(known.text().contains("owner@example.com"), "响应不回显收件地址");

        List<Mail> sent = mails();
        assertEquals(1, sent.size(), "只有存在的账户才真的发信");
        assertEquals(MAILBOX, sent.get(0).to());
        assertTrue(sent.get(0).subject().contains("密码重置"), sent.get(0).subject());
        assertTrue(sent.get(0).html().contains("https://zhiyuxingzhou.online/#reset?t="),
                "链接取 ZHIYU_ALLOWED_HOST 首项：" + sent.get(0).html());
        assertFalse(sent.get(0).html().contains(PASSWORD), "邮件不含口令");
    }

    @Test
    void withoutAMailAddressNothingIsIssuedButTheAnswerIsTheSame() throws Exception {
        signUp("忘了留地址", null);
        Resp resp = post("/api/auth/forgot", map("name", "忘了留地址"));
        assertEquals(200, resp.status(), resp.text());
        assertTrue(String.valueOf(resp.json().get("message")).contains("若该用户名存在"));
        verify(mailer, never()).send(anyString(), anyString(), anyString());
        // 没有可靠收件人就不挂活令牌：库里不留 30 分钟的无用窗口
        assertEquals(0, tokensFor("忘了留地址"));
    }

    // ---------------------------------------------------------------- 令牌形状与重置后果

    @Test
    void resetChangesThePasswordAndRevokesEverySession() throws Exception {
        String session = signUp("换锁的人");
        assertEquals(200, get("/api/workspace", session).status());
        forgot("换锁的人", MAILBOX);
        String token = lastToken();
        assertEquals(43, token.length(), "重置令牌沿用 32 字节 base64url 的形状");
        Resp done = resetWith(token, NEW_PASSWORD);
        assertEquals(200, done.status(), done.text());
        assertEquals(Boolean.TRUE, done.json().get("ok"));
        assertNotNull(done.cookie(), "重置后要下发清空的 Cookie");
        assertTrue(done.cookie().contains("Max-Age=0"), done.cookie());
        assertEquals(401, get("/api/workspace", session).status(), "旧会话必须立刻失效");
        assertEquals(401, get("/api/auth/me", session).status());
        assertEquals(200, post("/api/auth/login", map("name", "换锁的人", "password", NEW_PASSWORD)).status());
        assertEquals(401, post("/api/auth/login", map("name", "换锁的人", "password", PASSWORD)).status());

        List<Mail> sent = mails();
        assertEquals(2, sent.size(), "重置成功后补发一封“密码已修改”通知");
        assertEquals(MAILBOX, sent.get(1).to());
        assertTrue(sent.get(1).subject().contains("已修改"), sent.get(1).subject());
        assertFalse(sent.get(1).html().contains(token), "通知邮件不含令牌");
        assertFalse(sent.get(1).html().contains(NEW_PASSWORD), "通知邮件不含口令");
    }

    @Test
    void theSameTokenWorksExactlyOnce() throws Exception {
        signUp("一次性的人");
        forgot("一次性的人", MAILBOX);
        String token = lastToken();
        assertEquals(200, resetWith(token, NEW_PASSWORD).status());
        Resp reuse = resetWith(token, PASSWORD);
        assertEquals(400, reuse.status(), reuse.text());
        assertTrue(String.valueOf(reuse.json().get("error")).contains("重新申请"), reuse.text());
        // 与“过期/不存在”同文案，不给“差一点就成”的反馈
        Resp forged = resetWith("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", PASSWORD);
        assertEquals(400, forged.status());
        assertEquals(reuse.text(), forged.text());
    }

    @Test
    void expiredTokenIsRejectedAndChangesNothing() throws Exception {
        String session = signUp("迟到的人");
        forgot("迟到的人", MAILBOX);
        String token = lastToken();
        execute("UPDATE reset_tokens SET expires=" + (System.currentTimeMillis() - 60_000L));
        Resp resp = resetWith(token, NEW_PASSWORD);
        assertEquals(400, resp.status(), resp.text());
        assertEquals(200, get("/api/workspace", session).status(), "被拒的重置不得动到现有会话");
        assertEquals(200, post("/api/auth/login", map("name", "迟到的人", "password", PASSWORD)).status());
        assertEquals(0, tokensFor("迟到的人"), "过期令牌同样一次即焚");
    }

    @Test
    void weakNewPasswordDoesNotBurnTheToken() throws Exception {
        signUp("手抖的人");
        forgot("手抖的人", MAILBOX);
        String token = lastToken();
        Resp shortOne = resetWith(token, "12345");
        assertEquals(400, shortOne.status(), shortOne.text());
        assertTrue(String.valueOf(shortOne.json().get("error")).contains("密码"), shortOne.text());
        assertFalse(shortOne.text().contains("12345"), "错误文案不回显口令");
        assertEquals(200, resetWith(token, NEW_PASSWORD).status(), "口令填错不该把 30 分钟的链接一起烧掉");
    }

    @Test
    void resetRetiresRemainingBackupCodes() throws Exception {
        Resp reg = post("/api/auth/register", map("name", "码也要跟着换", "password", PASSWORD, "mail", MAILBOX));
        assertEquals(200, reg.status(), reg.text());
        @SuppressWarnings("unchecked")
        List<String> codes = (List<String>) reg.json().get("codes");
        assertNotNull(codes, "注册响应带备用码是组 1 的公共契约");
        forgot("码也要跟着换", MAILBOX);
        assertEquals(200, resetWith(lastToken(), NEW_PASSWORD).status());
        authController.resetRateLimits();
        // 口令经邮件改掉后，旧备用码不再是一条并列的进门路（新码要登录后重新生成）
        Resp recover = post("/api/auth/recover", map("name", "码也要跟着换", "code", codes.get(0),
                "password", "biejia-de-mima-8"));
        assertEquals(401, recover.status(), recover.text());
    }

    @Test
    void forgotSendsToBoundEmailIgnoringClientSuppliedAddress() throws Exception {
        // 安全回归：申请人当场填别人的邮箱，重置链接仍只发往账户绑定的地址——杜绝邮箱劫持
        signUp("被冒名的人", "victim@real.com");
        authController.resetRateLimits();
        Resp resp = post("/api/auth/forgot", map("name", "被冒名的人", "mail", "attacker@evil.com"));
        assertEquals(200, resp.status(), resp.text());
        List<Mail> sent = mails();
        assertEquals(1, sent.size(), "应恰好一封");
        assertEquals("victim@real.com", sent.get(0).to(), "只发绑定邮箱");
        assertNotEquals("attacker@evil.com", sent.get(0).to(), "绝不发申请人填的地址");
    }

    @Test
    void emailEndpointBindsAndRequiresSession() throws Exception {
        // 未登录：/api/auth/email 必须 401（它不在 AuthFilter 免检白名单，但需自校验会话）
        Resp anon = post("/api/auth/email", map("mail", "x@y.com"));
        assertEquals(401, anon.status(), anon.text());
        // 登录后绑定 → me 回显该邮箱
        String session = signUp("换绑的人", null);
        Resp bind = post("/api/auth/email", map("mail", "new@box.com"), session);
        assertEquals(200, bind.status(), bind.text());
        Resp me = get("/api/auth/me", session);
        assertEquals("new@box.com", me.json().get("email"), "me 回显已绑邮箱（仅登录态可见）");
        // 非法邮箱被拒
        assertEquals(400, post("/api/auth/email", map("mail", "not-an-email"), session).status());
    }

    @Test
    void tokensAreStoredHashedAndReissuedOnesSupersedeOldOnes() throws Exception {
        signUp("重发的人");
        forgot("重发的人", MAILBOX);
        String first = lastToken();
        authController.resetRateLimits();
        forgot("重发的人", MAILBOX);
        String second = lastToken();
        assertNotEquals(first, second);
        assertEquals(1, tokensFor("重发的人"), "重复点“发邮件”只留最新一枚");
        assertEquals(64, storedHashLength("重发的人"), "库里只有 SHA-256");
        assertEquals(400, resetWith(first, NEW_PASSWORD).status(), "旧令牌随重发作废");
        assertEquals(200, resetWith(second, NEW_PASSWORD).status());
    }

    // ---------------------------------------------------------------- 限流（与 recover 同一口径）

    @Test
    void sameAccountGetsOneAttemptPerFiveMinutes() throws Exception {
        signUp("被盯的人");
        assertEquals(200, forgot("被盯的人", MAILBOX).status());
        Resp second = forgot("被盯的人", MAILBOX);
        assertEquals(429, second.status(), second.text());
        assertTrue(String.valueOf(second.json().get("error")).contains("太频繁"), second.text());
        assertEquals(1, mails().size(), "被限流的申请一个令牌都不发");
    }

    @Test
    void sameIpGetsFiveAttemptsPerHourAcrossNames() throws Exception {
        for (int i = 0; i < 5; i++) {
            Resp resp = forgot("不存在的人" + i, MAILBOX);
            assertEquals(200, resp.status(), resp.text());
        }
        Resp sixth = forgot("不存在的人6", MAILBOX);
        assertEquals(429, sixth.status(), sixth.text());
        // 换来源即换桶
        Resp elsewhere = call("POST", "/api/auth/forgot", map("name", "换个地方", "mail", MAILBOX),
                null, "X-Forwarded-For", "203.0.113.9, 127.0.0.1");
        assertEquals(200, elsewhere.status(), elsewhere.text());
        // 限流计数先于库查询：这一串不存在的名字一封邮件都不该发出去
        assertEquals(0, mails().size());
    }

    // ---------------------------------------------------------------- 库面小工具

    private void execute(String sql) throws Exception {
        try (Connection conn = DriverManager.getConnection("jdbc:sqlite:" + accounts.getPath());
             Statement st = conn.createStatement()) {
            st.executeUpdate(sql);
        }
    }

    /** 该账户名下还活着几个重置令牌（本类共用一个库，故一律按 uid 数，不看绝对总数）。 */
    private int tokensFor(String name) throws Exception {
        String uid = accounts.uidByName(name);
        assertNotNull(uid, "用例开头注册的账户应在库里");
        try (Connection conn = DriverManager.getConnection("jdbc:sqlite:" + accounts.getPath());
             PreparedStatement ps = conn.prepareStatement("SELECT COUNT(*) FROM reset_tokens WHERE uid=?")) {
            ps.setString(1, uid);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? rs.getInt(1) : -1;
            }
        }
    }

    private int storedHashLength(String name) throws Exception {
        String uid = accounts.uidByName(name);
        try (Connection conn = DriverManager.getConnection("jdbc:sqlite:" + accounts.getPath());
             PreparedStatement ps = conn.prepareStatement("SELECT token_hash FROM reset_tokens WHERE uid=?")) {
            ps.setString(1, uid);
            try (ResultSet rs = ps.executeQuery()) {
                assertTrue(rs.next());
                return rs.getString(1).length();
            }
        }
    }
}
