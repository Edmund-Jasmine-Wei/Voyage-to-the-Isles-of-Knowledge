package com.zhiyu.web;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Locale;
import java.util.Map;

/**
 * Catch-all port of server.LocalHandler: GET/HEAD serve static files under the
 * python rules, unknown api paths and write methods answer 接口不存在。, any
 * other method mirrors python's undefined do_X -> 501 with the generic body.
 * Routes registered by later controllers (specific patterns) win over this one.
 */
@RestController
public class StaticDispatcher {

    private final Path root;

    @Value("${server.compression.min-response-size:2048}")
    private int compressionMinSize = 2048;

    public StaticDispatcher(@Value("${zhiyu.public:public}") String folder) {
        this.root = resolvePublic(folder);
    }

    public Path rootPath() {
        return root;
    }

    /**
     * The launcher scripts pushd into the project, but a bare `java -jar` from
     * elsewhere would otherwise 404 everything. Fall back to the jar's own
     * directory (and its parent) before giving up on the plain relative path.
     */
    static Path resolvePublic(String folder) {
        Path plain = Paths.get(folder).toAbsolutePath().normalize();
        if (Files.isDirectory(plain)) {
            return plain;
        }
        for (Path jar : jarLocations()) {
            // jar dir, project dir (java/), repo root; or classes dir chain when
            // running via spring-boot:run (target/classes -> java -> repo root).
            Path base = jar.getParent();
            for (int up = 0; base != null && up < 3; up++) {
                if (Files.isDirectory(base.resolve(folder))) {
                    return base.resolve(folder).toAbsolutePath().normalize();
                }
                base = base.getParent();
            }
        }
        return plain;
    }

    /**
     * Spring Boot 3.2+ 的 fat jar 里 codeSource 是 nested jar URI（toURI 抛错），
     * 必须回退 java.class.path —— 否则 systemd 等 CWD≠jar 目录的部署一律 404。
     */
    private static java.util.List<Path> jarLocations() {
        java.util.List<Path> out = new java.util.ArrayList<>();
        try {
            out.add(Paths.get(StaticDispatcher.class.getProtectionDomain()
                    .getCodeSource().getLocation().toURI()));
        } catch (Exception ignored) {
        }
        String cp = System.getProperty("java.class.path");
        if (cp != null && cp.toLowerCase().endsWith(".jar")) {
            out.add(Paths.get(cp));
        }
        return out;
    }

    @RequestMapping(value = "/**", method = {
            org.springframework.web.bind.annotation.RequestMethod.GET,
            org.springframework.web.bind.annotation.RequestMethod.HEAD,
            org.springframework.web.bind.annotation.RequestMethod.POST,
            org.springframework.web.bind.annotation.RequestMethod.PUT,
            org.springframework.web.bind.annotation.RequestMethod.PATCH,
            org.springframework.web.bind.annotation.RequestMethod.DELETE})
    public void dispatch(HttpServletRequest request, HttpServletResponse response) throws IOException {
        String method = request.getMethod().toUpperCase(Locale.ROOT);
        switch (method) {
            case "GET", "HEAD" -> {
                String decoded = unquote(request.getRequestURI());
                if (decoded.startsWith("/api/")) {
                    GuardFilter.writeJson(request, response, 404, "接口不存在。");
                    return;
                }
                serveStatic(request, decoded, response, !method.equals("HEAD"));
            }
            case "POST", "PUT", "PATCH", "DELETE" -> GuardFilter.writeJson(request, response, 404, "接口不存在。");
            default -> GuardFilter.writeJson(request, response, 501, "请求格式或方法不受支持。");
        }
    }

    /** Python defines no do_OPTIONS, so OPTIONS answers like its generic send_error. */
    @RequestMapping(value = "/**", method = org.springframework.web.bind.annotation.RequestMethod.OPTIONS)
    public void options(HttpServletRequest request, HttpServletResponse response) throws IOException {
        GuardFilter.writeJson(request, response, 501, "请求格式或方法不受支持。");
    }

