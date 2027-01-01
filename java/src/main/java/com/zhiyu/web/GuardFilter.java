package com.zhiyu.web;

import com.zhiyu.Problem;
import com.zhiyu.PyJson;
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
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Port of LocalHandler.check_origin plus the fixed response headers of
 * LocalHandler.reply. Runs before any routing so a bad origin never reaches
 * a handler, matching the python ordering.
 */
@Component
@Order(20)
public class GuardFilter extends OncePerRequestFilter {

    public static final String CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; "
            + "img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; "
            + "form-action 'self'; frame-ancestors 'none'";

    /** 云部署档案：空=纯本机（无口令、只回环）。仅当显式配置才放宽，本地双击行为不变。 */
    private final String password;
    private final String allowedHost;

    public GuardFilter(@Value("${zhiyu.access.password:}") String password,
                       @Value("${zhiyu.allowed.host:}") String allowedHost) {
        this.password = password == null ? "" : password.trim();
        this.allowedHost = allowedHost == null ? "" : allowedHost.trim();
    }

    /** 健康检查路由：平台探活用，永远免口令免主机名校验，且不泄露任何数据。 */
    private static final String HEALTH = "/healthz";

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if (HEALTH.equals(request.getRequestURI())) {
            response.setStatus(200);
            response.setContentType("application/json; charset=utf-8");
            response.setHeader("Cache-Control", "no-store");
            // 对抗验收 BE-1（must-fix）：body 必须逐字节保持 {"ok": true}——生产哨兵 canary.yml 对这个
            // body 做精确字符串比对（`[ "$H" = '{"ok": true}' ]`），加字段会让哨兵在 jar 先上的部署窗口
            // 里误开"探测失败"issue，且其去重逻辑（已有未关闭告警就不再开）会同时掩盖后续真宕机。
            // D7 的 offlineApi 能力位因此改走响应头 X-Offline-Api: 1：本机已有 op_ledger 去重能力，
            // 前端探测不到该头就把离线队列降级为"已排队，服务器升级后补传"，绝不盲重放。
            // （与 design.md D7"探测响应加字段"的字面口径有意偏离——理由与偏离记录见实施汇报，
            // 由协调者同步 design/tasks 文案。新增能力位一律用头，别再动这个 body。）
            response.setHeader("X-Offline-Api", "1");
            response.getOutputStream().write("{\"ok\": true}".getBytes(StandardCharsets.UTF_8));
            return;
        }
        try {
            checkAuth(request, password);
            checkOrigin(request, localPort(request), allowedHost);
        } catch (Problem problem) {
            if (problem.status == 401) {
                // realm 必须纯 ASCII：Tomcat 会静默丢弃含非 Latin-1 字符的响应头
                response.setHeader("WWW-Authenticate", "Basic realm=\"zhiyu\", charset=\"UTF-8\"");
            }
            writeJson(request, response, problem.status, problem.getMessage());
            return;
        }
        applyHeaders(request, response);
        chain.doFilter(request, response);
    }

    /** 设了口令就要求 HTTP Basic；用户名任意，密码走常量时间比较。空口令=本机模式不校验。 */
    public static void checkAuth(HttpServletRequest request, String password) {
        if (password == null || password.isEmpty()) {
            return;
        }
        String header = request.getHeader("Authorization");
        if (header != null) {
            String trimmed = header.trim();
            if (trimmed.regionMatches(true, 0, "Basic ", 0, 6)) {
                try {
                    String decoded = new String(Base64.getDecoder().decode(trimmed.substring(6).trim()),
                            StandardCharsets.UTF_8);
                    int colon = decoded.indexOf(':');
                    String pass = colon >= 0 ? decoded.substring(colon + 1) : "";
                    if (MessageDigest.isEqual(pass.getBytes(StandardCharsets.UTF_8),
                            password.getBytes(StandardCharsets.UTF_8))) {
                        return;
                    }
                } catch (IllegalArgumentException malformed) {
                    // 落到 401
                }
            }
        }
        throw new Problem("需要访问口令。", 401);
    }

    /**
     * 资料原文按需取路由的形状（/api/courses/{id}/sources/{sid}/text）。
     * 它与下面的 study 路由是 /api/* 里仅有的例外：正文稳定、带内容强 ETag，
     * 允许浏览器缓存但每次必须回源校验。
     */
    private static final Pattern SOURCE_TEXT_ROUTE =
            Pattern.compile("^/api/courses/[^/]+/sources/[^/]+/text$");

    /** 考点学习内容按需取路由的形状（/api/courses/{id}/points/{pid}/study），同样 no-cache 回源校验。 */
    private static final Pattern POINT_STUDY_ROUTE =
            Pattern.compile("^/api/courses/[^/]+/points/[^/]+/study$");

    /** 允许短缓存的静态图片扩展名（JS/CSS 不在此列——升级后必须即时可见）。 */
    private static final Pattern MEDIA_EXT =
            Pattern.compile("\\.(png|webp|jpe?g|gif|ico|svg)$", Pattern.CASE_INSENSITIVE);

    private void applyHeaders(HttpServletRequest request, HttpServletResponse response) {
        // The exact header set of server.LocalHandler.reply(), relaxed for static
        // assets: API payloads must never be cached, while files revalidate via
        // ETag/If-None-Match (StaticDispatcher), so reloads answer 304 instead of
        // re-downloading the bundle. 资料原文与考点学习内容两条按需路由同理放宽为
        // no-cache（仍每次回源校验，只省正文传输）；含练习进度的 /api/workspace
        // 保持 no-store，写后即读必须即时可见。
        String uri = request.getRequestURI();
        boolean api = uri.startsWith("/api/");
        boolean revalidatable = SOURCE_TEXT_ROUTE.matcher(uri).matches()
                || POINT_STUDY_ROUTE.matcher(uri).matches();
        // 图片走 5 分钟轻缓存：路由重建 <img> 时浏览器直接取内存副本，
        // 不再每次回源校验——修掉云端切页 logo 白闪（ETag 仍在，5 分钟后照旧回源）。
        boolean media = !api && MEDIA_EXT.matcher(uri).find();
        String cache = api && !revalidatable ? "no-store" : media ? "max-age=300, must-revalidate" : "no-cache";
        response.setHeader("Cache-Control", cache);
        response.setHeader("X-Content-Type-Options", "nosniff");
        response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
        response.setHeader("Permissions-Policy", "geolocation=(), microphone=(), camera=()");
        response.setHeader("Referrer-Policy", "no-referrer");
        response.setHeader("Content-Security-Policy", CSP);
    }

    private int localPort(HttpServletRequest request) {
        return request.getLocalPort();
    }

    /** Mirrors check_origin(): single Host, loopback allowlist, Origin match, Sec-Fetch guard. */
    public static void checkOrigin(HttpServletRequest request, int port) {
        checkOrigin(request, port, "");
    }

    /**
     * 同 checkOrigin，但云部署可额外放行一个公网主机名（allowedHost，逗号分隔或 *）。
     * 放行后 Origin 允许 http 或 https 前缀（反代以 https 终结）。空 allowedHost=纯回环。
     */
    public static void checkOrigin(HttpServletRequest request, int port, String allowedHost) {
        List<String> hosts = collect(request.getHeaders("Host"));
        if (hosts.size() != 1) {
            throw new Problem("请通过本机服务地址访问。", 403);
        }
        String host = hosts.get(0).toLowerCase();
        boolean loopback = host.equals("127.0.0.1:" + port) || host.equals("localhost:" + port);
        if (!loopback && !hostAllowed(host, port, allowedHost)) {
            throw new Problem("请通过本机服务地址访问。", 403);
        }
        List<String> origins = collect(request.getHeaders("Origin"));
        if (!origins.isEmpty() && !(origins.size() == 1
                && (origins.get(0).equals("http://" + host) || origins.get(0).equals("https://" + host)))) {
            throw new Problem("不允许跨站访问。", 403);
        }
        String method = request.getMethod().toUpperCase();
        if (method.equals("POST") || method.equals("PUT") || method.equals("PATCH") || method.equals("DELETE")) {
            String site = request.getHeader("Sec-Fetch-Site");
            if (site == null) {
                site = "same-origin";
            }
            if (!site.equals("same-origin")) {
                throw new Problem("不允许跨站提交。", 403);
            }
        }
    }

    /** host 是否命中放行清单（逗号分隔，去端口后比对；* 放行全部，仅留给显式应急）。 */
    public static boolean hostAllowed(String host, int port, String allowedHost) {
        if (allowedHost == null || allowedHost.isBlank()) {
            return false;
        }
        String bare = host;
        int colon = host.indexOf(':');
        if (colon >= 0) {
            bare = host.substring(0, colon);
        }
        for (String raw : allowedHost.toLowerCase().split(",")) {
            String one = raw.trim();
            if (one.isEmpty()) {
                continue;
            }
            if (one.equals("*")) {
                return true;
            }
            String oneBare = one;
            int c = one.indexOf(':');
            if (c >= 0) {
                oneBare = one.substring(0, c);
            }
            if (host.equals(one) || bare.equals(oneBare)) {
                return true;
            }
        }
        return false;
    }

    private static List<String> collect(java.util.Enumeration<String> values) {
        List<String> out = new ArrayList<>();
        while (values.hasMoreElements()) {
            out.add(values.nextElement());
        }
        return out;
    }

    public static void writeJson(HttpServletRequest request, HttpServletResponse response,
                                 int status, String message) throws IOException {
        response.setStatus(status);
        response.setContentType("application/json; charset=utf-8");
        if (request != null && "HEAD".equalsIgnoreCase(request.getMethod())) {
            return;
        }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("error", ApiMessages.localize(request, message));
        response.getOutputStream().write(PyJson.dumps(body).getBytes(StandardCharsets.UTF_8));
    }
}
