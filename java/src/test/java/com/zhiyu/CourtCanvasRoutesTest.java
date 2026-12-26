package com.zhiyu;

import com.zhiyu.store.Json;
import com.zhiyu.store.Store;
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
import java.sql.DriverManager;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/** 案号生命周期与答辩原文截断（court-canvas 后端组 1.2）。 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class CourtCanvasRoutesTest {

    static Path dataDir;

    @LocalServerPort
    int port;

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry registry) throws Exception {
        Path publicDir = Files.createTempDirectory("zhiyu-court-public");
        Files.writeString(publicDir.resolve("index.html"), "OK");
        dataDir = Files.createTempDirectory("zhiyu-court-data");
        registry.add("zhiyu.public", publicDir::toString);
        registry.add("zhiyu.data-dir", dataDir::toString);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> request(String method, String path, Object body) throws Exception {
        HttpClient client = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(Duration.ofSeconds(10)).build();
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(Duration.ofSeconds(20));
        if ("GET".equals(method)) {
            builder.GET();
        } else if ("DELETE".equals(method)) {
            builder.DELETE();
        } else {
            builder.method(method, HttpRequest.BodyPublishers.ofByteArray(
                    com.zhiyu.PyJson.dumps(body).getBytes(StandardCharsets.UTF_8)));
            builder.header("Content-Type", "application/json");
        }
        HttpResponse<byte[]> response = client.send(builder.build(), HttpResponse.BodyHandlers.ofByteArray());
        assertEquals(200, response.statusCode(), path + " -> " + response.statusCode());
        return (Map<String, Object>) Json.parse(new String(response.body(), StandardCharsets.UTF_8));
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> threads() throws Exception {
        return (List<Map<String, Object>>) request("GET", "/api/workspace", null).get("threads");
    }

    private String newThread(String title) throws Exception {
        return (String) request("POST", "/api/threads",
                Map.of("title", title, "claim", "案号测试主张", "fragmentIds", List.of())).get("id");
    }

    @Test
    @SuppressWarnings("unchecked")
    void caseNumbersAssignIncrementallyNeverReuseAndBackfill() throws Exception {
        String id1 = newThread("一案");
        String id2 = newThread("二案");
        String id3 = newThread("三案");
        Map<String, Integer> byId = new LinkedHashMap<>();
        for (Map<String, Object> t : threads()) {
            byId.put((String) t.get("id"), ((Number) t.get("caseNo")).intValue());
        }
        int n1 = byId.get(id1), n2 = byId.get(id2), n3 = byId.get(id3);
        assertTrue(n1 > 0 && n2 == n1 + 1 && n3 == n2 + 1,
                "按创建序连续递增：" + n1 + "," + n2 + "," + n3);

        // 删除中间案 → 其余案号不前移、新案不回收旧号
        request("DELETE", "/api/threads/" + id2, null);
        String id4 = newThread("四案");
        int n4 = 0;
        for (Map<String, Object> t : threads()) {
            if (t.get("id").equals(id4)) {
                n4 = ((Number) t.get("caseNo")).intValue();
            }
        }
        assertTrue(n4 > n3, "新案接最大号顺延（" + n3 + "→" + n4 + "），不复用被删的 " + n2);
        int still = -1;
        for (Map<String, Object> t : threads()) {
            if (t.get("id").equals(id3)) {
                still = ((Number) t.get("caseNo")).intValue();
            }
        }
        assertEquals(n3, still, "存量案号不受删除影响");

        // 模拟脏行（旧库/手改 0）：新进程打开同一库时启动回填补齐
        request("POST", "/api/threads", Map.of("title", "五案", "claim", "回填", "fragmentIds", List.of()));
        try (java.sql.Connection conn = DriverManager.getConnection(
                "jdbc:sqlite:" + dataDir.resolve("zhiyu.db3")); java.sql.Statement st = conn.createStatement()) {
            st.executeUpdate("UPDATE threads SET case_no=0 WHERE case_no=4");
        }
        Store reseed = new Store(dataDir.resolve("zhiyu.db3")); // 构造即迁移+回填
        reseed.close();
        int healed = -1;
        for (Map<String, Object> t : threads()) {
            if (t.get("caseNo") != null && ((Number) t.get("caseNo")).intValue() == 0) {
                fail("回填后不应残留 caseNo=0");
            }
            if ("四案".equals(t.get("title"))) {
                healed = ((Number) t.get("caseNo")).intValue();
            }
        }
        assertTrue(healed > 0, "回填补出正号：" + healed);
    }

    @Test
    @SuppressWarnings("unchecked")
    void roundTextTruncatedTo180AndOldRecordsUntouched() throws Exception {
        String tid = newThread("余晖案");
        String longText = "长".repeat(300);
        Map<String, Object> saved = request("POST", "/api/threads/" + tid + "/debates", Map.of(
                "outcome", "胜",
                "rounds", List.of(Map.of("kind", "找证据", "ok", true, "hits", 1, "total", 2, "text", longText),
                        Map.of("kind", "反例", "ok", true, "hits", 0, "total", 1))));
        List<Map<String, Object>> debates = (List<Map<String, Object>>) saved.get("debates");
        List<Map<String, Object>> rounds = (List<Map<String, Object>>) debates.get(0).get("rounds");
        assertEquals(180, ((String) rounds.get(0).get("text")).length(), "300 字截到 180");
        assertFalse(rounds.get(1).containsKey("text"), "无 text 的旧形状不被补字段");
    }
}
