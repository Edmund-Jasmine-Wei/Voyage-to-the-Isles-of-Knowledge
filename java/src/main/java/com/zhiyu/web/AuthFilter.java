package com.zhiyu.web;

import com.zhiyu.PyJson;
import com.zhiyu.accounts.Accounts;
import com.zhiyu.accounts.Current;
import com.zhiyu.accounts.RateLimit;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 账户模式的会话门（design.md 决策 5）：
 *
 * <ul>
 *   <li>{@code zhiyu.open-registration} 不为 "1" 时**直接放行且完全不碰上下文**，
 *       本机双击即用的行为与引入账户体系前逐字节一致；</li>
 *   <li>开启后 {@code /api/auth/*}、{@code /healthz} 与一切非 {@code /api/} 静态资源放行，
 *       其余 {@code /api/*} 没有有效会话就回 401 {@code {"error":"请先登录。","login":true}}，
 *       前端据此渲染登录页；</li>
 *   <li>注册/登录按来源 IP 令牌桶 10 次/分钟，超限 429 且不再校验口令。</li>
 * </ul>
 *
 * <p>排在 {@link GuardFilter} 之后：先把主机名/Origin/Basic 关口过完，再谈会话，
 * 顺序与“先拒外部、后判身份”的既有语义一致。
 */
@Component
@Order(30)
public class AuthFilter extends OncePerRequestFilter {

    static final String COOKIE = "zhiyu_session";
    static final String GATE_MESSAGE = "请先登录。";
    static final String THROTTLED = "操作太频繁，请一分钟后再试。";
    static final int AUTH_PER_MINUTE = 10;

    private final Accounts accounts;
    private final boolean enabled;
    private final RateLimit limiter = new RateLimit(AUTH_PER_MINUTE);

    public AuthFilter(Accounts accounts, @Value("${zhiyu.open-registration:}") String openRegistration) {
        this.accounts = accounts;
        this.enabled = Accounts.openRegistration(openRegistration);
    }

    public boolean enabled() {
        return enabled;
    }

    /** 测试缝：限流按来源累积，用例之间需要各自干净。 */
    public void resetRateLimits() {
        limiter.reset();
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if (!enabled) {
            chain.doFilter(request, response);
            return;
        }
        String path = pathOf(request);
        if ("/healthz".equals(path) || !path.startsWith("/api/")) {
            chain.doFilter(request, response);
            return;
        }
        if (path.startsWith("/api/auth/")) {
            boolean attempt = "/api/auth/login".equals(path) || "/api/auth/register".equals(path);
            if (attempt && !limiter.allow(sourceIp(request))) {
                write(response, request, 429, THROTTLED, null);
                return;
            }
            // 登录页也要知道“我是谁”（/api/auth/me、logout），能认出来就带上上下文
            withSession(request, response, chain, true);
            return;
        }
        withSession(request, response, chain, false);
    }

    /** 解析会话 → 写入 Current → 放行；无论成功失败都在 finally 清干净（线程复用防串号）。 */
    private void withSession(HttpServletRequest request, HttpServletResponse response, FilterChain chain,
                             boolean optional) throws IOException, ServletException {
        String uid = accounts.uidForToken(sessionToken(request));
        if (uid == null && !optional) {
            reject(request, response);
            return;
        }
        try {
            if (uid != null) {
                Current.set(uid);
            }
            chain.doFilter(request, response);
        } finally {
            Current.clear();
        }
    }

    /**
     * 归一化出判断用的路径：折叠开头的重复斜杠。容器的 getRequestURI 不做这一步，
     * 而 {@code //api/workspace} 这类写法一旦被路由层认账、却不被这里的
     * {@code startsWith("/api/")} 认账，就会绕过会话门。查询串不在 URI 里，无需处理。
     */
    static String pathOf(HttpServletRequest request) {
        String uri = request.getRequestURI();
        if (uri == null || uri.isEmpty()) {
            return "/";
        }
        int start = 0;
        while (start < uri.length() - 1 && uri.charAt(start) == '/' && uri.charAt(start + 1) == '/') {
            start++;
        }
        return start == 0 ? uri : uri.substring(start);
    }

    /** 只认服务端登记的令牌；Cookie 头里可能有多个键值，逐项匹配。 */
    public static String sessionToken(HttpServletRequest request) {
        String header = request.getHeader("Cookie");
        if (header == null || header.isEmpty()) {
            return null;
        }
        for (String part : header.split(";")) {
            String pair = part.trim();
            int eq = pair.indexOf('=');
            if (eq <= 0) {
                continue;
            }
            if (COOKIE.equals(pair.substring(0, eq).trim())) {
                String value = pair.substring(eq + 1).trim();
                return value.isEmpty() ? null : value;
            }
        }
        return null;
    }

    /** 反代后面 remoteAddr 恒为网关地址，取 X-Forwarded-For 首项才是真实来源。 */
    static String sourceIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        String remote = request.getRemoteAddr();
        return remote == null ? "unknown" : remote;
    }

    /**
     * 统一的“请先登录”形状（公共契约）：401 + {@code {"error":"请先登录。","login":true}}。
     * 过滤器拦下来的与 /api/auth/me 自己回的都走这里，前端只认一个判据。
     */
    public static void reject(HttpServletRequest request, HttpServletResponse response) throws IOException {
        write(response, request, 401, GATE_MESSAGE, Boolean.TRUE);
    }

    /** 原有五参形状：不带额外字段（除 me 之外的所有门回执都走它，响应字节不变）。 */
    static void write(HttpServletResponse response, HttpServletRequest request,
                      int status, String message, Boolean login) throws IOException {
        write(response, request, status, message, login, null);
    }

    /** 未登录的 {@code /api/auth/me} 专用：同一判据（401 + login:true）上多带几个字段。 */
    static void write(HttpServletRequest request, HttpServletResponse response,
                      int status, Map<String, Object> extra) throws IOException {
        write(response, request, status, GATE_MESSAGE, Boolean.TRUE, extra);
    }

    /**
     * 门回执的底座：过滤器挡下的与 {@code /api/auth/me} 自己回的都走这里。
     * {@code extra} 是给 me 用的少量附加字段（如 mail），其余调用方传 null 即保持原形状。
     */
    static void write(HttpServletResponse response, HttpServletRequest request,
                              int status, String message, Boolean login, Map<String, Object> extra)
            throws IOException {
        response.setStatus(status);
        response.setContentType("application/json; charset=utf-8");
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("error", ApiMessages.localize(request, message));
        if (login != null) {
            body.put("login", login);
        }
        if (extra != null) {
            body.putAll(extra);
        }
        if ("HEAD".equalsIgnoreCase(request.getMethod())) {
            return;
        }
        response.getOutputStream().write(PyJson.dumps(body).getBytes(StandardCharsets.UTF_8));
    }
}
