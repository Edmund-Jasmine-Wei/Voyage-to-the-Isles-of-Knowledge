package com.zhiyu.web;

import com.zhiyu.Problem;
import com.zhiyu.PyJson;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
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
public class GuardFilter extends OncePerRequestFilter {

    public static final String CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; "
            + "img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        try {
            checkOrigin(request, localPort(request));
        } catch (Problem problem) {
            writeJson(request, response, problem.status, problem.getMessage());
            return;
        }
        applyHeaders(request, response);
        chain.doFilter(request, response);
    }

    /**
     * 资料原文按需取路由的形状（/api/courses/{id}/sources/{sid}/text）。
     * 它是 /api/* 里唯一的例外：正文不可变、带内容强 ETag，允许浏览器缓存但每次必须回源校验。
     */
    private static final Pattern SOURCE_TEXT_ROUTE =
            Pattern.compile("^/api/courses/[^/]+/sources/[^/]+/text$");

    private void applyHeaders(HttpServletRequest request, HttpServletResponse response) {
        // The exact header set of server.LocalHandler.reply(), relaxed for static
        // assets: API payloads must never be cached, while files revalidate via
        // ETag/If-None-Match (StaticDispatcher), so reloads answer 304 instead of
        // re-downloading the bundle. 资料原文路由同理放宽为 no-cache（仍每次回源校验，
        // 只省正文传输）；含练习进度的 /api/workspace 保持 no-store，写后即读必须即时可见。
        String uri = request.getRequestURI();
        boolean api = uri.startsWith("/api/");
        boolean revalidatable = SOURCE_TEXT_ROUTE.matcher(uri).matches();
        response.setHeader("Cache-Control", api && !revalidatable ? "no-store" : "no-cache");
        response.setHeader("X-Content-Type-Options", "nosniff");
        response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
        response.setHeader("Referrer-Policy", "no-referrer");
        response.setHeader("Content-Security-Policy", CSP);
    }

    private int localPort(HttpServletRequest request) {
        return request.getLocalPort();
    }

    /** Mirrors check_origin(): single Host, loopback allowlist, Origin match, Sec-Fetch guard. */
    public static void checkOrigin(HttpServletRequest request, int port) {
        List<String> hosts = collect(request.getHeaders("Host"));
        if (hosts.size() != 1) {
            throw new Problem("请通过本机服务地址访问。", 403);
        }
        String host = hosts.get(0).toLowerCase();
        if (!host.equals("127.0.0.1:" + port) && !host.equals("localhost:" + port)) {
            throw new Problem("请通过本机服务地址访问。", 403);
        }
        List<String> origins = collect(request.getHeaders("Origin"));
        if (!origins.isEmpty() && !(origins.size() == 1 && origins.get(0).equals("http://" + host))) {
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
        body.put("error", message);
        response.getOutputStream().write(PyJson.dumps(body).getBytes(StandardCharsets.UTF_8));
    }
}
