package com.zhiyu;

import com.zhiyu.gen.Generator;
import com.zhiyu.gen.Pipeline;
import com.zhiyu.store.Json;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;

/** Port of tests/test_server.py WorkspaceRoutes + GenerateRoutes + GenerateWithFakeModel. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class WebApiRoutesTest {

    static final String SOURCE_TEXT = "机会成本是被放弃的最佳替代方案的价值。沉没成本是已经产生且无法收回的成本。";
    static final String QUOTE = "机会成本是被放弃的最佳替代方案的价值。";

    static Path publicDir;
    static Path dataDir;

    @LocalServerPort
    int port;

    @org.springframework.beans.factory.annotation.Autowired
    Generator generator;

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry registry) throws Exception {
        publicDir = Files.createTempDirectory("zhiyu-api-public");
        Files.writeString(publicDir.resolve("index.html"), "OK");
        dataDir = Files.createTempDirectory("zhiyu-api-data");
        registry.add("zhiyu.public", publicDir::toString);
        registry.add("zhiyu.data-dir", dataDir::toString);
    }

    record Resp(int status, Map<String, Object> json, String text) {
    }

    private java.net.http.HttpClient client;

    private java.net.http.HttpClient client() {
        if (client == null) {
            client = java.net.http.HttpClient.newBuilder()
                    .followRedirects(java.net.http.HttpClient.Redirect.NEVER)
                    .connectTimeout(java.time.Duration.ofSeconds(10))
                    .build();
        }
        return client;
    }

    @SuppressWarnings("unchecked")
    private Resp request(String method, String path, Object body, String contentType) throws Exception {
        java.net.http.HttpRequest.Builder builder = java.net.http.HttpRequest
                .newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(java.time.Duration.ofSeconds(15));
        byte[] payload = null;
        if (body != null) {
            payload = body instanceof byte[] b ? b
                    : com.zhiyu.PyJson.dumps(body).getBytes(StandardCharsets.UTF_8);
        }
        if (method.equals("GET")) {
            builder.GET();
        } else if (payload == null) {
            builder.method(method, java.net.http.HttpRequest.BodyPublishers.noBody());
        } else {
            builder.method(method, java.net.http.HttpRequest.BodyPublishers.ofByteArray(payload));
            builder.header("Content-Type", contentType == null ? "application/json" : contentType);
        }
        java.net.http.HttpResponse<byte[]> response = client().send(builder.build(),
                java.net.http.HttpResponse.BodyHandlers.ofByteArray());
        String text = new String(response.body(), StandardCharsets.UTF_8);
        Map<String, Object> json = null;
        if (!text.isEmpty() && text.trim().startsWith("{")) {
            json = (Map<String, Object>) Json.parse(text);
        }
        return new Resp(response.statusCode(), json, text);
    }

    private Resp get(String path) throws Exception {
        return request("GET", path, null, null);
    }

    private Resp post(String path, Object body) throws Exception {
        return request("POST", path, body, null);
    }

    private Resp patch(String path, Object body) throws Exception {
        return request("PATCH", path, body, null);
    }

    static Map<String, Object> map(Object... kv) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            out.put((String) kv[i], kv[i + 1]);
        }
        return out;
    }

    private static Map<String, Object> localCard(String sourceId) {
        return map("title", "机会成本", "section", "第一章", "reason", "重点标注", "body", QUOTE,
                "question", "什么是机会成本？", "answer", QUOTE,
                "blank", "机会成本是____的最佳替代方案的价值。", "key", "被放弃", "choices", List.of(),
                "quote", QUOTE, "sourceId", sourceId, "page", 0, "priority", 3);
    }

    static Map<String, Object> v1Workspace() {
        Map<String, Object> point = localCard("s1");
        point.put("id", "p1");
        point.put("track", map("tries", 1, "correct", 1, "miss", 0, "streak", 1, "ok", true,
                "day", "2026-12-20", "next", "2026-12-21"));
        return map("version", 1, "name", "同学", "courses", List.of(
                map("id", "c1", "name", "经济学基础", "cover", 1, "exam", "2026-12-30", "goal", 80,
                        "minutes", 30, "updated", 1700000000000L,
                        "sources", List.of(map("id", "s1", "name", "笔记.md", "type", "notes",
                                "pages", List.of(map("label", "第 1 行", "text", SOURCE_TEXT)))),
                        "points", List.of(point),
                        "history", List.of(map("point", "p1", "day", "2026-12-20", "ok", true)))));
    }

    private String seedCourse(String name) throws Exception {
        return seedCourse(name, SOURCE_TEXT, QUOTE);
    }

    @SuppressWarnings("unchecked")
    private String seedCourse(String name, String text, String quote) throws Exception {
        Resp course = post("/api/courses", map("name", name, "cover", 1, "exam", "2026-12-30", "goal", 80,
                "minutes", 30));
        assertEquals(200, course.status());
        String id = (String) course.json().get("id");
        Map<String, Object> source = map("id", "s1", "name", "笔记.md", "type", "notes",
                "pages", List.of(map("label", "第 1 行", "text", text)));
        Map<String, Object> card = localCard("s1");
        card.put("quote", quote);
        card.put("body", quote);
        card.put("answer", quote);
        Resp added = post("/api/courses/" + id + "/sources", map("source", source, "cards", List.of(card)));
        assertEquals(200, added.status());
        assertEquals(1, ((Number) added.json().get("added")).intValue());
        return id;
    }

    // ------------------------------------------------------------ 4.1 routes

    @Test
    @Order(1)
    @SuppressWarnings("unchecked")
    void workspaceProfileAndCourseCrud() throws Exception {
        Resp ws = get("/api/workspace");
        assertEquals(200, ws.status());
        assertEquals(2, ((Number) ws.json().get("version")).intValue());
        assertEquals("同学", ws.json().get("name"));
        assertEquals(false, ws.json().get("initialized"));
        assertEquals(List.of(), ws.json().get("courses"));

        assertEquals(200, request("PUT", "/api/profile", map("name", "小明"), null).status());
        assertEquals("小明", request("PUT", "/api/profile", map("name", "小明"), null).json().get("name"));
        assertEquals(400, request("PUT", "/api/profile", map("name", "  "), null).status());
        assertEquals("小明", get("/api/workspace").json().get("name"));

        Resp course = post("/api/courses", map("name", "经济学", "cover", 2, "exam", "2026-12-30", "goal", 90,
                "minutes", 45));
        assertEquals(200, course.status());
        assertEquals("经济学", course.json().get("name"));
        assertEquals(2, ((Number) course.json().get("cover")).intValue());
        assertEquals(90, ((Number) course.json().get("goal")).intValue());
        String courseId = (String) course.json().get("id");

        assertEquals(400, post("/api/courses", map("name", "")).status());
        assertEquals(400, post("/api/courses", map("name", "x", "goal", 75)).status());
        assertEquals(400, post("/api/courses", map("name", "x", "exam", "2026-13-40")).status());

        Resp updated = patch("/api/courses/" + courseId, map("name", "经济学 2", "goal", 60));
        assertEquals("经济学 2", updated.json().get("name"));
        assertEquals(60, ((Number) updated.json().get("goal")).intValue());
        assertEquals(400, patch("/api/courses/" + courseId, map("goal", 10)).status());
        assertEquals(404, patch("/api/courses/missing", map("name", "x")).status());
        assertEquals(404, request("DELETE", "/api/courses/missing", null, null).status());

        Map<String, Object> source = map("id", "s1", "name", "笔记.md", "type", "notes",
                "pages", List.of(map("label", "第 1 行", "text", SOURCE_TEXT)));
        Resp added = post("/api/courses/" + courseId + "/sources", map("source", source,
                "cards", List.of(localCard("s1"))));
        assertEquals(200, added.status());
        assertEquals(1, ((Number) added.json().get("added")).intValue());
        List<String> pointIds = (List<String>) added.json().get("pointIds");
        String pointId = pointIds.get(0);

        assertEquals(400, post("/api/courses/" + courseId + "/sources",
                map("source", source, "cards", List.of(localCard("s1")))).status());
        assertEquals(400, post("/api/courses/" + courseId + "/sources",
                map("source", map("id", "s2", "name", "笔记.md", "type", "notes",
                                "pages", List.of(map("label", "第 1 行", "text", SOURCE_TEXT))),
                        "cards", List.of(localCardWith("s2", "凭空捏造")))).status());
        assertEquals(400, post("/api/courses/" + courseId + "/sources",
                map("source", map("id", "s2", "name", "笔记.md", "type", "notes",
                                "pages", List.of(map("label", "第 1 行", "text", SOURCE_TEXT))),
                        "cards", List.of())).status());
        assertEquals(415, request("POST", "/api/courses/" + courseId + "/sources", "{}".getBytes(),
                "text/plain").status());
        assertEquals(404, post("/api/courses/missing/sources",
                map("source", map("id", "s3", "name", "笔记.md", "type", "notes",
                                "pages", List.of(map("label", "第 1 行", "text", SOURCE_TEXT))),
                        "cards", List.of(localCard("s3")))).status());
        assertEquals(400, post("/api/courses/" + courseId + "/review",
                map("pointId", "missing", "ok", true)).status());

        Resp review = post("/api/courses/" + courseId + "/review",
                map("pointId", pointId, "ok", true, "answer", "", "mode", "mix"));
        assertEquals(200, review.status());
        Map<String, Object> track = (Map<String, Object>) review.json().get("track");
        assertEquals(1, ((Number) track.get("tries")).intValue());
        assertEquals(true, track.get("ok"));
        assertEquals(400, post("/api/courses/" + courseId + "/review",
                map("pointId", pointId, "ok", false, "answer", "答错了", "mode", "nope")).status());
        review = post("/api/courses/" + courseId + "/review",
                map("pointId", pointId, "ok", false, "answer", "答错了", "mode", "blank"));
        track = (Map<String, Object>) review.json().get("track");
        assertEquals(1, ((Number) track.get("miss")).intValue());
        assertEquals(0, ((Number) track.get("streak")).intValue());
        assertEquals(404, post("/api/courses/missing/review", map("pointId", "x", "ok", true)).status());

        Resp edited = patch("/api/points/" + pointId, map("title", "机会成本（改）", "body", "新讲解"));
        assertEquals(200, edited.status());
        assertEquals("机会成本（改）", edited.json().get("title"));
        assertEquals(400, patch("/api/points/missing", map("title", "x")).status());

        Map<String, Object> wsCourse = first((List<Map<String, Object>>) get("/api/workspace").json()
                .get("courses"));
        assertEquals(1, ((List<Object>) first((List<Map<String, Object>>) wsCourse.get("points"))
                .get("questions") instanceof List ? ((List<Object>) first(
                (List<Map<String, Object>>) wsCourse.get("points")).get("questions")).size() : 0));
        assertEquals(2, ((List<Object>) wsCourse.get("history")).size());

        Resp del = request("DELETE", "/api/courses/" + courseId, null, null);
        assertEquals(200, del.status());
        assertEquals(true, del.json().get("ok"));
        assertEquals(404, request("DELETE", "/api/courses/" + courseId, null, null).status());
        assertEquals(List.of(), get("/api/workspace").json().get("courses"));
        assertEquals(404, get("/api/unknown").status());
        assertEquals(404, request("PUT", "/api/unknown", map(), null).status());
        assertEquals(404, request("DELETE", "/api/workspace", null, null).status());
    }

    private Map<String, Object> localCardWith(String sourceId, String quote) {
        Map<String, Object> card = localCard(sourceId);
        card.put("quote", quote);
        return card;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> first(List<Map<String, Object>> list) {
        return list.get(0);
    }

    // ----------------------------------------------------------- 4.2 migrate

    @Test
    @Order(2)
    @SuppressWarnings("unchecked")
    void migrateOnceAndRejectsInvalid() throws Exception {
        assertEquals(400, post("/api/migrate", map("version", 1, "name", "x", "courses",
                List.of(map("id", "c")))).status());
        Resp ws = post("/api/migrate", v1Workspace());
        assertEquals(200, ws.status());
        List<Map<String, Object>> courses = (List<Map<String, Object>>) ws.json().get("courses");
        assertEquals(1, courses.size());
        assertEquals("local", first((List<Map<String, Object>>) courses.get(0).get("points")).get("origin"));
        assertEquals(409, post("/api/migrate", v1Workspace()).status());
        assertEquals(400, post("/api/migrate", "{".getBytes(StandardCharsets.UTF_8)).status());
    }

    @Test
    @Order(3)
    @SuppressWarnings("unchecked")
    void backupExportAndImports() throws Exception {
        Resp backup = get("/api/backup");
        assertEquals(200, backup.status());
        assertEquals("zhiyu-backup", backup.json().get("kind"));
        assertEquals(2, ((Number) backup.json().get("version")).intValue());
        Map<String, Object> data = (Map<String, Object>) backup.json().get("data");
        assertEquals(2, ((Number) data.get("version")).intValue());
        assertEquals(1, ((List<Object>) data.get("courses")).size());

        Resp restored = post("/api/backup/import", backup.json());
        assertEquals(200, restored.status());
        assertEquals(1, ((List<Object>) restored.json().get("courses")).size());

        Resp fromV1 = post("/api/backup/import",
                map("kind", "zhiyu-backup", "version", 1, "data", v1Workspace()));
        assertEquals(200, fromV1.status());
        assertEquals(1, ((List<Object>) first((List<Map<String, Object>>) fromV1.json().get("courses"))
                .get("points")).size());

        Map<String, Object> card = localCard("x");
        Resp pkg = post("/api/backup/import", map("kind", "zhiyu-course", "version", 1,
                "data", map("name", "共享课", "cover", 2, "points", List.of(card))));
        assertEquals(200, pkg.status());
        List<Map<String, Object>> courses = (List<Map<String, Object>>) pkg.json().get("courses");
        assertEquals(2, courses.size());
        assertEquals("共享课", courses.get(0).get("name"));
        assertEquals(1, ((List<Object>) courses.get(0).get("points")).size());

        assertEquals(400, post("/api/backup/import", map("kind", "zhiyu-backup", "version", 2,
                "data", map("version", 2))).status());
        assertEquals(400, post("/api/backup/import", map("kind", "zhiyu-course", "version", 1,
                "data", map("name", "x", "points", List.of()))).status());
        assertEquals(400, post("/api/backup/import", map("kind", "other", "version", 1, "data", map())).status());
    }

    // ---------------------------------------------------- 4.3 generation api

    @Test
    @Order(4)
    void generateRequiresConfiguredModel() throws Exception {
        String courseId = seedCourse("离线课");
        assertEquals("none", get("/api/courses/" + courseId + "/generation").json().get("status"));
        Resp blocked = post("/api/courses/" + courseId + "/generate", map());
        assertEquals(503, blocked.status());
        assertTrue(blocked.text().contains("接入模型"), blocked.text());
        assertEquals(503, post("/api/courses/" + courseId + "/generate", map()).status());
        assertEquals(404, post("/api/generation/missing/cancel", map()).status());
        assertEquals(404, get("/api/courses/missing/generation").status());
    }

    @SuppressWarnings("unchecked")
    private Generator.Provider fakeProvider(List<String> calls, CountDownLatch gate, CountDownLatch reached) {
        return (system, prompt) -> {
            calls.add(system);
            if (gate != null && calls.size() == 2) {
                reached.countDown();
                assertTrue(gate.await(5, TimeUnit.SECONDS));
            }
            String cut = splitPrompt(prompt);
            Map<String, Object> payload = (Map<String, Object>) Json.parse(cut);
            if (system.equals(Pipeline.SUMMARIZE_SYSTEM)) {
                return com.zhiyu.PyJson.dumps(map("concepts",
                        List.of(map("name", "机会成本", "summary", "一句话说明", "quote", QUOTE)),
                        "key_sentences", List.of(QUOTE), "exam_hints", List.of("重点")));
            }
            if (system.equals(Pipeline.OUTLINE_SYSTEM)) {
                List<Map<String, Object>> summaries = (List<Map<String, Object>>) payload.get("summaries");
                String chunkId = (String) summaries.get(0).get("chunk_id");
                return com.zhiyu.PyJson.dumps(map("chapters", List.of("第一章 基本概念"), "points", List.of(
                        map("key", "k1", "title", "机会成本", "chapter", "第一章 基本概念",
                                "summary", "被放弃的最佳替代方案的价值", "importance", 4, "priority", 3,
                                "reason", "老师划重点资料明确标注", "prerequisites", List.of(),
                                "chunks", List.of(chunkId),
                                "quotes", List.of(map("chunk_id", chunkId, "quote", QUOTE))))));
            }
            List<Map<String, Object>> chunks = (List<Map<String, Object>>) payload.get("chunks");
            String chunkId = (String) chunks.get(0).get("chunk_id");
            Map<String, Object> cite = map("chunk_id", chunkId, "quote", QUOTE);
            return com.zhiyu.PyJson.dumps(map(
                    "explanation", "机会成本是做出选择时放弃的最佳替代方案的价值。",
                    "examples", List.of("选读研放弃工作"), "misconceptions", List.of("把已花掉的钱当机会成本"),
                    "questions", List.of(
                            mapMerge(cite, "type", "single", "stem", "下列哪项属于机会成本？",
                                    "options", List.of("被放弃的最佳替代方案", "已发生的支出", "沉没成本"),
                                    "answer", "被放弃的最佳替代方案", "key_points", List.of(),
                                    "explanation", "依据定义。", "difficulty", 1),
                            mapMerge(cite, "type", "fill", "stem", "机会成本是____的最佳替代方案的价值。",
                                    "options", List.of(), "answer", "被放弃", "key_points", List.of(),
                                    "explanation", "原文挖空。", "difficulty", 1),
                            mapMerge(cite, "type", "short", "stem", "简述机会成本的含义。",
                                    "options", List.of(), "answer", QUOTE,
                                    "key_points", List.of("被放弃的是最佳替代方案", "价值最高"),
                                    "explanation", "按要点。", "difficulty", 2)),
                    "flashcards", List.of(mapMerge(cite, "front", "什么是机会成本？", "back", QUOTE))));
        };
    }

    static Map<String, Object> mapMerge(Map<String, Object> base, Object... kv) {
        Map<String, Object> out = new LinkedHashMap<>(base);
        for (int i = 0; i < kv.length; i += 2) {
            out.put((String) kv[i], kv[i + 1]);
        }
        return out;
    }

    static String splitPrompt(String prompt) {
        int cut = prompt.indexOf("\n\n上一次输出");
        return cut < 0 ? prompt : prompt.substring(0, cut);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> waitJob(String courseId, java.util.function.Predicate<Map<String, Object>> until,
                                        int timeoutSeconds) throws Exception {
        long deadline = System.currentTimeMillis() + timeoutSeconds * 1000L;
        Map<String, Object> state = null;
        while (System.currentTimeMillis() < deadline) {
            Resp resp = get("/api/courses/" + courseId + "/generation");
            assertEquals(200, resp.status());
            state = resp.json();
            if (until.test(state)) {
                return state;
            }
            Thread.sleep(20);
        }
        throw new AssertionError("generation did not finish: " + state);
    }

    @Test
    @Order(5)
    @SuppressWarnings("unchecked")
    void generateWithFakeModelProgressCacheAndCancel() throws Exception {
        List<String> calls = new ArrayList<>();
        generator.setProvider(fakeProvider(calls, null, null));
        generator.setEnabled(true);
        try {
            String courseId = seedCourse("AI课");
            Resp started = post("/api/courses/" + courseId + "/generate", map());
            assertEquals(200, started.status());
            String firstJob = (String) started.json().get("id");
            Map<String, Object> state = waitJob(courseId,
                    s -> List.of("done", "failed", "cancelled").contains(s.get("status")), 15);
            assertEquals("done", state.get("status"), state.toString());
            assertEquals(1, ((Number) state.get("chaptersTotal")).intValue());
            assertEquals(1, ((Number) state.get("chaptersDone")).intValue());
            assertEquals(((Number) state.get("doneSteps")).intValue(),
                    ((Number) state.get("totalSteps")).intValue());
            assertTrue(((Number) state.get("modelCalls")).intValue() >= 3);
            assertEquals(false, state.get("cached"));

            Map<String, Object> course = first((List<Map<String, Object>>) get("/api/workspace").json()
                    .get("courses"));
            List<Map<String, Object>> points = (List<Map<String, Object>>) course.get("points");
            List<String> origins = points.stream().map(p -> (String) p.get("origin")).toList();
            assertTrue(origins.contains("local"));
            assertTrue(origins.contains("ai"));
            Map<String, Object> ai = points.stream().filter(p -> p.get("origin").equals("ai")).findFirst()
                    .orElseThrow();
            assertEquals("机会成本", ai.get("title"));
            assertEquals("第一章 基本概念", ai.get("section"));
            assertEquals(4, ((Number) ai.get("importance")).intValue());
            assertEquals(3, ((Number) ai.get("priority")).intValue());
            assertEquals(3, ((List<Object>) ai.get("questions")).size());
            List<Map<String, Object>> questions = (List<Map<String, Object>>) ai.get("questions");
            assertEquals(List.of("fill", "short", "single"),
                    questions.stream().map(q -> (String) q.get("type")).sorted().toList());
            Map<String, Object> shortQ = questions.stream().filter(q -> q.get("type").equals("short"))
                    .findFirst().orElseThrow();
            assertEquals(2, ((List<Object>) shortQ.get("keyPoints")).size());
            assertEquals(1, ((List<Object>) ai.get("flashcards")).size());
            assertEquals("s1", ai.get("sourceId"));
            assertEquals(QUOTE, ai.get("quote"));

            // repeated click: cache reuse, zero calls, previous version kept
            int before = calls.size();
            post("/api/courses/" + courseId + "/generate", map());
            Map<String, Object> again = waitJob(courseId,
                    s -> s.get("status").equals("done") && !firstJob.equals(s.get("id")), 15);
            assertEquals(before, calls.size());
            assertEquals(true, again.get("cached"));
            assertEquals(0, ((Number) again.get("modelCalls")).intValue());
            assertEquals(true, again.get("hasPreviousVersion"));
            course = ((List<Map<String, Object>>) get("/api/workspace").json().get("courses")).stream()
                    .filter(c2 -> c2.get("id").equals(courseId)).findFirst().orElseThrow();
            assertEquals(2, ((List<Object>) course.get("points")).size());

            // rollback to previous AI version
            Resp rolled = post("/api/courses/" + courseId + "/generation/rollback", map());
            assertEquals(200, rolled.status());
            List<Map<String, Object>> afterRollback =
                    (List<Map<String, Object>>) rolled.json().get("points");
            assertTrue(afterRollback.stream().anyMatch(p -> p.get("origin").equals("ai")));
        } finally {
            generator.setProvider(null);
            generator.setEnabled(false);
        }
    }

    @Test
    @Order(6)
    @SuppressWarnings("unchecked")
    void cancelStopsAfterCurrentStep() throws Exception {
        List<String> calls = new ArrayList<>();
        CountDownLatch gate = new CountDownLatch(1);
        CountDownLatch reached = new CountDownLatch(1);
        Generator.Provider inner = fakeProvider(calls, null, null);
        // Block on every call so the worker stays inside step one until cancelled.
        generator.setProvider((system, prompt) -> {
            reached.countDown();
            assertTrue(gate.await(5, TimeUnit.SECONDS));
            return inner.complete(system, prompt);
        });
        generator.setEnabled(true);
        try {
            // Unique source text so nothing can hit the shared cache; provider must be called.
            String uniqueText = "供给定律指其他条件不变时商品价格与供给量同方向变动的规律。";
            String courseId = seedCourse("取消课", uniqueText, "供给定律");
            Resp started = post("/api/courses/" + courseId + "/generate", map());
            assertEquals(200, started.status());
            assertTrue(reached.await(5, TimeUnit.SECONDS), "provider was never called");
            Resp cancelled = post("/api/generation/" + started.json().get("id") + "/cancel", map());
            assertEquals(200, cancelled.status());
            assertEquals("cancelled", cancelled.json().get("status"));
            gate.countDown();
            Thread.sleep(400);
            Map<String, Object> finalState = get("/api/courses/" + courseId + "/generation").json();
            assertEquals("cancelled", finalState.get("status"));
            assertTrue(((Number) finalState.get("doneSteps")).intValue()
                    < ((Number) finalState.get("totalSteps")).intValue());
            Map<String, Object> course = ((List<Map<String, Object>>) get("/api/workspace").json()
                    .get("courses")).stream().filter(c2 -> c2.get("id").equals(courseId)).findFirst()
                    .orElseThrow();
            assertEquals(List.of("local"),
                    ((List<Map<String, Object>>) course.get("points")).stream()
                            .map(p -> (String) p.get("origin")).toList());
        } finally {
            generator.setProvider(null);
            generator.setEnabled(false);
        }
    }

    // ------------------------- workspace-summary-split 后端（任务 1.1–2.4）

    private static final int HEAVY_PAGES = 20;
    private static final String HEAVY_SENTENCE = "机会成本是被放弃的最佳替代方案的价值，务必牢记。";

    /** 带一份 20 页资料与一个考点的课程，用于摘要形态与原文路由。 */
    @SuppressWarnings("unchecked")
    private String seedHeavyCourse(String name) throws Exception {
        StringBuilder text = new StringBuilder();
        for (int i = 0; i < 20; i++) {
            text.append("第 ").append(i + 1).append(" 句：").append(HEAVY_SENTENCE);
        }
        List<Map<String, Object>> pages = new ArrayList<>();
        for (int i = 0; i < HEAVY_PAGES; i++) {
            pages.add(map("label", "第 " + (i + 1) + " 页", "text", text.toString()));
        }
        Resp course = post("/api/courses", map("name", name, "cover", 1, "exam", "2026-12-30", "goal", 80,
                "minutes", 30));
        assertEquals(200, course.status());
        String id = (String) course.json().get("id");
        Map<String, Object> card = localCard("big");
        card.put("quote", HEAVY_SENTENCE);
        card.put("body", HEAVY_SENTENCE);
        card.put("answer", HEAVY_SENTENCE);
        Resp added = post("/api/courses/" + id + "/sources",
                map("source", map("id", "big", "name", "厚资料.md", "type", "notes", "pages", pages),
                        "cards", List.of(card)));
        assertEquals(200, added.status());
        return id;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> courseOf(Map<String, Object> workspace, String id) {
        return ((List<Map<String, Object>>) workspace.get("courses")).stream()
                .filter(c -> id.equals(c.get("id"))).findFirst().orElseThrow();
    }

    private java.net.http.HttpResponse<byte[]> raw(String method, String path, String ifNoneMatch)
            throws Exception {
        java.net.http.HttpRequest.Builder builder = java.net.http.HttpRequest
                .newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(java.time.Duration.ofSeconds(15));
        if ("GET".equals(method)) {
            builder.GET();
        } else {
            builder.method(method, java.net.http.HttpRequest.BodyPublishers.noBody());
        }
        if (ifNoneMatch != null) {
            builder.header("If-None-Match", ifNoneMatch);
        }
        return client().send(builder.build(), java.net.http.HttpResponse.BodyHandlers.ofByteArray());
    }

    private static int bytesOf(Resp resp) {
        return resp.text().getBytes(StandardCharsets.UTF_8).length;
    }

    @Test
    @Order(7)
    @SuppressWarnings("unchecked")
    void sourceTextRouteServesAndSlicesPages() throws Exception {
        String id = seedHeavyCourse("原文课");
        String base = "/api/courses/" + id + "/sources/big/text";

        Resp all = get(base);
        assertEquals(200, all.status());
        List<Map<String, Object>> pages = (List<Map<String, Object>>) all.json().get("pages");
        assertEquals(HEAVY_PAGES, pages.size());
        assertEquals(HEAVY_PAGES, ((Number) all.json().get("total")).intValue());
        assertEquals("第 1 页", pages.get(0).get("label"));
        assertTrue(((String) pages.get(0).get("text")).contains(HEAVY_SENTENCE));

        Resp paged = get(base + "?from=2&count=3");
        assertEquals(200, paged.status());
        List<Map<String, Object>> slice = (List<Map<String, Object>>) paged.json().get("pages");
        assertEquals(List.of("第 3 页", "第 4 页", "第 5 页"),
                slice.stream().map(p -> (String) p.get("label")).toList());
        assertEquals(HEAVY_PAGES, ((Number) paged.json().get("total")).intValue());

        assertEquals(HEAVY_PAGES - 19,
                ((List<Object>) get(base + "?from=19").json().get("pages")).size());
        assertEquals(List.of(), get(base + "?from=999").json().get("pages"));
        assertEquals(List.of(), get(base + "?count=0").json().get("pages"));
        assertEquals("big", get(base + "?from=1").json().get("id"));

        for (String bad : new String[]{"from=abc", "from=-1", "count=2.5", "from=", "count=-3", "from=1234567890"}) {
            Resp rejected = get(base + "?" + bad);
            assertEquals(400, rejected.status(), bad);
            assertTrue(String.valueOf(rejected.json().get("error")).contains("分页"), bad);
            assertFalse(rejected.text().contains("pages"), bad);
        }

        Resp noCourse = get("/api/courses/missing/sources/big/text");
        assertEquals(404, noCourse.status());
        assertTrue(noCourse.text().contains("课程不存在。"));
        Resp noSource = get(base.replace("/big/", "/nope/"));
        assertEquals(404, noSource.status());
        assertTrue(noSource.text().contains("资料不存在。"));
    }

    @Test
    @Order(8)
    void sourceTextRouteIsRevalidatable() throws Exception {
        String id = seedHeavyCourse("缓存课");
        String path = "/api/courses/" + id + "/sources/big/text?from=1&count=2";

        java.net.http.HttpResponse<byte[]> first = raw("GET", path, null);
        assertEquals(200, first.statusCode());
        String etag = first.headers().firstValue("ETag").orElse("");
        // 强 ETag：SHA-256 前 8 字节十六进制，带引号、无 W/ 前缀，与静态文件同一算法
        assertTrue(etag.matches("\"[0-9a-f]{16}\""), "ETag 形状：" + etag);

        java.net.http.HttpResponse<byte[]> again = raw("GET", path, null);
        assertEquals(200, again.statusCode());
        assertEquals(etag, again.headers().firstValue("ETag").orElse(""));
        assertArrayEquals(first.body(), again.body());

        java.net.http.HttpResponse<byte[]> hit = raw("GET", path, etag);
        assertEquals(304, hit.statusCode());
        assertEquals(0, hit.body().length, "304 必须空正文");
        assertEquals(etag, hit.headers().firstValue("ETag").orElse(""));

        java.net.http.HttpResponse<byte[]> stale = raw("GET", path, "\"0000000000000000\"");
        assertEquals(200, stale.statusCode());
        assertArrayEquals(first.body(), stale.body());

        // 不同切片是不同正文，也就不同 ETag
        java.net.http.HttpResponse<byte[]> other = raw("GET",
                "/api/courses/" + id + "/sources/big/text?from=3&count=2", null);
        assertEquals(200, other.statusCode());
        assertNotEquals(etag, other.headers().firstValue("ETag").orElse(""));

        // 缓存头：仅文本路由放宽为 no-cache，其余 /api/* 与 404/错误路径仍是 no-store
        assertEquals("no-cache", first.headers().firstValue("Cache-Control").orElse(""));
        assertEquals("no-store", raw("GET", "/api/workspace", null)
                .headers().firstValue("Cache-Control").orElse(""));
        assertEquals("no-store", raw("GET", "/api/workspace?summary=1", null)
                .headers().firstValue("Cache-Control").orElse(""));
        assertEquals("no-store", raw("GET", "/api/status", null)
                .headers().firstValue("Cache-Control").orElse(""));
        assertEquals("no-store", raw("GET", "/api/courses/" + id + "/sources", null)
                .headers().firstValue("Cache-Control").orElse(""));
        assertEquals("no-cache", raw("GET", "/api/courses/missing/sources/big/text", null)
                .headers().firstValue("Cache-Control").orElse(""), "按 URI 形状判定，路由内不存在也不放宽为可缓存");
    }

    @Test
    @Order(9)
    @SuppressWarnings("unchecked")
    void workspaceSummaryTrimsPageTextPointBodiesAndStudyContent() throws Exception {
        String id = seedHeavyCourse("摘要课");
        // 给考点记一次练习：track 是首屏常驻字段，摘要裁剪题目闪卡时不许顺带裁掉进度
        String probePoint = (String) first((List<Map<String, Object>>)
                courseOf(get("/api/workspace").json(), id).get("points")).get("id");
        assertEquals(200, post("/api/courses/" + id + "/review",
                map("pointId", probePoint, "ok", true, "mode", "blank")).status());

        Resp full = get("/api/workspace");
        assertEquals(200, full.status());
        Map<String, Object> fullCourse = courseOf(full.json(), id);
        Map<String, Object> fullSource = first((List<Map<String, Object>>) fullCourse.get("sources"));
        Map<String, Object> fullPage = first((List<Map<String, Object>>) (Object) fullSource.get("pages"));
        // 默认形态逐字段等于拆分前：只有 id/name/type/pages，页面仍是 label+text
        assertEquals(List.of("id", "name", "type", "pages"), new ArrayList<>(fullSource.keySet()));
        assertEquals(List.of("label", "text"), new ArrayList<>(fullPage.keySet()));
        assertTrue(((String) fullPage.get("text")).length() > 100);
        Map<String, Object> fullPoint = first((List<Map<String, Object>>) fullCourse.get("points"));
        assertTrue(fullPoint.containsKey("body") && fullPoint.containsKey("explanation"));

        Resp brief = get("/api/workspace?summary=1");
        assertEquals(200, brief.status());
        Map<String, Object> briefCourse = courseOf(brief.json(), id);
        Map<String, Object> briefSource = first((List<Map<String, Object>>) briefCourse.get("sources"));
        assertEquals(List.of("id", "name", "type", "pages", "pageCount"),
                new ArrayList<>(briefSource.keySet()));
        assertEquals(HEAVY_PAGES, ((Number) briefSource.get("pageCount")).intValue());
        List<Map<String, Object>> briefPages = (List<Map<String, Object>>) briefSource.get("pages");
        assertEquals(HEAVY_PAGES, briefPages.size());
        assertEquals(List.of("label"), new ArrayList<>(briefPages.get(0).keySet()));
        assertEquals(fullPage.get("label"), briefPages.get(0).get("label"));
        for (Map<String, Object> p : briefPages) {
            assertFalse(p.containsKey("text"));
        }
        Map<String, Object> briefPoint = first((List<Map<String, Object>>) briefCourse.get("points"));
        assertFalse(briefPoint.containsKey("body"));
        assertFalse(briefPoint.containsKey("explanation"));
        // lazy-study-content 二期：题目与闪卡整包从摘要里裁掉，练习装载改走 /points/{pid}/study
        assertFalse(((List<Object>) fullPoint.get("questions")).isEmpty());
        assertFalse(((List<Object>) fullPoint.get("flashcards")).isEmpty());
        assertFalse(briefPoint.containsKey("questions"), "摘要不应再整包下发题目");
        assertFalse(briefPoint.containsKey("flashcards"), "摘要不应再整包下发闪卡");
        // quote 与 track 常驻保留，且与全量形态逐字一致
        assertEquals(fullPoint.get("quote"), briefPoint.get("quote"));
        assertTrue(briefPoint.containsKey("track"), "做过练习的考点摘要必须仍有 track");
        // 除裁剪项外，其余字段（含题面推导 question/answer/blank/key/choices）与全量形态逐字一致
        assertEquals(without(fullPoint, "body", "explanation", "questions", "flashcards"),
                without(briefPoint));
        assertEquals(without(fullCourse, "sources", "points"), without(briefCourse, "sources", "points"));
        assertEquals(without(fullSource, "pages"), without(briefSource, "pages", "pageCount"));
        // 顶层字段与碎片/线索保持一致
        assertEquals(without(full.json(), "courses"), without(brief.json(), "courses"));

        // 其余查询参数一律忽略，仍回全量形态
        Resp ignored = get("/api/workspace?foo=bar&summary=0");
        assertEquals(full.text().length(), ignored.text().length());
        assertEquals(full.json(), ignored.json());

        int fullBytes = bytesOf(full);
        int briefBytes = bytesOf(brief);
        assertTrue(briefBytes * 4 < fullBytes, "摘要应显著小于全量：" + fullBytes + " -> " + briefBytes);

        // 备份不受摘要影响：导出仍是全量，页面正文与考点 body 一个都不少
        Resp backup = get("/api/backup");
        assertEquals(200, backup.status());
        Map<String, Object> backupCourse = courseOf((Map<String, Object>) backup.json().get("data"), id);
        Map<String, Object> backupSource = first((List<Map<String, Object>>) backupCourse.get("sources"));
        assertEquals(HEAVY_PAGES, ((List<Object>) backupSource.get("pages")).size());
        assertEquals(List.of("id", "name", "type", "pages"), new ArrayList<>(backupSource.keySet()));
        assertTrue(((String) first((List<Map<String, Object>>) (Object) backupSource.get("pages"))
                .get("text")).contains(HEAVY_SENTENCE), "备份必须仍含资料原文");
        Map<String, Object> backupPoint = first((List<Map<String, Object>>) backupCourse.get("points"));
        assertTrue(backupPoint.containsKey("body"), "备份必须仍含考点正文");
        // 诚实红线：摘要怎么裁都与备份无关——全量形态永远是备份源，题目闪卡一题不少
        assertEquals(fullPoint.get("questions"), backupPoint.get("questions"), "备份必须仍含全量题目");
        assertEquals(fullPoint.get("flashcards"), backupPoint.get("flashcards"), "备份必须仍含全量闪卡");
    }

    @Test
    @Order(10)
    @SuppressWarnings("unchecked")
    void pointStudyRouteMatchesFullShapeAndAnswersNotFound() throws Exception {
        String id = seedHeavyCourse("学习课");
        String other = seedHeavyCourse("对照课");
        Map<String, Object> full = get("/api/workspace").json();
        Map<String, Object> fullPoint = first((List<Map<String, Object>>) courseOf(full, id).get("points"));
        Map<String, Object> otherPoint = first((List<Map<String, Object>>) courseOf(full, other).get("points"));
        String pid = (String) fullPoint.get("id");
        String path = "/api/courses/" + id + "/points/" + pid + "/study";

        Resp study = get(path);
        assertEquals(200, study.status());
        assertEquals(List.of("questions", "flashcards"), new ArrayList<>(study.json().keySet()));
        // 与全量形态逐字段等：按需取与整包取必须是同一个形状
        assertEquals(fullPoint.get("questions"), study.json().get("questions"));
        assertEquals(fullPoint.get("flashcards"), study.json().get("flashcards"));

        // 与全量形态的 JSON 字节也对得上（ETag 就是对最终字节算的，差一字节即在这里示红）
        assertEquals(Json.dumps(fullPoint.get("questions")), Json.dumps(study.json().get("questions")));
        assertEquals(Json.dumps(fullPoint.get("flashcards")), Json.dumps(study.json().get("flashcards")));

        // 三种 404：缺课、缺点、点不属该课，全部中文文案
        Resp noCourse = get("/api/courses/missing/points/" + pid + "/study");
        assertEquals(404, noCourse.status());
        assertTrue(noCourse.text().contains("课程不存在。"));
        Resp noPoint = get("/api/courses/" + id + "/points/nope/study");
        assertEquals(404, noPoint.status());
        assertTrue(noPoint.text().contains("考点不存在。"));
        Resp foreign = get("/api/courses/" + id + "/points/" + otherPoint.get("id") + "/study");
        assertEquals(404, foreign.status());
        assertTrue(foreign.text().contains("考点不存在。"));
    }

    @Test
    @Order(11)
    @SuppressWarnings("unchecked")
    void pointStudyRouteIsRevalidatableAndNoCache() throws Exception {
        String id = seedHeavyCourse("缓存学习课");
        Map<String, Object> full = get("/api/workspace").json();
        Map<String, Object> point = first((List<Map<String, Object>>) courseOf(full, id).get("points"));
        String pid = (String) point.get("id");
        String path = "/api/courses/" + id + "/points/" + pid + "/study";

        java.net.http.HttpResponse<byte[]> firstHit = raw("GET", path, null);
        assertEquals(200, firstHit.statusCode());
        String etag = firstHit.headers().firstValue("ETag").orElse("");
        // 强 ETag：与原文路由、静态文件同一算法（SHA-256 前 8 字节十六进制，带引号无 W/）
        assertTrue(etag.matches("\"[0-9a-f]{16}\""), "ETag 形状：" + etag);
        // 仅 study 与 text 两条形状放宽为 no-cache，其余 /api/* 仍 no-store
        assertEquals("no-cache", firstHit.headers().firstValue("Cache-Control").orElse(""));

        java.net.http.HttpResponse<byte[]> hit = raw("GET", path, etag);
        assertEquals(304, hit.statusCode());
        assertEquals(0, hit.body().length, "304 必须空正文");
        assertEquals(etag, hit.headers().firstValue("ETag").orElse(""));
        assertEquals("no-cache", hit.headers().firstValue("Cache-Control").orElse(""));

        java.net.http.HttpResponse<byte[]> stale = raw("GET", path, "\"0000000000000000\"");
        assertEquals(200, stale.statusCode());
        assertArrayEquals(firstHit.body(), stale.body());

        // 校对题目 → 内容变 → ETag 变，旧条件请求不再命中；新内容再问又可 304
        assertEquals(200, patch("/api/points/" + pid,
                map("blank", "校对后的新题干____", "key", "新答案", "choices", List.of())).status());
        java.net.http.HttpResponse<byte[]> after = raw("GET", path, etag);
        assertEquals(200, after.statusCode(), "校对后旧 ETag 必须失效");
        String newEtag = after.headers().firstValue("ETag").orElse("");
        assertNotEquals(etag, newEtag);
        assertTrue(new String(after.body(), StandardCharsets.UTF_8).contains("校对后的新题干"));
        assertEquals(304, raw("GET", path, newEtag).statusCode(), "新内容再问必须可命中");

        // 与原文路由一致的既有语义：404 路径也按 URI 形状落进 no-cache 列
        assertEquals("no-cache", raw("GET", "/api/courses/missing/points/p1/study", null)
                .headers().firstValue("Cache-Control").orElse(""));
        assertEquals("no-store", raw("GET", "/api/courses/" + id + "/generation", null)
                .headers().firstValue("Cache-Control").orElse(""));
        assertEquals("no-store", raw("GET", "/api/courses/" + id + "/points/" + pid + "/studyx", null)
                .headers().firstValue("Cache-Control").orElse(""));
    }

    /** 去掉若干键后的浅拷贝，用于"摘要 = 全量裁剪"的逐字段对账。 */
    private static Map<String, Object> without(Map<String, Object> source, String... drop) {
        Map<String, Object> out = new LinkedHashMap<>(source);
        for (String key : drop) {
            out.remove(key);
        }
        return out;
    }
}