    /**
     * Port of static_file(): reject bad paths (404 路径无效。) then serve bytes or 404 找不到文件。.
     * Browser page navigations (no extension, or .html) get the branded 404.html;
     * missing assets and API paths keep the historical JSON shape.
     */
    private void serveStatic(HttpServletRequest request, String decoded, HttpServletResponse response, boolean body) throws IOException {
        if (decoded.isEmpty() || decoded.charAt(0) != '/' || hasInvalidPathChars(decoded)) {
            notFound(request, response, body, "路径无效。");
            return;
        }
        String rest = decoded.length() > 1 ? decoded.substring(1) : "index.html";
        String[] parts = rest.split("/", -1);
        boolean first = true;
        for (String part : parts) {
            // 段首点号一律拒绝（挡 ../ 与隐藏文件），唯一例外是平台资产认证目录 .well-known
            // （Android TWA 的 assetlinks.json 标准位置）；文件仍需真实存在于 public/.well-known/ 下。
            boolean wellKnown = first && part.equals(".well-known");
            if (part.isEmpty() || (part.charAt(0) == '.' && !wellKnown)
                    || part.endsWith(" ") || part.endsWith(".")) {
                notFound(request, response, body, "路径无效。");
                return;
            }
            first = false;
        }
        Path file;
        byte[] content;
        try {
            Path candidate = root;
            for (String part : parts) {
                candidate = candidate.resolve(part);
            }
            if (!Files.exists(root)) {
                throw new java.nio.file.FileSystemException("no public dir");
            }
            file = candidate.toAbsolutePath().normalize();
            Path realRoot = root.toRealPath();
            if (!file.startsWith(realRoot) || !Files.isRegularFile(file)) {
                notFound(request, response, body, "找不到文件。");
                return;
            }
            content = Files.readAllBytes(file);
        } catch (IOException | InvalidPathException e) {
            notFound(request, response, body, "找不到文件。");
            return;
        }
        // Conditional GET: strong ETag over the bytes + file mtime.
        String etag = Etag.of(content);
        response.setHeader("ETag", etag);
        try {
            response.setDateHeader("Last-Modified", Files.getLastModifiedTime(file).toMillis());
        } catch (IOException ignored) {
        }
        if (etag.equals(request.getHeader("If-None-Match"))) {
            response.setStatus(HttpServletResponse.SC_NOT_MODIFIED);
            return;
        }
        String name = file.getFileName().toString().toLowerCase(Locale.ROOT);
        int dot = name.lastIndexOf('.');
        String kind = dot >= 0 ? MIME.getOrDefault(name.substring(dot + 1), "application/octet-stream")
                : "application/octet-stream";
        response.setStatus(200);
        response.setContentType(kind + (kind.startsWith("text/") ? "; charset=utf-8" : ""));
        // A fixed Content-Length makes Tomcat's compression filter skip the response.
        // Let compressible GETs arrive chunked so the container can gzip them; keep the
        // exact length for HEAD (the route tests depend on it) and for non-text assets.
        boolean compressible = isCompressible(kind);
        if (compressible) {
            response.setHeader("Vary", "Accept-Encoding");
        }
        if (!body || !compressible || content.length < compressionMinSize) {
            response.setHeader("Content-Length", String.valueOf(content.length));
        }
        if (body) {
            response.getOutputStream().write(content);
        }
    }

    /**
     * HTML 404 for page-like paths (no extension or .html); JSON for everything else.
     * Keeping the JSON shape for asset-like paths preserves the static_server contract
     * and gives fetch()/script probes a predictable error body.
     */
    private void notFound(HttpServletRequest request, HttpServletResponse response, boolean body, String message) throws IOException {
        String uri = request.getRequestURI();
        String last = uri.substring(uri.lastIndexOf('/') + 1).toLowerCase(Locale.ROOT);
        boolean pageLike = !last.contains(".") || last.endsWith(".html");
        if (pageLike) {
            Path page = root.resolve("404.html").toAbsolutePath().normalize();
            if (Files.isRegularFile(page)) {
                byte[] html = Files.readAllBytes(page);
                response.setStatus(HttpServletResponse.SC_NOT_FOUND);
                response.setContentType("text/html; charset=utf-8");
                response.setHeader("Cache-Control", "no-store");
                response.setHeader("Content-Length", String.valueOf(html.length));
                if (body) {
                    response.getOutputStream().write(html);
                }
                return;
            }
        }
        GuardFilter.writeJson(request, response, 404, message);
    }

    private static boolean isCompressible(String kind) {
        return switch (kind) {
            case "application/json", "application/xml", "application/manifest+json",
                    "text/html", "text/css", "text/javascript", "image/svg+xml" -> true;
            default -> false;
        };
    }

    private static boolean hasInvalidPathChars(String decoded) {
        for (int i = 0; i < decoded.length(); i++) {
            char c = decoded.charAt(i);
            if (c == ':' || c == '\\' || c < 0x20) {
                return true;
            }
        }
        return false;
    }

    /** Port of urllib.parse.unquote: %XX -> bytes/UTF-8, '+' untouched, invalid escapes literal. */
    static String unquote(String value) {
        java.io.ByteArrayOutputStream bytes = new java.io.ByteArrayOutputStream();
        int i = 0;
        while (i < value.length()) {
            char c = value.charAt(i);
            if (c == '%' && i + 2 < value.length()
                    && isHex(value.charAt(i + 1)) && isHex(value.charAt(i + 2))) {
                bytes.write((Character.digit(value.charAt(i + 1), 16) << 4)
                        | Character.digit(value.charAt(i + 2), 16));
                i += 3;
            } else {
                byte[] chunk = String.valueOf(c).getBytes(StandardCharsets.UTF_8);
                bytes.write(chunk, 0, chunk.length);
                i++;
            }
        }
        return new String(bytes.toByteArray(), StandardCharsets.UTF_8);
    }

    private static boolean isHex(char c) {
        return (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
    }

    // Python: known dict overrides, else mimetypes.guess_type; table covers what public/ ships.
    private static final Map<String, String> MIME = Map.ofEntries(
            Map.entry("html", "text/html"),
            Map.entry("css", "text/css"),
            Map.entry("js", "text/javascript"),
            Map.entry("mjs", "text/javascript"),
            Map.entry("svg", "image/svg+xml"),
            Map.entry("png", "image/png"),
            Map.entry("jpg", "image/jpeg"),
            Map.entry("jpeg", "image/jpeg"),
            Map.entry("gif", "image/gif"),
            Map.entry("webp", "image/webp"),
            Map.entry("ico", "image/vnd.microsoft.icon"),
            Map.entry("txt", "text/plain"),
            Map.entry("xml", "application/xml"),
            Map.entry("webmanifest", "application/manifest+json"),
            Map.entry("md", "text/markdown"),
            Map.entry("json", "application/json"));
}
