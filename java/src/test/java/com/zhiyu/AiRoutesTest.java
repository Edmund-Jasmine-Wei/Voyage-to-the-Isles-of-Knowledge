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

    private HttpServer startTypedMock(String contentType, String replyBody,
                                      AtomicReference<String> capturedBody) throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            capturedBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            byte[] reply = replyBody.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", contentType);
            exchange.sendResponseHeaders(200, reply.length);
            exchange.getResponseBody().write(reply);
            exchange.close();
        });
        server.start();
        return server;
    }

    private Resp stream(String body) throws Exception {
        return post("/api/ai/stream", body.getBytes(StandardCharsets.UTF_8), "application/json");
    }

    @Test
    void streamForwardsSseDeltasAndAsksUpstreamForStream() throws Exception {
        String sse = "data: {\"choices\":[{\"delta\":{\"content\":\"你\"}}]}\n\n"
                + "data: {\"choices\":[{\"delta\":{\"content\":\"好\"}}]}\n\n"
                + "data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"stop\"}]}\n\n"
                + "data: [DONE]\n\n";
        AtomicReference<String> captured = new AtomicReference<>();
        mock = startTypedMock("text/event-stream; charset=utf-8", sse, captured);
        int mockPort = mock.getAddress().getPort();
        holder.set(new ZhiyuConfig(Map.of(
                "ZHIYU_BASE_URL", "http://127.0.0.1:" + mockPort + "/v1",
                "ZHIYU_MODEL", "m")));

        Resp reply = stream("{\"system\":\"rules\",\"prompt\":\"hi\"}");
        assertEquals(200, reply.status(), reply.body());
        assertTrue(reply.body().contains("data: {\"delta\": \"你\"}"), reply.body());
        assertTrue(reply.body().contains("data: {\"delta\": \"好\"}"), reply.body());
        assertTrue(reply.body().contains("data: {\"done\": true}"), reply.body());
        assertTrue(reply.body().indexOf("\"你\"") < reply.body().indexOf("\"好\""), "增量顺序保持");
        assertFalse(reply.body().contains("\"error\""), reply.body());
        assertTrue(captured.get().contains("\"stream\": true"), captured.get());
    }

    @Test
    void streamAcceptsPlainJsonUpstreamAsOneDelta() throws Exception {
        AtomicReference<String> captured = new AtomicReference<>();
        mock = startTypedMock("application/json",
                "{\"choices\":[{\"message\":{\"content\":\"整段回答\"},\"finish_reason\":\"stop\"}]}", captured);
        int mockPort = mock.getAddress().getPort();
        holder.set(new ZhiyuConfig(Map.of(
                "ZHIYU_BASE_URL", "http://127.0.0.1:" + mockPort,
                "ZHIYU_MODEL", "m")));

        Resp reply = stream("{\"system\":\"s\",\"prompt\":\"q\"}");
        assertEquals(200, reply.status(), reply.body());
        assertTrue(reply.body().contains("data: {\"delta\": \"整段回答\"}"), reply.body());
        assertTrue(reply.body().contains("data: {\"done\": true}"), reply.body());
    }

    @Test
    void streamFlagsTruncatedUpstreamAsErrorNotDone() throws Exception {
        String sse = "data: {\"choices\":[{\"delta\":{\"content\":\"半截\"}}]}\n\n"
                + "data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"length\"}]}\n\n"
                + "data: [DONE]\n\n";
        AtomicReference<String> captured = new AtomicReference<>();
        mock = startTypedMock("text/event-stream", sse, captured);
        int mockPort = mock.getAddress().getPort();
        holder.set(new ZhiyuConfig(Map.of(
                "ZHIYU_BASE_URL", "http://127.0.0.1:" + mockPort,
                "ZHIYU_MODEL", "m")));

        Resp reply = stream("{\"system\":\"s\",\"prompt\":\"q\"}");
        assertEquals(200, reply.status(), reply.body());
        assertTrue(reply.body().contains("data: {\"delta\": \"半截\"}"), reply.body());
        assertTrue(reply.body().contains("模型回复被截断"), reply.body());
        assertFalse(reply.body().contains("\"done\""), "截断不得冒充完成");
    }

    @Test
    void streamPreflightFailuresStayPlainJson() throws Exception {
        assertEquals(400, stream("{").status());
        assertEquals(400, stream("{}").status());
        Resp offline = stream("{\"system\":\"\",\"prompt\":\"hello\"}");
        assertEquals(503, offline.status());
        assertTrue(offline.body().contains("AI 服务未配置"), offline.body());

        AtomicReference<String> auth = new AtomicReference<>();
        mock = startMock(401, "{\"error\":\"bad\"}", auth);
        int mockPort = mock.getAddress().getPort();
        holder.set(new ZhiyuConfig(Map.of(
                "ZHIYU_BASE_URL", "http://127.0.0.1:" + mockPort,
                "ZHIYU_MODEL", "m",
                "ZHIYU_API_KEY", "fictional-key")));
        Resp rejected = stream("{\"system\":\"s\",\"prompt\":\"q\"}");
        assertEquals(502, rejected.status(), rejected.body());
        assertTrue(rejected.body().contains("模型服务未接受密钥"), rejected.body());
        assertFalse(rejected.body().contains("data:"), rejected.body());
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
