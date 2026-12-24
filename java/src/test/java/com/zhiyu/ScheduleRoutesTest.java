package com.zhiyu;

import com.zhiyu.store.Json;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.net.URI;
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

/** HTTP contract for point schedule (tide salvage). */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ScheduleRoutesTest {

    static final String TEXT_A = "机会成本是被放弃的最佳替代方案的价值。沉没成本是已经产生且无法收回的成本。";
    static final String TEXT_B = "边际效用是消费者每多消费一单位商品所增加的满足感。";
    static final String QUOTE_A = "机会成本是被放弃的最佳替代方案的价值。";
    static final String QUOTE_B = "边际效用是消费者每多消费一单位商品所增加的满足感。";

    @LocalServerPort
    int port;

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry registry) throws Exception {
        Path publicDir = Files.createTempDirectory("zhiyu-fragment-api-public");
        Files.writeString(publicDir.resolve("index.html"), "OK");
        Path dataDir = Files.createTempDirectory("zhiyu-fragment-api-data");
        registry.add("zhiyu.public", publicDir::toString);
        registry.add("zhiyu.data-dir", dataDir::toString);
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
        if (method.equals("GET")) {
            builder.GET();
        } else if (body == null) {
            builder.method(method, HttpRequest.BodyPublishers.noBody());
        } else {
            byte[] payload = com.zhiyu.PyJson.dumps(body).getBytes(StandardCharsets.UTF_8);
            builder.method(method, HttpRequest.BodyPublishers.ofByteArray(payload));
            builder.header("Content-Type", "application/json");
        }
        HttpResponse<byte[]> response = client.send(builder.build(), HttpResponse.BodyHandlers.ofByteArray());
        String text = new String(response.body(), StandardCharsets.UTF_8);
        Map<String, Object> json = text.trim().startsWith("{") ? (Map<String, Object>) Json.parse(text) : null;
        return new Resp(response.statusCode(), json, text);
    }

    private Resp get(String path) throws Exception {
        return request("GET", path, null);
    }

    private Resp post(String path, Object body) throws Exception {
        return request("POST", path, body);
    }

    private Resp patch(String path, Object body) throws Exception {
        return request("PATCH", path, body);
    }

    private String courseWithSource(String name, String sourceId, String text) throws Exception {
        Resp course = post("/api/courses", map("name", name, "cover", 1, "exam", "2026-12-30",
                "goal", 80, "minutes", 30));
        assertEquals(200, course.status());
        String cid = (String) course.json().get("id");
        Resp added = post("/api/courses/" + cid + "/sources", map(
                "source", map("id", sourceId, "name", sourceId + ".md", "type", "notes",
                        "pages", List.of(map("label", "第 1 页", "text", text))),
                "cards", List.of(), "sourceOnly", true));
        assertEquals(200, added.status(), added.text());
        return cid;
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> list(Map<String, Object> data, String key) {
        return (List<Map<String, Object>>) data.get(key);
    }

    @Test
    void schedulePointIsIdempotentAndCreatesMissingRow() throws Exception {
        Resp course = post("/api/courses", map("name", "排期课", "cover", 1, "exam", "2026-12-30",
                "goal", 80, "minutes", 30,
                "sources", List.of(map("id", "sx", "name", "x.md", "type", "notes",
                        "pages", List.of(map("label", "第 1 页", "text", TEXT_A)))),
                "points", List.of(map("id", "px", "title", "机会成本", "section", "第一章", "reason", "正文摘录",
                        "body", QUOTE_A, "question", "q", "answer", "a",
                        "blank", "机会成本是____。", "key", "被放弃", "choices", List.of(),
                        "quote", QUOTE_A, "sourceId", "sx", "page", 0, "priority", 3))));
        assertEquals(200, course.status(), course.text());
        List<Map<String, Object>> points = (List<Map<String, Object>>) course.json().get("points");
        String pid = (String) points.get(0).get("id");

        assertEquals(400, post("/api/points/" + pid + "/schedule", map("day", "12-25")).status());
        assertEquals(404, post("/api/points/missing/schedule", map("day", "2026-12-25")).status());
        assertEquals(200, post("/api/points/" + pid + "/schedule", map("day", "2026-12-25")).status());
        assertEquals(200, post("/api/points/" + pid + "/schedule", map("day", "2026-12-25")).status());

        Map<String, Object> workspace = get("/api/workspace").json();
        Map<String, Object> saved = ((List<Map<String, Object>>) workspace.get("courses")).stream()
                .filter(x -> x.get("points") != null)
                .flatMap(x -> ((List<Map<String, Object>>) x.get("points")).stream())
                .filter(p -> pid.equals(p.get("id"))).findFirst().orElseThrow();
        assertEquals("2026-12-25", ((Map<String, Object>) saved.get("track")).get("next"));
    }
}
