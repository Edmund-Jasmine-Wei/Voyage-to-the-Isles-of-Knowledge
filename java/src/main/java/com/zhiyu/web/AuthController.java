package com.zhiyu.web;

import com.zhiyu.Problem;
import com.zhiyu.accounts.Accounts;
import com.zhiyu.accounts.Current;
import com.zhiyu.store.Store;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 账户四端点（tasks 1.3）。请求体一律 {@code {name,password}}，成功 200 返回 {@code {name}}。
 *
 * <p>会话只通过 {@code zhiyu_session} 这个 HttpOnly Cookie 传递：脚本读不到它，
 * 也就不会被 XSS 直接顺走登录态；SameSite=Lax 与 {@link GuardFilter} 的
 * Sec-Fetch 关口叠起来防 CSRF。
 *
 * <p>默认模式（未开账户）下只有 {@code GET /api/auth/me} 有意义——它恒 200，
 * 让前端启动流程无感通过；register/login/logout 在这种模式下没有对象可认证，
 * 明确回 400 中文而不是假装成功。
 */
@RestController
public class AuthController {

    /** 小请求体上限：用户名 24 字符 + 密码 256 字符，8 KiB 绰绰有余。 */
    private static final long AUTH_BODY_LIMIT = 8 * 1024;

    private final Accounts accounts;
    private final Store store;
    private final boolean openRegistration;

    public AuthController(Accounts accounts, Store store,
                          @Value("${zhiyu.open-registration:}") String openRegistration) {
        this.accounts = accounts;
        this.store = store;
        this.openRegistration = Accounts.openRegistration(openRegistration);
    }

    @PostMapping("/api/auth/register")
    public void register(HttpServletRequest request, HttpServletResponse response) throws IOException {
        requireOpen();
        Map<String, Object> body = Req.jsonObject(request, AUTH_BODY_LIMIT);
        String uid = accounts.register(text(body, "name"), text(body, "password"));
        signIn(request, response, uid, accounts.nameOf(uid));
    }

    @PostMapping("/api/auth/login")
    public void login(HttpServletRequest request, HttpServletResponse response) throws IOException {
        requireOpen();
        Map<String, Object> body = Req.jsonObject(request, AUTH_BODY_LIMIT);
        String uid = accounts.login(text(body, "name"), text(body, "password"));
        signIn(request, response, uid, accounts.nameOf(uid));
    }

    /** 注册即登录 / 登录即发会话：下发 Cookie 并只回用户名（口令与哈希都不出境）。 */
    private void signIn(HttpServletRequest request, HttpServletResponse response, String uid, String name)
            throws IOException {
        if (uid == null || name == null) {
            throw new Problem("账户不存在。", 401);
        }
        String token = accounts.issueSession(uid);
        response.addHeader("Set-Cookie", sessionCookie(token, Accounts.SESSION_SECONDS, https(request)));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("name", name);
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
            AuthFilter.reject(request, response);
            return;
        }
        ApiController.write(response, request, Map.of("name", name, "account", true));
    }

    private void requireOpen() {
        if (!openRegistration) {
            throw new Problem("本机模式无需注册或登录。", 400);
        }
    }

    private static String text(Map<String, Object> body, String key) {
        Object value = body.get(key);
        if (!(value instanceof String)) {
            throw new Problem("请填写用户名和密码。", 400);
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
