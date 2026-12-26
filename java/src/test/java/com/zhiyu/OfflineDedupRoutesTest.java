package com.zhiyu;

import com.zhiyu.store.Json;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 离线补传后端面（openspec offline-mode 组 1.4）：X-Op-Id 去重回放、threads base.updated
 * 乐观护栏 409、review 的 day 排期口径、/healthz 的 offlineApi 能力位。
 *
 * <p>回归证明（"不带头行为与既有一致"）由全套既有测试零改动全绿承担；本文件另钉几条
 * 不带 X-Op-Id / 带非法头时的增量语义，防止去重层悄悄改道。
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class OfflineDedupRoutesTest {

    static final String SOURCE_TEXT = "机会成本是被放弃的最佳替代方案的价值。沉没成本是已经产生且无法收回的成本。";
    static final String QUOTE = "机会成本是被放弃的最佳替代方案的价值。";

    static Path publicDir;
    static Path dataDir;

    @LocalServerPort
    int port;

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry registry) throws Exception {
        publicDir = Files.createTempDirectory("zhiyu-dedup-public");
        Files.writeString(publicDir.resolve("index.html"), "OK");
        dataDir = Files.createTempDirectory("zhiyu-dedup-data");
        registry.add("zhiyu.public", publicDir::toString);
        registry.add("zhiyu.data-dir", dataDir::toString);
    }

    record Resp(int status, Map<String, Object> json, String text, Map<String, List<String>> headers) {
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
    private Resp request(String method, String path, Object body, String... headers) throws Exception {
        java.net.http.HttpRequest.Builder builder = java.net.http.HttpRequest
                .newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(java.time.Duration.ofSeconds(15));
        if (body != null) {
            builder.method(method, java.net.http.HttpRequest.BodyPublishers.ofByteArray(
                    PyJson.dumps(body).getBytes(StandardCharsets.UTF_8)));
            builder.header("Content-Type", "application/json");
        } else if (method.equals("GET")) {
            builder.GET();
        } else {
            builder.method(method, java.net.http.HttpRequest.BodyPublishers.noBody());
        }
        for (int i = 0; i + 1 < headers.length; i += 2) {
            builder.header(headers[i], headers[i + 1]);
        }
        var response = client().send(builder.build(), java.net.http.HttpResponse.BodyHandlers.ofByteArray());
        String text = new String(response.body(), StandardCharsets.UTF_8);
        Map<String, Object> json = !text.isEmpty() && text.trim().startsWith("{")
                ? (Map<String, Object>) Json.parse(text) : null;
        return new Resp(response.statusCode(), json, text, response.headers().map());
    }

    private Resp get(String path) throws Exception {
        return request("GET", path, null);
    }

    private Resp post(String path, Object body, String... headers) throws Exception {
        return request("POST", path, body, headers);
    }

    private Resp patch(String path, Object body, String... headers) throws Exception {
        return request("PATCH", path, body, headers);
    }

    private Resp put(String path, Object body, String... headers) throws Exception {
        return request("PUT", path, body, headers);
    }

    private Resp delete(String path, String... headers) throws Exception {
        return request("DELETE", path, null, headers);
    }

    static Map<String, Object> map(Object... kv) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            out.put((String) kv[i], kv[i + 1]);
        }
        return out;
    }

    /** 建一课一料一点，返回 {courseId, pointId}。 */
    @SuppressWarnings("unchecked")
    private String[] seedCourse(String name) throws Exception {
        Resp course = post("/api/courses", map("name", name, "cover", 1, "exam", "2026-12-30",
                "goal", 80, "minutes", 30));
        assertEquals(200, course.status());
        String courseId = (String) course.json().get("id");
        Map<String, Object> source = map("id", "s1", "name", "笔记.md", "type", "notes",
                "pages", List.of(map("label", "第 1 行", "text", SOURCE_TEXT)));
        Map<String, Object> card = map("title", "机会成本", "section", "第一章", "reason", "重点标注",
                "body", QUOTE, "question", "什么是机会成本？", "answer", QUOTE,
                "blank", "机会成本是____的最佳替代方案的价值。", "key", "被放弃", "choices", List.of(),
                "quote", QUOTE, "sourceId", "s1", "page", 0, "priority", 3);
        Resp added = post("/api/courses/" + courseId + "/sources", map("source", source, "cards", List.of(card)));
        assertEquals(200, added.status());
        List<String> pointIds = (List<String>) added.json().get("pointIds");
        return new String[]{courseId, pointIds.get(0)};
    }

    private static Map<String, Object> track(Resp resp) {
        @SuppressWarnings("unchecked")
        Map<String, Object> track = (Map<String, Object>) resp.json().get("track");
        assertNotNull(track);
        return track;
    }

    // ------------------------------------------------------------ healthz 能力位

    /**
     * 对抗验收 BE-1（must-fix）口径：/healthz 的 JSON body 必须逐字节保持 {"ok": true}——生产哨兵
     * canary.yml 对它做精确串比对，多一个字段就会在"后端先上"的部署窗口里误开告警 issue，且告警去重
     * 会掩盖后续真宕机。D7 的 offlineApi 能力位因此走响应头 X-Offline-Api: 1（前端 outboxProbe 读头）。
     */
    @Test
    void healthzBodyStaysCanaryByteExactAndCarriesOfflineApiHeader() throws Exception {
        Resp resp = get("/healthz");
        assertEquals(200, resp.status());
        assertEquals(true, resp.json().get("ok"));
        assertEquals("{\"ok\": true}", resp.text(),
                "哨兵 canary.yml 断言 [ \"$H\" = '{\"ok\": true}' ]——body 一字都不能多");
        List<String> caps = resp.headers().get("X-Offline-Api");
        assertNotNull(caps, "能力位必须以响应头下发（前端重放保险丝）");
        assertEquals("1", caps.get(0), "D7 保险丝：前端凭此位决定是否重放");
    }

    // ------------------------------------------------------------ review 去重

    @Test
    @SuppressWarnings("unchecked")
    void sameOpIdReviewCountsOnceAndReplaysIdenticalBody() throws Exception {
        String[] ids = seedCourse("去重经济学");
        Map<String, Object> body = map("pointId", ids[1], "ok", true, "answer", "", "mode", "mix");
        Resp first = post("/api/courses/" + ids[0] + "/review", body, "X-Op-Id", "op-review-1");
        assertEquals(200, first.status());
        assertEquals(1, ((Number) track(first).get("tries")).intValue());

        Resp replay = post("/api/courses/" + ids[0] + "/review", body, "X-Op-Id", "op-review-1");
        assertEquals(200, replay.status());
        assertEquals(first.text(), replay.text(), "回放响应必须与首次逐字节一致");
        assertEquals(1, ((Number) track(replay).get("tries")).intValue(), "重放不得二次计入");

        // attempts 不复制：全量 workspace 的 history 仍只有 1 条
        List<Map<String, Object>> courses =
                (List<Map<String, Object>>) get("/api/workspace").json().get("courses");
        Map<String, Object> course = courses.stream().filter(c -> ids[0].equals(c.get("id")))
                .findFirst().orElseThrow();
        assertEquals(1, ((List<Object>) course.get("history")).size(), "attempts 不许被重放翻倍");

        // 台账按 uid+opId 隔离在各自库中；此处再证不同 opId 独立计入
        Resp second = post("/api/courses/" + ids[0] + "/review", body, "X-Op-Id", "op-review-2");
        assertEquals(2, ((Number) track(second).get("tries")).intValue());
    }

    @Test
    void reviewWithoutHeaderKeepsIncrementingOldWay() throws Exception {
        String[] ids = seedCourse("无头旧语义");
        Map<String, Object> body = map("pointId", ids[1], "ok", true, "answer", "", "mode", "mix");
        assertEquals(1, ((Number) track(post("/api/courses/" + ids[0] + "/review", body)).get("tries")).intValue());
        assertEquals(2, ((Number) track(post("/api/courses/" + ids[0] + "/review", body)).get("tries")).intValue(),
                "不带 X-Op-Id 的重复作答必须照常双计（既有语义）");
    }

    @Test
    void malformedOpIdHeaderIsTreatedAsAbsent() throws Exception {
        String[] ids = seedCourse("怪头");
        Map<String, Object> body = map("pointId", ids[1], "ok", true, "answer", "", "mode", "mix");
        assertEquals(200, post("/api/courses/" + ids[0] + "/review", body, "X-Op-Id", "bad id!!").status());
        Resp second = post("/api/courses/" + ids[0] + "/review", body, "X-Op-Id", "bad id!!");
        assertEquals(2, ((Number) track(second).get("tries")).intValue(), "非法头=未携带，照常执行不报错");
    }

    // ------------------------------------------------------------ day 排期口径

    @Test
    void reviewSchedulesFromClientDayNotServerToday() throws Exception {
        String[] ids = seedCourse("口径经济学");
        Resp first = post("/api/courses/" + ids[0] + "/review",
                map("pointId", ids[1], "ok", true, "day", "2026-12-20"), "X-Op-Id", "op-day-1");
        assertEquals(200, first.status());
        Map<String, Object> t = track(first);
        assertEquals("2026-12-20", t.get("day"), "带 day 时必须按作答日记账");
        assertEquals("2026-12-21", t.get("next"), "streak=1 → 首次答对排到作答日+1，而非服务端今天+1");

        Resp second = post("/api/courses/" + ids[0] + "/review",
                map("pointId", ids[1], "ok", true, "day", "2026-12-21"), "X-Op-Id", "op-day-2");
        Map<String, Object> t2 = track(second);
        assertEquals(2, ((Number) t2.get("streak")).intValue());
        assertEquals("2026-12-24", t2.get("next"), "streak=2 → 作答日+3；离线两天后补传排期不失真");

        // 离线攒两天后补传：day 仍是原始日，重放只计一次
        Resp replay = post("/api/courses/" + ids[0] + "/review",
                map("pointId", ids[1], "ok", true, "day", "2026-12-21"), "X-Op-Id", "op-day-2");
        assertEquals(second.text(), replay.text());
        assertEquals(2, ((Number) track(replay).get("tries")).intValue());
    }

    // ------------------------------------------------------------ threads 护栏与去重

    private Resp createThread(String title, String opId) throws Exception {
        return post("/api/threads", map("title", title, "note", "离线建线索", "fragmentIds", List.of()),
                "X-Op-Id", opId);
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> threads() throws Exception {
        Object value = get("/api/workspace").json().get("threads");
        return value instanceof List ? (List<Map<String, Object>>) value : List.of();
    }

    @Test
    void threadsPatchHonorsBaseUpdatedAndRejectsStaleWith409() throws Exception {
        Resp created = createThread("护栏线索", "op-thread-new");
        assertEquals(200, created.status());
        String id = (String) created.json().get("id");
        Object updated = created.json().get("updated");
        assertNotNull(updated, "线程响应必须携带 updated 供客户端做 base");

        // 陈旧 base → 409 中文，数据一字不动
        Resp stale = patch("/api/threads/" + id, map("title", "覆盖尝试", "base", map("updated", 1)));
        assertEquals(409, stale.status());
        assertTrue(String.valueOf(stale.json().get("error")).contains("请刷新后重试"), stale.text());
        assertEquals("护栏线索", threads().stream().filter(t -> id.equals(t.get("id")))
                .findFirst().orElseThrow().get("title"), "409 后线索内容不得变");

        // 不带 base → 旧语义照常写
        Resp plain = patch("/api/threads/" + id, map("title", "普通改名"));
        assertEquals(200, plain.status());
        String fresh = String.valueOf(plain.json().get("updated"));

        // 带新鲜 base → 放行
        Resp guarded = patch("/api/threads/" + id, map("title", "护栏放行",
                "base", map("updated", Long.parseLong(fresh))));
        assertEquals(200, guarded.status());

        // base 形状非法 → 400（明示拒绝，不静默忽略）
        assertEquals(400, patch("/api/threads/" + id, map("title", "坏护栏",
                "base", map("updated", "昨天"))).status());
    }

    @Test
    void threadsCreateReplayDoesNotDuplicateRow() throws Exception {
        int before = threads().size();
        Resp first = createThread("重放线索", "op-thread-dup");
        assertEquals(200, first.status());
        Resp replay = createThread("重放线索", "op-thread-dup");
        assertEquals(first.text(), replay.text(), "回放必须给出首次创建的同一对象");
        assertEquals(before + 1, threads().size(), "同 opId 双发不得复制行");
    }

    @Test
    void deleteReplayReturnsFirstSuccessInsteadOfSecondTime404() throws Exception {
        Resp created = createThread("待删线索", "op-thread-del-new");
        String id = (String) created.json().get("id");
        assertEquals(200, delete("/api/threads/" + id, "X-Op-Id", "op-thread-del").status());
        Resp replay = delete("/api/threads/" + id, "X-Op-Id", "op-thread-del");
        assertEquals(200, replay.status(), "首删成功后，同 opId 重放不得因行已消失而 404");
        assertEquals(Map.of("ok", true), replay.json());
        // 换一个 opId 再删：业务事实仍是"不存在"，404 语义未被去重层破坏
        assertEquals(404, delete("/api/threads/" + id, "X-Op-Id", "op-thread-del-2").status());
    }

    // ------------------------------------------------------------ 其余白名单端点抽查

    @Test
    void profileScheduleAndSelftestReplayIsStable() throws Exception {
        Resp first = put("/api/profile", map("name", "离线同学"), "X-Op-Id", "op-profile-1");
        assertEquals(200, first.status());
        Resp replay = put("/api/profile", map("name", "离线同学"), "X-Op-Id", "op-profile-1");
        assertEquals(first.text(), replay.text());

        String[] ids = seedCourse("潮汐去重");
        Resp sched = post("/api/points/" + ids[1] + "/schedule", map("day", "2026-12-28"),
                "X-Op-Id", "op-sched-1");
        assertEquals(200, sched.status());
        assertEquals(Map.of("ok", true), post("/api/points/" + ids[1] + "/schedule",
                map("day", "2026-12-28"), "X-Op-Id", "op-sched-1").json());

        Resp frag = post("/api/fragments", map("courseId", ids[0], "sourceId", "s1", "page", 0,
                "quote", QUOTE, "note", "", "tags", List.of()), "X-Op-Id", "op-frag-1");
        assertEquals(200, frag.status());
        Resp fragReplay = post("/api/fragments", map("courseId", ids[0], "sourceId", "s1", "page", 0,
                "quote", QUOTE, "note", "", "tags", List.of()), "X-Op-Id", "op-frag-1");
        assertEquals(frag.text(), fragReplay.text(), "碎片重放不得再插一行，也不得撞上"
                + "「这段文字已经收藏过了。」的 400");

        String fragmentId = (String) frag.json().get("id");
        Resp self = post("/api/fragments/" + fragmentId + "/selftest", map("ok", true),
                "X-Op-Id", "op-self-1");
        assertEquals(200, self.status());
        assertEquals(self.text(), post("/api/fragments/" + fragmentId + "/selftest", map("ok", false),
                "X-Op-Id", "op-self-1").text(), "重放忽略本次 body，回放首答结果");
    }

    @Test
    void courseDeleteAndDebatesReplayRoundTrip() throws Exception {
        String threadId = (String) createThread("庭辩线索", "op-court-thread").json().get("id");
        Resp debate = post("/api/threads/" + threadId + "/debates",
                map("rounds", List.of(map("kind", "attack", "text", "质询", "ok", true)),
                        "outcome", "胜", "boosts", 0), "X-Op-Id", "op-debate-1");
        assertEquals(200, debate.status());
        Resp replay = post("/api/threads/" + threadId + "/debates",
                map("rounds", List.of(), "outcome", "休庭待考"), "X-Op-Id", "op-debate-1");
        assertEquals(debate.text(), replay.text(), "debates 重放只回放、不复制留档行");

        Resp course = post("/api/courses", map("name", "待删课程", "cover", 1, "exam", "2026-12-30",
                "goal", 80, "minutes", 30), "X-Op-Id", "op-course-new");
        String courseId = (String) course.json().get("id");
        Resp del = delete("/api/courses/" + courseId, "X-Op-Id", "op-course-del");
        assertEquals(200, del.status());
        assertEquals(del.text(), delete("/api/courses/" + courseId, "X-Op-Id", "op-course-del").text());
        // 重建同名课用新 opId：正常受理
        assertEquals(200, post("/api/courses", map("name", "待删课程", "cover", 1, "exam", "2026-12-30",
                "goal", 80, "minutes", 30), "X-Op-Id", "op-course-new-2").status());
    }
}
