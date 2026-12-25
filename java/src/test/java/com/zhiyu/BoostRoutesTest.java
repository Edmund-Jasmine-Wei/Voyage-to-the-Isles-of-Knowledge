package com.zhiyu;

import com.sun.net.httpserver.HttpServer;
import com.zhiyu.ai.ConfigHolder;
import com.zhiyu.store.Json;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.net.URI;
import java.net.InetSocketAddress;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/** HTTP contract for the court-debate AI boost endpoint and debate boosts bookkeeping. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class BoostRoutesTest {

    static final String QUOTE = "机会成本是被放弃的最佳替代方案的价值。沉没成本是已经产生且无法收回的成本。";

    @LocalServerPort
    int port;

    @Autowired
    ConfigHolder holder;

    private HttpServer mock;

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry registry) throws Exception {
        Path publicDir = Files.createTempDirectory("zhiyu-boost-api-public");
        Files.writeString(publicDir.resolve("index.html"), "OK");
        Path dataDir = Files.createTempDirectory("zhiyu-boost-api-data");
        registry.add("zhiyu.public", publicDir::toString);
        registry.add("zhiyu.data-dir", dataDir::toString);
    }

    @AfterEach
    void restore() {
        if (mock != null) {
            mock.stop(0);
            mock = null;
        }
        holder.set(new ZhiyuConfig());
    }

    record Resp(int status, Map<String, Object> json, String text) {
    }

    private static Map<String, Object> map(Object... kv) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            out.put((String) kv[i], kv[i + 1]);
        }
        return out;
    }

    @SuppressWarnings("unchecked")
    private Resp request(String method, String path, Object body) throws Exception {
        HttpClient client = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(Duration.ofSeconds(10)).build();
        HttpRequest.Builder builder = HttpRequest
                .newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(Duration.ofSeconds(15));
        if (body == null) {
            builder.method(method, HttpRequest.BodyPublishers.noBody());
        } else {
            builder.method(method, HttpRequest.BodyPublishers.ofByteArray(
                    com.zhiyu.PyJson.dumps(body).getBytes(StandardCharsets.UTF_8)));
            builder.header("Content-Type", "application/json");
        }
        HttpResponse<byte[]> response = client.send(builder.build(), HttpResponse.BodyHandlers.ofByteArray());
        String text = new String(response.body(), StandardCharsets.UTF_8);
        Map<String, Object> json = text.trim().startsWith("{") ? (Map<String, Object>) Json.parse(text) : null;
        return new Resp(response.statusCode(), json, text);
    }

    private Resp post(String path, Object body) throws Exception {
        return request("POST", path, body);
    }

    /** 建一条带碎片的线索，返回线程 id。 */
    private String threadFixture(String name) throws Exception {
        Resp course = post("/api/courses", map("name", name, "cover", 1, "exam", "2026-12-30",
                "goal", 80, "minutes", 30));
        assertEquals(200, course.status());
        String cid = (String) course.json().get("id");
        assertEquals(200, post("/api/courses/" + cid + "/sources", map(
                "source", map("id", "s1", "name", "s1.md", "type", "notes",
                        "pages", List.of(map("label", "第 1 页", "text", QUOTE))),
                "cards", List.of(), "sourceOnly", true)).status());
        String fid = (String) post("/api/fragments", map("courseId", cid, "sourceId", "s1",
                "page", 0, "quote", QUOTE)).json().get("id");
        return (String) post("/api/threads", map("title", name + "线", "claim", "机会成本影响决策",
                "fragmentIds", List.of(fid))).json().get("id");
    }

    private void mockReply(String content) throws Exception {
        String envelope = Json.dumps(map("choices", List.of(map("message", map("content", content)))));
        mock = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        mock.createContext("/", exchange -> {
            exchange.getRequestBody().transferTo(java.io.OutputStream.nullOutputStream());
            byte[] reply = envelope.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, reply.length);
            exchange.getResponseBody().write(reply);
            exchange.close();
        });
        mock.start();
        holder.set(new ZhiyuConfig(Map.of(
                "ZHIYU_BASE_URL", "http://127.0.0.1:" + mock.getAddress().getPort() + "/v1",
                "ZHIYU_MODEL", "m",
                "ZHIYU_API_KEY", "fictional-key")));
    }

    @Test
    void boostGuardsThreadAndBody() throws Exception {
        assertEquals(404, post("/api/threads/t-missing/boost",
                map("round", map("kind", "找证据", "quote", "q", "claim", "c"))).status(), "未知线索必须 404");
        String tid = threadFixture("守卫课");
        assertEquals(400, post("/api/threads/" + tid + "/boost", map()).status(), "缺 round 必须 400");
        assertEquals(400, post("/api/threads/" + tid + "/boost",
                map("round", map("kind", "找证据", "quote", "字".repeat(801), "claim", "c"))).status(),
                "引文超 800 字必须 400 且不发送");
        assertEquals(400, post("/api/threads/" + tid + "/boost",
                map("round", map("kind", "找证据", "quote", "q", "claim", "话".repeat(201)))).status(),
                "主张超 200 字必须 400 且不发送");
    }

    @Test
    void boostNeedsModelAndFallsBackOnGarbage() throws Exception {
        String tid = threadFixture("回退课");
        holder.set(new ZhiyuConfig());
        Resp offline = post("/api/threads/" + tid + "/boost",
                map("round", map("kind", "找证据", "quote", QUOTE, "claim", "机会成本影响决策")));
        assertEquals(503, offline.status(), "未配置模型必须 503 明说");
        assertNotNull(offline.json());
        assertTrue(offline.json().containsKey("error"), "503 带中文错误");

        mockReply("这不是 JSON，只是随口一句话。");
        Resp garbage = post("/api/threads/" + tid + "/boost",
                map("round", map("kind", "找证据", "quote", QUOTE, "claim", "机会成本影响决策")));
        assertEquals(200, garbage.status(), "响应不合规必须 200 fallback，不能报错");
        assertEquals(Boolean.TRUE, garbage.json().get("fallback"));

        mockReply(Json.dumps(map("question", "口径都没定，结论从何谈起？", "taunt", "小水手，你的账本在漏水。",
                "keywords", List.of("口径", "成本", "决策", "多余"))));
        Resp tooMany = post("/api/threads/" + tid + "/boost",
                map("round", map("kind", "找证据", "quote", QUOTE, "claim", "机会成本影响决策")));
        assertEquals(200, tooMany.status());
        assertEquals(Boolean.TRUE, tooMany.json().get("fallback"), "keywords 超 3 个必须回退");
    }

    @Test
    @SuppressWarnings("unchecked")
    void boostServesValidTurnAndDebatesStoreBoosts() throws Exception {
        String tid = threadFixture("增强课");
        mockReply("```json\n" + Json.dumps(map("question", "沉没成本不该影响决策，你的主张怎么绕开它？",
                "taunt", "证据的锚链，你只握住了半截。", "keywords", List.of("口径", "替代"))) + "\n```");
        Resp turn = post("/api/threads/" + tid + "/boost",
                map("round", map("kind", "反例", "quote", QUOTE, "claim", "机会成本影响决策")));
        assertEquals(200, turn.status(), turn.text());
        assertEquals("沉没成本不该影响决策，你的主张怎么绕开它？", turn.json().get("question"), turn.text());
        assertEquals(List.of("口径", "替代"), turn.json().get("keywords"));

        Resp saved = post("/api/threads/" + tid + "/debates", map("outcome", "胜",
                "rounds", List.of(map("kind", "反例", "ok", true, "hits", 1)), "boosts", 2));
        assertEquals(200, saved.status(), saved.text());
        List<Map<String, Object>> debates = (List<Map<String, Object>>) saved.json().get("debates");
        assertEquals(2, debates.get(0).get("boosts"));

        Resp clamped = post("/api/threads/" + tid + "/debates", map("outcome", "险胜",
                "rounds", List.of(map("kind", "找证据", "ok", true)), "boosts", 999));
        List<Map<String, Object>> after = (List<Map<String, Object>>) clamped.json().get("debates");
        assertEquals(99, after.get(0).get("boosts"), "boosts 必须 clamp 到 99");

        Resp plain = post("/api/threads/" + tid + "/debates", map("outcome", "休庭待考",
                "rounds", List.of(map("kind", "限制", "ok", false))));
        List<Map<String, Object>> rows = (List<Map<String, Object>>) plain.json().get("debates");
        assertEquals(0, rows.get(0).get("boosts"), "不带 boosts 缺省 0");
    }
}
