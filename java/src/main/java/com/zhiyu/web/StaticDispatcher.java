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
        try {
            Path jar = Paths.get(StaticDispatcher.class.getProtectionDomain()
                    .getCodeSource().getLocation().toURI());
            // jar dir, project dir (java/), repo root; or classes dir chain when
            // running via spring-boot:run (target/classes -> java -> repo root).
            for (Path base : new Path[]{jar.getParent(), jar.getParent().getParent(),
                    jar.getParent().getParent().getParent()}) {
                if (base != null && Files.isDirectory(base.resolve(folder))) {
                    return base.resolve(folder).toAbsolutePath().normalize();
                }
            }
        } catch (Exception ignored) {
        }
        return plain;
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

    /** Port of static_file(): reject bad paths (404 路径无效。) then serve bytes or 404 找不到文件。. */
    private void serveStatic(HttpServletRequest request, String decoded, HttpServletResponse response, boolean body) throws IOException {
        if (decoded.isEmpty() || decoded.charAt(0) != '/' || hasInvalidPathChars(decoded)) {
            GuardFilter.writeJson(request, response, 404, "路径无效。");
            return;
        }
        String rest = decoded.length() > 1 ? decoded.substring(1) : "index.html";
        String[] parts = rest.split("/", -1);
        for (String part : parts) {
            if (part.isEmpty() || part.charAt(0) == '.'
                    || part.endsWith(" ") || part.endsWith(".")) {
                GuardFilter.writeJson(request, response, 404, "路径无效。");
                return;
            }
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
                GuardFilter.writeJson(request, response, 404, "找不到文件。");
                return;
            }
            content = Files.readAllBytes(file);
        } catch (IOException | InvalidPathException e) {
            GuardFilter.writeJson(request, response, 404, "找不到文件。");
            return;
        }
        // Conditional GET: strong ETag over the bytes + file mtime.
        String etag = etag(content);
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
        response.setHeader("Content-Length", String.valueOf(content.length));
        if (body) {
            response.getOutputStream().write(content);
        }
    }

    private static String etag(byte[] content) {
        try {
            byte[] digest = java.security.MessageDigest.getInstance("SHA-256").digest(content);
            StringBuilder hex = new StringBuilder("\"");
            for (int i = 0; i < 8; i++) {
                hex.append(Character.forDigit((digest[i] >> 4) & 0xF, 16))
                        .append(Character.forDigit(digest[i] & 0xF, 16));
            }
            return hex.append('"').toString();
        } catch (java.security.NoSuchAlgorithmException e) {
            return "\"" + Integer.toHexString(java.util.Arrays.hashCode(content)) + "\"";
        }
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
            Map.entry("md", "text/markdown"),
            Map.entry("json", "application/json"));
}
