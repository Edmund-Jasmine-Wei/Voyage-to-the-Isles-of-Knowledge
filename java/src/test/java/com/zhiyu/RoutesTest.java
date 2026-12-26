package com.zhiyu;

import com.zhiyu.web.GuardFilter;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

/** Port of tests/test_server.py Routes: root serving, traversal, origin/host guards, offline status. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class RoutesTest {

    static Path publicDir;

    @LocalServerPort
    int port;

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry registry) throws Exception {
        publicDir = Files.createTempDirectory("zhiyu-public");
        Files.writeString(publicDir.resolve("index.html"), "OK");
        Files.writeString(publicDir.resolve("404.html"), "<!doctype html><title>404</title><p>PAGE404</p>");
        Files.createDirectories(publicDir.resolve(".well-known"));
        Files.writeString(publicDir.resolve(".well-known/assetlinks.json"), "[{\"twa\":true}]");
        registry.add("zhiyu.public", () -> publicDir.toString());
    }

    record Resp(int status, String body, HttpURLConnection conn) {
    }

    Resp request(String method, String path, String... headers) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) URI.create("http://127.0.0.1:" + port + path)
                .toURL().openConnection();
        conn.setInstanceFollowRedirects(false);
        conn.setRequestMethod(method);
        for (int i = 0; i < headers.length; i += 2) {
            conn.setRequestProperty(headers[i], headers[i + 1]);
        }
        if (method.equals("POST")) {
            conn.setDoOutput(true);
            conn.getOutputStream().write("{}".getBytes(StandardCharsets.UTF_8));
        }
        int status = conn.getResponseCode();
        InputStream in = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
        String body = in == null ? "" : new String(in.readAllBytes(), StandardCharsets.UTF_8);
        conn.disconnect();
        return new Resp(status, body, conn);
    }

    @Test
    void rootAndHeaders() throws Exception {
        Resp ok = request("GET", "/");
        assertEquals(200, ok.status());
        assertEquals("OK", ok.body());
        assertEquals(GuardFilter.CSP, ok.conn().getHeaderField("Content-Security-Policy"));
        assertEquals("no-cache", ok.conn().getHeaderField("Cache-Control"));
        assertEquals("nosniff", ok.conn().getHeaderField("X-Content-Type-Options"));
        String etag = ok.conn().getHeaderField("ETag");
        assertNotNull(etag);
        Resp revalidated = request("GET", "/", "If-None-Match", etag);
        assertEquals(304, revalidated.status());
        assertEquals("", revalidated.body());
        assertEquals("no-store", request("GET", "/api/status").conn().getHeaderField("Cache-Control"));

        Resp head = request("HEAD", "/");
        assertEquals(200, head.status());
        assertEquals("", head.body());
        assertEquals("2", head.conn().getHeaderField("Content-Length"));
    }

    /**
     * Port of test_root_and_traversal. Deviation (documented in docs/java-parity-map.md):
     * Tomcat 10 rejects raw/encoded traversal at the connector with a 400 page BEFORE the
     * servlet layer, where python answered its 404 JSON. Both reject; nothing leaks. The
     * app layer still answers python-shaped 404 JSON for everything that reaches it.
     */
    @Test
    void traversalRejected() throws Exception {
        for (String bad : new String[]{"/../server.py", "/%2e%2e/server.py", "/..%5Cserver.py",
                "/%2fserver.py", "/index.html:secret"}) {
            Resp resp = request("GET", bad);
            assertNotEquals(200, resp.status(), bad);
            assertTrue(resp.status() == 400 || resp.status() == 404, bad);
            assertFalse(resp.body().contains("collect_pages"), bad);
            if (resp.status() == 404) {
                assertTrue(resp.body().contains("error"), bad);
            }
        }
        Resp missing = request("GET", "/missing.js");
        assertEquals(404, missing.status());
        assertTrue(missing.body().contains("找不到文件。"));

        Resp missingPage = request("GET", "/no-such-page");
        assertEquals(404, missingPage.status());
        assertTrue(missingPage.body().contains("PAGE404"));
        assertTrue(missingPage.conn().getHeaderField("Content-Type").startsWith("text/html"));

        Resp headPage = request("HEAD", "/no-such-page");
        assertEquals(404, headPage.status());
        assertEquals("", headPage.body());
        assertTrue(headPage.conn().getHeaderField("Content-Type").startsWith("text/html"));
    }

    @Test
    void originAndHost() throws Exception {
        assertEquals(403, request("GET", "/", "Host", "bad.example").status());
        assertEquals(403, request("POST", "/api/ai", "Origin", "https://bad.example").status());
        assertEquals(403, request("POST", "/api/ai", "Origin", "null").status());
        assertEquals(403, request("POST", "/api/ai", "Sec-Fetch-Site", "cross-site").status());
    }

    @Test
    void offlineStatusAndUnknownApi() throws Exception {
        Resp status = request("GET", "/api/status");
        assertEquals(200, status.status());
        assertEquals("{\"ai\": false, \"model\": \"deepseek-flash\", \"provider\": \"api.deepseek.com\"}",
                status.body());
        Resp unknown = request("GET", "/api/unknown");
        assertEquals(404, unknown.status());
        assertTrue(unknown.body().contains("接口不存在。"));
        assertEquals(404, request("DELETE", "/api/status").status());
        assertEquals(501, request("OPTIONS", "/").status());
    }

    @Test
    void wellKnownServedButOtherDotPathsStayRejected() throws Exception {
        Resp links = request("GET", "/.well-known/assetlinks.json");
        assertEquals(200, links.status());
        assertTrue(links.body().contains("twa"), links.body());
        assertEquals(404, request("GET", "/.secret").status());
        assertEquals(404, request("GET", "/.well-known/../secret").status(), "点段回跳不得借道放行");
    }
}
