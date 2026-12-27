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
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 里程碑 HTTP 契约面（openspec milestone-streak 组 1.4）：投影形状（含 summary 同带、
 * 全空为 {}）、既有端点事务钩子、X-Op-Id 重放免疫、备份还原后的回填重建。零新端点。
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class MilestoneRoutesTest {

    static final String TEXT_A = "机会成本是被放弃的最佳替代方案的价值。沉没成本是已经产生且无法收回的成本。";
    static final String QUOTE_A = "机会成本是被放弃的最佳替代方案的价值。";

    @LocalServerPort
    int port;

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry registry) throws Exception {
        Path publicDir = Files.createTempDirectory("zhiyu-milestone-api-public");
        Files.writeString(publicDir.resolve("index.html"), "OK");
        Path dataDir = Files.createTempDirectory("zhiyu-milestone-api-data");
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

    private final HttpClient client = HttpClient.newBuilder()
            .followRedirects(HttpClient.Redirect.NEVER)
            .connectTimeout(Duration.ofSeconds(10)).build();

    @SuppressWarnings("unchecked")
    private Resp request(String method, String path, Object body, String... headers) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(Duration.ofSeconds(15));
        if (body != null) {
            builder.method(method, HttpRequest.BodyPublishers.ofByteArray(
                    PyJson.dumps(body).getBytes(StandardCharsets.UTF_8)));
            builder.header("Content-Type", "application/json");
        } else if (method.equals("GET")) {
            builder.GET();
        } else {
            builder.method(method, HttpRequest.BodyPublishers.noBody());
        }
        for (int i = 0; i + 1 < headers.length; i += 2) {
            builder.header(headers[i], headers[i + 1]);
        }
        HttpResponse<byte[]> response = client.send(builder.build(), HttpResponse.BodyHandlers.ofByteArray());
        String text = new String(response.body(), StandardCharsets.UTF_8);
        Map<String, Object> json = !text.isEmpty() && text.trim().startsWith("{")
                ? (Map<String, Object>) Json.parse(text) : null;
        return new Resp(response.statusCode(), json, text);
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

    // 跨路契约键名——测试刻意写字面量而非引用常量，键名漂移必须在这里示红
    static final String CLOSE = "first-thread-close";
    static final String WIN = "first-court-win";
    static final String REVIVAL = "first-revival";

    @SuppressWarnings("unchecked")
    private static Map<String, Object> milestones(Map<String, Object> workspace) {
        return (Map<String, Object>) workspace.get("milestones");
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> list(Map<String, Object> data, String key) {
        return (List<Map<String, Object>>) data.get(key);
    }

    private static long ts(Map<String, Object> ms, String key) {
        Map<String, Object> v = (Map<String, Object>) ms.get(key);
        return v == null ? -1 : ((Number) v.get("ts")).longValue();
    }

    @Test
    @SuppressWarnings("unchecked")
    void milestonesRideExistingRoutesWithIdempotentProjection() throws Exception {
        Map<String, Object> ws0 = get("/api/workspace").json();
        assertTrue(ws0.containsKey("milestones"), "契约：milestones 字段常驻（全空为 {}，不是缺键）");
        assertTrue(milestones(ws0).isEmpty(), "新库无任何里程碑");

        // —— 课程 + 资料 + 考点（供复习）+ 碎片（供线索）
        String cid = (String) post("/api/courses", map("name", "里程碑课", "cover", 1, "exam", "2026-12-30",
                "goal", 80, "minutes", 30)).json().get("id");
        Resp added = post("/api/courses/" + cid + "/sources", map(
                "source", map("id", "s1", "name", "笔记.md", "type", "notes",
                        "pages", List.of(map("label", "第 1 页", "text", TEXT_A))),
                "cards", List.of(map("title", "机会成本", "section", "第一章", "reason", "重点",
                        "body", QUOTE_A, "question", "什么是机会成本？", "answer", QUOTE_A,
                        "blank", "机会成本是____的最佳替代方案的价值。", "key", "被放弃", "choices", List.of(),
                        "quote", QUOTE_A, "sourceId", "s1", "page", 0, "priority", 3))));
        assertEquals(200, added.status(), added.text());
        String pid = (String) list(list(get("/api/workspace").json(), "courses").stream()
                .filter(c -> cid.equals(c.get("id"))).findFirst().orElseThrow(), "points").get(0).get("id");
        String fid = (String) post("/api/fragments", map("courseId", cid, "sourceId", "s1",
                "page", 0, "quote", QUOTE_A)).json().get("id");

        // —— 线索：无主张时休庭待考，什么键都不出
        String tid = (String) post("/api/threads", map("title", "待闭环线索",
                "fragmentIds", List.of(fid))).json().get("id");
        Resp adjourned = post("/api/threads/" + tid + "/debates",
                map("rounds", List.of(map("text", "开庭陈述")), "outcome", "休庭待考"));
        assertEquals(200, adjourned.status(), adjourned.text());
        assertTrue(milestones(get("/api/workspace").json()).isEmpty(),
                "休庭待考不算胜诉；无主张不算闭环");

        // —— 补主张 → 闭环键出现（PATCH /api/threads/{id} 事务钩子）
        Resp claimed = patch("/api/threads/" + tid, map("claim", "机会成本影响决策"));
        assertEquals(200, claimed.status());
        Map<String, Object> ms1 = milestones(get("/api/workspace").json());
        assertEquals(List.of(CLOSE), new ArrayList<>(ms1.keySet()));
        Map<String, Object> close = (Map<String, Object>) ms1.get(CLOSE);
        assertEquals(LocalDate.now().toString(), close.get("day"));
        assertEquals(List.of("day", "ts"), new ArrayList<>(close.keySet()), "值形状钉死 {day,ts}");

        // —— 胜诉进键，X-Op-Id 重放完全免疫（既不再判也不改写）
        Map<String, Object> winBody = map("rounds", List.of(map("text", "终局陈词")), "outcome", "胜");
        Resp win = post("/api/threads/" + tid + "/debates", winBody, "X-Op-Id", "op-ms-win-1");
        assertEquals(200, win.status(), win.text());
        Map<String, Object> ms2 = milestones(get("/api/workspace").json());
        assertEquals(List.of(CLOSE, WIN), new ArrayList<>(ms2.keySet()));
        Resp replay = post("/api/threads/" + tid + "/debates", winBody, "X-Op-Id", "op-ms-win-1");
        assertEquals(200, replay.status());
        Map<String, Object> ms3 = milestones(get("/api/workspace").json());
        assertEquals(ts(ms2, WIN), ts(ms3, WIN), "同 opId 重放不改首达时刻");
        assertEquals(ts(ms2, CLOSE), ts(ms3, CLOSE));

        // —— 复活：按时到期复习不算，真沉没答对才算；同 opId 重放对判定免疫
        post("/api/courses/" + cid + "/review",
                map("pointId", pid, "ok", true, "day", "2026-12-01"), "X-Op-Id", "op-ms-rev-1");
        Resp dueOk = post("/api/courses/" + cid + "/review",
                map("pointId", pid, "ok", true, "day", "2026-12-02"), "X-Op-Id", "op-ms-rev-2");
        assertEquals(200, dueOk.status(), dueOk.text());
        assertFalse(milestones(get("/api/workspace").json()).containsKey(REVIVAL),
                "R≥0.6 的按时答对不是复活");
        Resp dueReplay = post("/api/courses/" + cid + "/review",
                map("pointId", pid, "ok", true, "day", "2026-12-02"), "X-Op-Id", "op-ms-rev-2");
        assertEquals(((Number) ((Map<String, Object>) dueOk.json().get("track")).get("tries")).intValue(),
                ((Number) ((Map<String, Object>) dueReplay.json().get("track")).get("tries")).intValue(),
                "重放不再计 tries（既有 D6 语义未被里程碑牵动）");
        assertFalse(milestones(get("/api/workspace").json()).containsKey(REVIVAL));

        Resp sunkOk = post("/api/courses/" + cid + "/review",
                map("pointId", pid, "ok", true, "day", "2026-12-28"));
        assertEquals(200, sunkOk.status(), sunkOk.text());
        Map<String, Object> ms4 = milestones(get("/api/workspace").json());
        assertEquals(List.of(CLOSE, WIN, REVIVAL),
                new ArrayList<>(ms4.keySet()), "三键齐（契约叙事序）");

        // —— summary=1 形态同样携带，且与全量投影逐字节一致
        Map<String, Object> summary = get("/api/workspace?summary=1").json();
        assertTrue(summary.containsKey("milestones"));
        assertEquals(PyJson.dumps(ms4), PyJson.dumps(milestones(summary)));

        // —— 备份还原（全量置换）后由回填重建真值：键全在，判决两键的日期沿用历史真时刻
        Resp backup = get("/api/backup");
        Resp restored = post("/api/backup/import", backup.json());
        assertEquals(200, restored.status(), restored.text());
        Map<String, Object> ms5 = milestones(restored.json());
        assertEquals(List.of(CLOSE, WIN, REVIVAL),
                new ArrayList<>(ms5.keySet()), "还原=本人历史重放，三键如实重建");
        assertEquals(((Map<String, Object>) ms4.get(WIN)).get("day"),
                ((Map<String, Object>) ms5.get(WIN)).get("day"));
        assertEquals(((Map<String, Object>) ms4.get(CLOSE)).get("day"),
                ((Map<String, Object>) ms5.get(CLOSE)).get("day"));

        // —— 对抗评审 BE-1（must-fix）API 面钉桩：把首胜挤出"每线程最近 5 份判决"的导出窗口。
        // 旧实形下还原只能删表重放，滑窗的首胜会彻底消失（换手机=档案虚缺）。现在备份逐字携带
        // milestones 且毫秒原值优先落键，回填只补漏——三键一个都不许丢。
        for (int i = 0; i < 5; i++) {
            Resp adj = post("/api/threads/" + tid + "/debates",
                    map("rounds", List.of(map("text", "第 " + (i + 1) + " 次休庭")), "outcome", "休庭待考"),
                    "X-Op-Id", "op-ms-adj-" + i);
            assertEquals(200, adj.status(), adj.text());
        }
        Map<String, Object> backupPayload = get("/api/backup").json();
        @SuppressWarnings("unchecked")
        Map<String, Object> backupData = (Map<String, Object>) backupPayload.get("data");
        assertTrue(backupData.containsKey("milestones"), "备份导出面逐字携带里程碑对象");
        Map<String, Object> msBk = milestones(backupData);
        assertEquals(ts(ms4, WIN), ts(msBk, WIN), "备份内首胜毫秒原值在场（不依赖判决窗口）");
        Resp restored2 = post("/api/backup/import", backupPayload);
        assertEquals(200, restored2.status(), restored2.text());
        Map<String, Object> ms6 = milestones(restored2.json());
        assertEquals(ts(ms4, WIN), ts(ms6, WIN),
                "首胜滑出 5 条判决窗口仍如实还原：导入原值优先、回填只补漏");
        assertEquals(ts(ms4, CLOSE), ts(ms6, CLOSE));
        assertEquals(ts(ms4, REVIVAL), ts(ms6, REVIVAL), "复活毫秒随备份走（还原后不再漂为日零点）");
    }

    @Test
    @SuppressWarnings("unchecked")
    void summaryCarriesMilestonesFieldIndependently() throws Exception {
        Map<String, Object> full = get("/api/workspace").json();
        Map<String, Object> brief = get("/api/workspace?summary=1").json();
        assertTrue(full.containsKey("milestones") && brief.containsKey("milestones"));
        assertEquals(PyJson.dumps(full.get("milestones")), PyJson.dumps(brief.get("milestones")));
    }
}
