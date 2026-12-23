package com.zhiyu;

import com.sun.net.httpserver.HttpServer;
import com.zhiyu.ai.ConfigHolder;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;

/** Port of tests/test_server.py offline/local/redirect AI routes and the /api/parse route. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class AiRoutesTest {

    @LocalServerPort
    int port;

    @Autowired
    ConfigHolder holder;

    private HttpServer mock;

    @AfterEach
    void restore() {
        if (mock != null) {
            mock.stop(0);
            mock = null;
        }
        holder.set(new ZhiyuConfig());
    }

    record Resp(int status, String body) {
    }

    private Resp post(String path, byte[] body, String contentType) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) URI.create("http://127.0.0.1:" + port + path)
                .toURL().openConnection();
        conn.setRequestMethod("POST");
        conn.setInstanceFollowRedirects(false);
        if (contentType != null) {
            conn.setRequestProperty("Content-Type", contentType);
        }
        conn.setDoOutput(true);
        conn.getOutputStream().write(body);
        int status = conn.getResponseCode();
        InputStream in = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        if (in != null) {
            in.transferTo(buffer);
            in.close();
        }
        conn.disconnect();
        return new Resp(status, buffer.toString(StandardCharsets.UTF_8));
    }

    @Test
    void offlineRejectsBadBodiesAndAnswers503() throws Exception {
        assertEquals(400, post("/api/ai", "{".getBytes(StandardCharsets.UTF_8),
                "application/json; charset=utf-8").status());
        assertEquals(400, post("/api/ai", "{}".getBytes(StandardCharsets.UTF_8),
                "application/json").status());
        Resp offline = post("/api/ai", "{\"system\":\"\",\"prompt\":\"hello\"}".getBytes(StandardCharsets.UTF_8),
                "application/json");
        assertEquals(503, offline.status());
        assertTrue(offline.body().contains("AI 服务未配置"), offline.body());
    }

    private HttpServer startMock(int replyStatus, String replyBody,
                                 AtomicReference<String> capturedAuth) throws Exception {
        AtomicReference<String> captured = new AtomicReference<>();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            captured.set(exchange.getRequestMethod() + " " + exchange.getRequestURI().getPath());
            capturedAuth.set(exchange.getRequestHeaders().getFirst("Authorization"));
            exchange.getRequestBody().transferTo(OutputStream.nullOutputStream());
            byte[] reply = replyBody.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(replyStatus, reply.length);
            exchange.getResponseBody().write(reply);
            exchange.close();
        });
        server.start();
        lastCapture = captured;
        return server;
    }

    private AtomicReference<String> lastCapture;

    @Test
    void localOllamaRoundTrip() throws Exception {
        AtomicReference<String> auth = new AtomicReference<>();
        mock = startMock(200, "{\"choices\":[{\"message\":{\"content\":\"practice\"}}]}", auth);
        int mockPort = mock.getAddress().getPort();
        holder.set(new ZhiyuConfig(Map.of(
                "ZHIYU_BASE_URL", "http://localhost:" + mockPort + "/v1/",
                "ZHIYU_MODEL", "test")));
        Resp status = getJson("/api/status");
        assertEquals(200, status.status());
        assertTrue(status.body().contains("\"ai\": true"), status.body());
        assertTrue(status.body().contains("localhost:" + mockPort), status.body());

        Resp reply = post("/api/ai",
                "{\"system\":\"rules\",\"prompt\":\"mental math\"}".getBytes(StandardCharsets.UTF_8),
                "application/json");
        assertEquals(200, reply.status());
        assertEquals("{\"text\": \"practice\"}", reply.body());
        // exact path built from base without the trailing slash, never forwarded auth on loopback no-key
        assertEquals("POST /v1/chat/completions", lastCapture.get());
        assertNull(auth.get());
    }

    @Test
    void redirectIsNotFollowedAndKeyStaysOut() throws Exception {
        AtomicReference<String> auth = new AtomicReference<>();
        mock = startMock(302, "fictional-key", auth);
        int mockPort = mock.getAddress().getPort();
        holder.set(new ZhiyuConfig(Map.of(
                "ZHIYU_BASE_URL", "http://127.0.0.1:" + mockPort + "/v1",
                "ZHIYU_MODEL", "m",
                "ZHIYU_API_KEY", "fictional-key")));
        Resp status = getJson("/api/status");
        assertFalse(status.body().contains("fictional-key"), status.body());
        Resp reply = post("/api/ai",
                "{\"system\":\"t\",\"prompt\":\"Q\"}".getBytes(StandardCharsets.UTF_8), "application/json");
        assertEquals(502, reply.status());
        assertFalse(reply.body().contains("fictional-key"), reply.body());
        assertEquals("Bearer fictional-key", auth.get());
    }

    private Resp getJson(String path) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) URI.create("http://127.0.0.1:" + port + path)
                .toURL().openConnection();
        int status = conn.getResponseCode();
        InputStream in = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        in.transferTo(buffer);
        conn.disconnect();
        return new Resp(status, buffer.toString(StandardCharsets.UTF_8));
    }

    @Test
    void parseRouteOverHttp() throws Exception {
        Resp ok = post("/api/parse?name=" + URIEncoder.encode("复习.txt"),
                "动量".getBytes(StandardCharsets.UTF_8), "application/octet-stream");
        assertEquals(200, ok.status());
        assertTrue(ok.body().contains("第 1 行"), ok.body());
        assertTrue(ok.body().contains("动量"), ok.body());

        Resp noName = post("/api/parse", "no name".getBytes(StandardCharsets.UTF_8),
                "application/octet-stream");
        assertEquals(400, noName.status());

        Resp badType = post("/api/parse?name=a.txt", "wrong".getBytes(StandardCharsets.UTF_8), null);
        assertEquals(415, badType.status());

        long saved = com.zhiyu.parse.ParseService.maxUpload;
        try {
            com.zhiyu.parse.ParseService.maxUpload = 3;
            Resp tooBig = post("/api/parse?name=a.md", "large".getBytes(StandardCharsets.UTF_8),
                    "application/octet-stream");
            assertEquals(413, tooBig.status());
        } finally {
            com.zhiyu.parse.ParseService.maxUpload = saved;
        }
    }

    static final class URIEncoder {
        static String encode(String value) {
            return java.net.URLEncoder.encode(value, StandardCharsets.UTF_8);
        }
    }
}
