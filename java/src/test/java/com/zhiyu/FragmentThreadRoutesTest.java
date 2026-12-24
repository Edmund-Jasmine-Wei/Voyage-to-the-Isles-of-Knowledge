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

/** HTTP contract for source-anchored fragments and cross-course threads. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class FragmentThreadRoutesTest {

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
    @SuppressWarnings("unchecked")
    void fragmentsAndThreadsEnforceSourcesAndRoundTripAcrossHttp() throws Exception {
        Map<String, Object> initial = get("/api/workspace").json();
        assertFalse(initial.containsKey("fragments"));
        assertFalse(initial.containsKey("threads"));

        String cidA = courseWithSource("经济学", "s1", TEXT_A);
        String cidB = courseWithSource("微观经济学", "s1", TEXT_B);

        Resp fA = post("/api/fragments", map("courseId", cidA, "sourceId", "s1", "page", 0,
                "quote", QUOTE_A, "start", 0, "end", QUOTE_A.length()));
        assertEquals(200, fA.status(), fA.text());
        String fidA = (String) fA.json().get("id");
        assertEquals(0, ((Number) fA.json().get("start")).intValue());
        assertEquals(List.of(), fA.json().get("tags"));
        assertEquals("", fA.json().get("note"));

        Resp fB = post("/api/fragments", map("courseId", cidB, "sourceId", "s1", "page", 0,
                "quote", QUOTE_B));
        assertEquals(200, fB.status(), fB.text());
        String fidB = (String) fB.json().get("id");

        assertEquals(400, post("/api/fragments", map("courseId", cidA, "sourceId", "s1", "page", 0,
                "quote", QUOTE_A)).status());
        assertEquals(400, post("/api/fragments", map("courseId", cidA, "sourceId", "s1", "page", 0,
                "quote", "这句话不在资料里")).status());
        assertEquals(400, post("/api/fragments", map("courseId", cidA, "sourceId", "s1", "page", 0,
                "quote", QUOTE_A, "start", 0, "end", 2)).status());
        assertEquals(400, post("/api/fragments", map("courseId", cidA, "sourceId", "s1", "page", 2,
                "quote", QUOTE_A)).status());
        assertEquals(400, post("/api/fragments", map("courseId", "missing", "sourceId", "s1",
                "page", 0, "quote", QUOTE_A)).status());

        Resp edited = patch("/api/fragments/" + fidA, map("note", "先理解被放弃的机会", "tags",
                List.of("成本", "重点", "成本")));
        assertEquals(200, edited.status());
        assertEquals("先理解被放弃的机会", edited.json().get("note"));
        assertEquals(List.of("成本", "重点"), edited.json().get("tags"));
        assertEquals(400, patch("/api/fragments/missing", map("note", "x")).status());

        Resp created = post("/api/threads", map("title", "成本与效用", "note", "从选择到满足",
                "fragmentIds", List.of(fidA, fidB)));
        assertEquals(200, created.status(), created.text());
        String tid = (String) created.json().get("id");
        assertEquals(List.of(fidA, fidB), created.json().get("fragmentIds"));
        assertEquals(400, post("/api/threads", map("title", "缺碎片", "fragmentIds",
                List.of("missing"))).status());
        assertEquals(400, post("/api/threads", map("title", " ", "fragmentIds", List.of(fidA))).status());

        Resp reversed = patch("/api/threads/" + tid, map("note", "先有选择，再有感受",
                "fragmentIds", List.of(fidB, fidA)));
        assertEquals(200, reversed.status());
        assertEquals("成本与效用", reversed.json().get("title"));
        assertEquals(List.of(fidB, fidA), reversed.json().get("fragmentIds"));

        Map<String, Object> workspace = get("/api/workspace").json();
        assertEquals(2, list(workspace, "fragments").size());
        Map<String, Object> thread = list(workspace, "threads").get(0);
        assertEquals(List.of(fidB, fidA), thread.get("fragmentIds"));

        Resp backup = get("/api/backup");
        assertEquals(200, backup.status());
        Map<String, Object> data = (Map<String, Object>) backup.json().get("data");
        assertEquals(2, list(data, "fragments").size());
        assertEquals(1, list(data, "threads").size());
        Resp restored = post("/api/backup/import", backup.json());
        assertEquals(200, restored.status(), restored.text());
        assertEquals(2, list(restored.json(), "fragments").size());
        assertEquals(List.of(fidB, fidA), list(restored.json(), "threads").get(0).get("fragmentIds"));

        Resp deletedCourse = request("DELETE", "/api/courses/" + cidB, null);
        assertEquals(200, deletedCourse.status());
        Map<String, Object> afterCascade = get("/api/workspace").json();
        assertEquals(1, list(afterCascade, "fragments").size());
        assertEquals(List.of(fidA), list(afterCascade, "threads").get(0).get("fragmentIds"));

        Resp deletedFragment = request("DELETE", "/api/fragments/" + fidA, null);
        assertEquals(200, deletedFragment.status());
        Map<String, Object> afterFragmentDelete = get("/api/workspace").json();
        assertFalse(afterFragmentDelete.containsKey("fragments"));
        assertEquals(1, list(afterFragmentDelete, "threads").size());
        assertEquals(List.of(), list(afterFragmentDelete, "threads").get(0).get("fragmentIds"));
        assertEquals(404, request("DELETE", "/api/fragments/" + fidA, null).status());

        Resp deletedThread = request("DELETE", "/api/threads/" + tid, null);
        assertEquals(200, deletedThread.status());
        Map<String, Object> empty = get("/api/workspace").json();
        assertFalse(empty.containsKey("fragments"));
        assertFalse(empty.containsKey("threads"));
        assertEquals(404, request("DELETE", "/api/threads/" + tid, null).status());
    }

    @Test
    @SuppressWarnings("unchecked")
    void claimRolesReasonsRoundTripWithHumanControlledFields() throws Exception {
        String cid = courseWithSource("论证课", "s1", TEXT_A);
        String fid1 = (String) post("/api/fragments", map("courseId", cid, "sourceId", "s1",
                "page", 0, "quote", QUOTE_A)).json().get("id");
        String fid2 = (String) post("/api/fragments", map("courseId", cid, "sourceId", "s1",
                "page", 0, "quote", "沉没成本是已经产生且无法收回的成本。")).json().get("id");

        Resp created = post("/api/threads", map("title", "成本家族", "claim", "机会成本影响决策",
                "open", List.of("历史成本何时也算机会成本？"),
                "fragmentIds", List.of(map("id", fid1, "role", "定义", "why", "它给了可引用的定义"),
                        map("id", fid2, "role", "圣旨", "why", "非法角色应按未定处理"))));
        assertEquals(200, created.status(), created.text());
        String tid = (String) created.json().get("id");
        assertEquals("机会成本影响决策", created.json().get("claim"));
        assertEquals(List.of("历史成本何时也算机会成本？"), created.json().get("open"));
        List<Map<String, Object>> members = (List<Map<String, Object>>) created.json().get("members");
        assertEquals(List.of(fid1, fid2), created.json().get("fragmentIds"));
        assertEquals("定义", members.get(0).get("role"));
        assertEquals("它给了可引用的定义", members.get(0).get("why"));
        assertEquals("", members.get(1).get("role"), "非法角色降级为未定，不报 500");

        Resp reordered = patch("/api/threads/" + tid, map("fragmentIds", List.of(fid2, fid1)));
        assertEquals(200, reordered.status());
        List<Map<String, Object>> after = (List<Map<String, Object>>) reordered.json().get("members");
        assertEquals(List.of(fid2, fid1), reordered.json().get("fragmentIds"));
        assertEquals("定义", after.get(1).get("role"), "纯 id 重排必须沿用原有角色");
        assertEquals("它给了可引用的定义", after.get(1).get("why"));

        Resp patched = patch("/api/threads/" + tid, map("claim", "改过的主张", "open", List.of(),
                "fragmentIds", List.of(map("id", fid2, "role", "反例", "why", "沉没成本常被误当机会成本"),
                        map("id", fid1, "role", "定义", "why", ""))));
        assertEquals(200, patched.status());
        assertEquals("改过的主张", patched.json().get("claim"));
        assertEquals(List.of(), patched.json().get("open"));
        assertEquals("反例", ((List<Map<String, Object>>) patched.json().get("members")).get(0).get("role"));

        Map<String, Object> workspace = get("/api/workspace").json();
        Map<String, Object> thread = ((List<Map<String, Object>>) workspace.get("threads")).stream()
                .filter(t -> tid.equals(t.get("id"))).findFirst().orElseThrow();
        assertEquals("改过的主张", thread.get("claim"));
        assertEquals(2, ((List<?>) thread.get("members")).size());

        Resp backup = get("/api/backup");
        Resp restored = post("/api/backup/import", backup.json());
        assertEquals(200, restored.status(), restored.text());
        Map<String, Object> revived = ((List<Map<String, Object>>) restored.json().get("threads")).stream()
                .filter(t -> tid.equals(t.get("id"))).findFirst().orElseThrow();
        assertEquals("改过的主张", revived.get("claim"));
        Map<String, Object> firstMember = (Map<String, Object>) ((List<?>) revived.get("members")).get(0);
        assertEquals(fid2, firstMember.get("id"));
        assertEquals("沉没成本常被误当机会成本", firstMember.get("why"));
    }

    @Test
    void selftestDrivesScheduleAndRoundTrips() throws Exception {
        String cid = courseWithSource("自测课", "s1", TEXT_A);
        String fid = (String) post("/api/fragments", map("courseId", cid, "sourceId", "s1",
                "page", 0, "quote", QUOTE_A)).json().get("id");
        Map<String, Object> fresh = get("/api/workspace").json();
        Map<String, Object> mine = ((List<Map<String, Object>>) fresh.get("fragments")).stream()
                .filter(x -> fid.equals(x.get("id"))).findFirst().orElseThrow();
        assertEquals(0, ((Number) mine.get("selfOk")).intValue());
        assertEquals(0, ((Number) mine.get("selfNext")).longValue());
        assertEquals(400, post("/api/fragments/" + fid + "/selftest", map("ok", "yes")).status());
        assertEquals(404, post("/api/fragments/missing/selftest", map("ok", true)).status());
        Resp knew = post("/api/fragments/" + fid + "/selftest", map("ok", true));
        assertEquals(200, knew.status());
        assertEquals(1, ((Number) knew.json().get("selfOk")).intValue());
        long next = ((Number) knew.json().get("selfNext")).longValue();
        long in3d = System.currentTimeMillis() + 3 * 86_400_000L;
        assertTrue(Math.abs(next - in3d) < 120_000, "记住了应约 3 天后");
        Resp stuck = post("/api/fragments/" + fid + "/selftest", map("ok", false));
        assertEquals(2, ((Number) stuck.json().get("selfOk")).intValue());
        Resp restored = post("/api/backup/import", get("/api/backup").json());
        assertEquals(200, restored.status(), restored.text());
        Map<String, Object> revived = ((List<Map<String, Object>>) restored.json().get("fragments")).stream()
                .filter(x -> fid.equals(x.get("id"))).findFirst().orElseThrow();
        assertEquals(2, ((Number) revived.get("selfOk")).intValue());
        assertEquals(((Number) stuck.json().get("selfNext")).longValue(),
                ((Number) revived.get("selfNext")).longValue());
    }
}
