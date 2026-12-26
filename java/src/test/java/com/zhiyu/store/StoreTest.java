package com.zhiyu.store;

import com.zhiyu.Problem;
import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/** Port of tests/test_store.py (Schema, Crud, Migration, GenerationStorage). */
class StoreTest {

    private static Map<String, Object> m(Object... kv) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            out.put((String) kv[i], kv[i + 1]);
        }
        return out;
    }

    private static List<Object> list(Object... values) {
        List<Object> out = new ArrayList<>();
        for (Object v : values) {
            out.add(v);
        }
        return out;
    }

    private static Store makeStore() throws Exception {
        Path dir = Files.createTempDirectory("zhiyu-store");
        return new Store(dir.resolve("zhiyu.db3"));
    }

    private static long num(Object value) {
        return ((Number) value).longValue();
    }

    /** 按 id 取课程投影——新课 prepend 在最前，按下标取会随建课次序漂移。 */
    private static Map<String, Object> courseOf(List<Map<String, Object>> courses, String id) {
        return courses.stream().filter(c -> id.equals(c.get("id"))).findFirst().orElseThrow();
    }

    private static long countRows(Store store, String table) throws Exception {
        try (Connection conn = DriverManager.getConnection("jdbc:sqlite:" + store.getPath());
             Statement st = conn.createStatement();
             ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM " + table)) {
            rs.next();
            return rs.getLong(1);
        }
    }

    private static Map<String, Object> v1Workspace() {
        String pageText = "机会成本是被放弃的最佳替代方案的价值。\n沉没成本是已经产生且无法收回的成本。";
        return m("version", 1, "name", "同学", "courses", list(
                m("id", "c1", "name", "经济学基础", "cover", 1, "exam", "2026-12-30", "goal", 80,
                        "minutes", 30, "updated", 1700000000000L,
                        "sources", list(m("id", "s1", "name", "笔记.md", "type", "notes",
                                "pages", list(m("label", "第 1–2 行", "text", pageText)))),
                        "points", list(
                                m("id", "p1", "title", "机会成本", "section", "第一章", "reason", "重点标注",
                                        "body", "机会成本是被放弃的最佳替代方案的价值。",
                                        "question", "什么是机会成本？",
                                        "answer", "机会成本是被放弃的最佳替代方案的价值。",
                                        "blank", "机会成本是____的最佳替代方案的价值。", "key", "被放弃",
                                        "choices", list(),
                                        "quote", "机会成本是被放弃的最佳替代方案的价值。",
                                        "sourceId", "s1", "page", 0, "priority", 3,
                                        "track", m("tries", 2, "correct", 1, "miss", 1, "streak", 1,
                                                "ok", true, "day", "2026-12-20", "next", "2026-12-21",
                                                "last", "被保留", "mode", "blank")),
                                m("id", "p2", "title", "沉没成本", "section", "第一章", "reason", "正文摘录",
                                        "body", "沉没成本是已经产生且无法收回的成本。",
                                        "question", "什么是沉没成本？",
                                        "answer", "沉没成本是已经产生且无法收回的成本。",
                                        "blank", "沉没成本是已经产生且无法____的成本。", "key", "收回",
                                        "choices", list("收回", "增加", "减少"),
                                        "quote", "沉没成本是已经产生且无法收回的成本。",
                                        "sourceId", "s1", "page", 0, "priority", 2)),
                        "history", list(
                                m("point", "p1", "day", "2026-12-19", "ok", false),
                                m("point", "p1", "day", "2026-12-20", "ok", true),
                                m("point", "p2", "day", "2026-12-20", "ok", false)))));
    }

    private static final String LOCAL_BODY = "边际成本是增加一单位产量所增加的总成本。";

    private static Map<String, Object> localCard() {
        return m("title", "边际成本", "section", "第一章", "reason", "重点标注", "body", LOCAL_BODY,
                "question", "什么是边际成本？", "answer", LOCAL_BODY,
                "blank", "边际成本是增加一单位产量所增加的____。", "key", "总成本",
                "choices", list("总成本", "平均成本"), "quote", LOCAL_BODY,
                "sourceId", "s9", "page", 0, "priority", 3);
    }

    @Test
    void snapshotIsRestorableAndPruned() throws Exception {
        Store s = makeStore();
        s.createCourse(m("id", "c-snap", "name", "快照课"));
        Path first = s.snapshot(2);
        assertNotNull(first);
        assertTrue(Files.exists(first));
        // the snapshot is a complete, readable database on its own
        Store reopened = new Store(first);
        assertEquals("快照课", ((Map<?, ?>) reopened.courseWorkspace("c-snap")).get("name"));
        // retention keeps only the newest N
        for (int i = 0; i < 3; i++) {
            Thread.sleep(20);
            assertNotNull(s.snapshot(2));
        }
        try (var files = Files.list(first.getParent())) {
            assertTrue(files.filter(f -> f.getFileName().toString().startsWith("zhiyu-")).count() <= 2);
        }
        // checkpoint leaves no WAL backlog behind for naive file copies
        s.close();
        Path wal = s.getPath().resolveSibling("zhiyu.db3-wal");
        assertTrue(!Files.exists(wal) || Files.size(wal) == 0, "wal not folded back");
    }

    // ----------------------------------------------------------------- Schema

    @Test
    void tablesIndexesAndIdempotentInit() throws Exception {
        Path dir = Files.createTempDirectory("zhiyu-schema");
        Path db = dir.resolve("zhiyu.db3");
        new Store(db);
        new Store(db); // repeated initialization is idempotent
        java.util.Set<String> tables = new java.util.HashSet<>();
        java.util.Set<String> indexes = new java.util.HashSet<>();
        try (Connection conn = DriverManager.getConnection("jdbc:sqlite:" + db);
             Statement st = conn.createStatement()) {
            try (ResultSet rs = st.executeQuery("SELECT name, type FROM sqlite_master")) {
                while (rs.next()) {
                    if ("table".equals(rs.getString(2))) {
                        tables.add(rs.getString(1));
                    } else if ("index".equals(rs.getString(2))) {
                        indexes.add(rs.getString(1));
                    }
                }
            }
            try (ResultSet rs = st.executeQuery("PRAGMA journal_mode")) {
                rs.next();
                assertEquals("wal", rs.getString(1).toLowerCase());
            }
        }
        for (String name : new String[]{"courses", "sources", "points", "point_relations", "questions",
                "flashcards", "citations", "generation_jobs", "generation_steps", "cache_entries",
                "attempts", "point_progress", "generation_versions", "meta"}) {
            assertTrue(tables.contains(name), name);
        }
        for (String name : new String[]{"idx_sources_course", "idx_points_course", "idx_questions_point",
                "idx_flashcards_point", "idx_citations_entity", "idx_steps_job", "idx_jobs_course"}) {
            assertTrue(indexes.contains(name), name);
        }
    }

    @Test
    void dataDirPropertyIsUsed() {
        String old = System.getProperty("ZHIYU_DATA_DIR");
        Path dir = null;
        try {
            dir = Files.createTempDirectory("zhiyu-datadir");
            System.setProperty("ZHIYU_DATA_DIR", dir.toString());
            Store s = new Store();
            assertEquals(dir.resolve("zhiyu.db3"), s.getPath());
            s.setName("测试");
            assertTrue(Files.exists(s.getPath()));
        } catch (Exception e) {
            fail(e.toString());
        } finally {
            if (old == null) {
                System.clearProperty("ZHIYU_DATA_DIR");
            } else {
                System.setProperty("ZHIYU_DATA_DIR", old);
            }
        }
    }

    // ------------------------------------------------------------------- Crud

    @Test
    void courseWhitelistAndUpdates() throws Exception {
        Store s = makeStore();
        Map<String, Object> course = s.createCourse(m("name", "航海英语", "cover", 1, "exam", "2026-12-30",
                "goal", 90, "minutes", 45, "evil", "drop me", "id", "c1"));
        assertEquals("c1", course.get("id"));
        assertFalse(course.containsKey("evil"));
        assertEquals("航海英语", course.get("name"));
        assertEquals(90, num(course.get("goal")));
        assertEquals(45, num(course.get("minutes")));
        Map<String, Object> updated = s.updateCourse("c1", m("name", "航海英语 A", "goal", 60, "unknown", 1));
        assertEquals("航海英语 A", updated.get("name"));
        assertEquals(60, num(updated.get("goal")));
        assertFalse(updated.containsKey("unknown"));
        assertThrows(Problem.class, () -> s.updateCourse("c1", m("goal", 75)));
        assertThrows(Problem.class, () -> s.createCourse(m("name", "  ")));
        assertThrows(Problem.class, () -> s.updateCourse("missing", m("name", "x")));
        assertTrue(s.isInitialized());
    }

    @Test
    @SuppressWarnings("unchecked")
    void sourcesPointsAndCascadeDelete() throws Exception {
        Store s = makeStore();
        s.createCourse(m("name", "经济学", "id", "c1"));
        Map<String, Object> source = m("id", "s9", "name", "笔记.md", "type", "notes",
                "pages", list(m("label", "第 1 行", "text", LOCAL_BODY + "\n补充。")));
        Map<String, Object> card = new LinkedHashMap<>(localCard());
        card.put("evil", "ignored");
        Map<String, Object> result = s.addSource("c1", m("source",
                new LinkedHashMap<>(source) {{ put("extra", true); }}, "cards", list(card), "junk", 1));
        assertEquals(1, num(result.get("added")));
        assertEquals(1, ((List<Object>) result.get("pointIds")).size());
        Map<String, Object> course = s.courseWorkspace("c1");
        List<Map<String, Object>> sources = (List<Map<String, Object>>) course.get("sources");
        assertEquals(1, sources.size());
        assertFalse(sources.get(0).containsKey("extra"));
        List<Map<String, Object>> points = (List<Map<String, Object>>) course.get("points");
        Map<String, Object> point = points.get(0);
        assertEquals("local", point.get("origin"));
        assertEquals("边际成本", point.get("title"));
        assertFalse(point.containsKey("evil"));
        assertEquals("什么是边际成本？", ((Map<String, Object>) ((List<Object>) point.get("flashcards")).get(0)).get("front"));
        Map<String, Object> q0 = (Map<String, Object>) ((List<Object>) point.get("questions")).get(0);
        assertEquals("single", q0.get("type"));
        assertEquals("总成本", q0.get("answer"));
        assertEquals(list("总成本", "平均成本"), point.get("choices"));
        // duplicate bodies are skipped
        Map<String, Object> source10 = new LinkedHashMap<>(source);
        source10.put("id", "s10");
        Map<String, Object> card10 = new LinkedHashMap<>(localCard());
        card10.put("sourceId", "s10");
        Map<String, Object> again = s.addSource("c1", m("source", source10, "cards", list(card10)));
        assertEquals(0, num(again.get("added")));
        // invalid card rejected (both wrong quote and unknown source id)
        Map<String, Object> source11 = new LinkedHashMap<>(source);
        source11.put("id", "s11");
        Map<String, Object> bad = new LinkedHashMap<>(localCard());
        bad.put("quote", "不在原文里的话");
        bad.put("sourceId", "s11");
        assertThrows(Problem.class, () -> s.addSource("c1", m("source", source11, "cards", list(bad))));
        // update point edits flashcard + question
        Map<String, Object> edited = s.updatePoint((String) point.get("id"),
                m("title", "边际成本（改）", "body", "新讲解", "question", "新问题", "answer", "新答案",
                        "blank", "新____", "key", "答案", "choices", list(), "ignored", 1));
        assertEquals("边际成本（改）", edited.get("title"));
        assertEquals("新问题", ((Map<String, Object>) ((List<Object>) edited.get("flashcards")).get(0)).get("front"));
        assertEquals("fill", ((Map<String, Object>) ((List<Object>) edited.get("questions")).get(0)).get("type"));
        // review records progress and history
        Map<String, Object> review = s.recordReview("c1", m("pointId", point.get("id"), "ok", false,
                "answer", "错误回答", "mode", "mix", "day", "2026-12-20"));
        Map<String, Object> track = (Map<String, Object>) review.get("track");
        assertEquals(1, num(track.get("tries")));
        assertEquals("2026-12-20", track.get("next"));
        review = s.recordReview("c1", m("pointId", point.get("id"), "ok", true,
                "answer", "", "mode", "mix", "day", "2026-12-21"));
        track = (Map<String, Object>) review.get("track");
        assertEquals(1, num(track.get("streak")));
        assertEquals("2026-12-22", track.get("next"));
        course = s.courseWorkspace("c1");
        assertEquals(2, ((List<Object>) course.get("history")).size());
        assertEquals(2, num(((Map<String, Object>) ((List<Map<String, Object>>) course.get("points"))
                .get(0).get("track")).get("tries")));
        // invalid mode rejected
        assertThrows(Problem.class, () -> s.recordReview("c1", m("pointId", point.get("id"), "ok", true,
                "mode", "nope")));
        // job rows then cascade delete
        Map<String, Object> job = s.createJob("c1", "test-model");
        s.addStep((String) job.get("id"), "outline", "outline", null, "");
        s.deleteCourse("c1");
        assertFalse(s.courseExists("c1"));
        for (String table : new String[]{"sources", "points", "questions", "flashcards", "citations",
                "attempts", "point_progress", "generation_jobs", "generation_steps", "point_relations"}) {
            assertEquals(0, countRows(s, table), table);
        }
    }

    // -------------------------------------------------------------- Migration

    @Test
    @SuppressWarnings("unchecked")
    void v1WorkspaceMigratesToNewTables() throws Exception {
        Store s = makeStore();
        Map<String, Object> result = s.migrateV1(v1Workspace());
        List<Map<String, Object>> courses = (List<Map<String, Object>>) result.get("courses");
        assertEquals(1, courses.size());
        Map<String, Object> course = courses.get(0);
        assertEquals("经济学基础", course.get("name"));
        assertEquals(1, ((List<Object>) course.get("sources")).size());
        List<Map<String, Object>> points = (List<Map<String, Object>>) course.get("points");
        assertEquals(2, points.size());
        assertEquals(3, ((List<Object>) course.get("history")).size());
        Map<String, Object> p1 = points.get(0);
        Map<String, Object> p2 = points.get(1);
        assertEquals("local", p1.get("origin"));
        assertEquals("机会成本", p1.get("title"));
        assertEquals("什么是机会成本？", p1.get("question"));
        assertEquals("机会成本是被放弃的最佳替代方案的价值。", p1.get("answer"));
        assertEquals("机会成本是____的最佳替代方案的价值。", p1.get("blank"));
        assertEquals("被放弃", p1.get("key"));
        assertEquals(list(), p1.get("choices"));
        Map<String, Object> p1Track = (Map<String, Object>) p1.get("track");
        assertEquals(2, num(p1Track.get("tries")));
        assertEquals(true, p1Track.get("ok"));
        assertEquals("被保留", p1Track.get("last"));
        assertEquals("blank", p1Track.get("mode"));
        assertEquals("fill", ((Map<String, Object>) ((List<Object>) p1.get("questions")).get(0)).get("type"));
        assertEquals(p1.get("answer"),
                ((Map<String, Object>) ((List<Object>) p1.get("flashcards")).get(0)).get("back"));
        assertEquals("single", ((Map<String, Object>) ((List<Object>) p2.get("questions")).get(0)).get("type"));
        assertEquals(list("收回", "增加", "减少"), p2.get("choices"));
        assertFalse(p2.containsKey("track"));
        assertEquals(3, countRows(s, "attempts"));
        assertEquals(6, countRows(s, "citations"));
        assertEquals(2, countRows(s, "flashcards"));
        assertEquals(2, countRows(s, "questions"));
        assertThrows(Problem.class, () -> s.migrateV1(v1Workspace()));
    }

    @Test
    void v1ValidationRejectsBadFiles() {
        List<Map<String, Object>> badCases = new ArrayList<>();
        Map<String, Object> bad = v1Workspace();
        bad.put("version", 2);
        badCases.add(bad);
        bad = v1Workspace();
        ((Map<String, Object>) firstPoint(bad)).put("sourceId", "missing");
        badCases.add(bad);
        bad = v1Workspace();
        ((List<Map<String, Object>>) firstCourse(bad).get("points")).get(1).put("choices", list("收回", "收回"));
        badCases.add(bad);
        bad = v1Workspace();
        ((List<Map<String, Object>>) firstCourse(bad).get("history"))
                .add(m("point", "nope", "day", "2026-12-20", "ok", true));
        badCases.add(bad);
        bad = v1Workspace();
        ((Map<String, Object>) firstPoint(bad).get("track")).put("correct", 5);
        badCases.add(bad);
        bad = v1Workspace();
        firstPoint(bad).put("page", 9);
        badCases.add(bad);
        for (Map<String, Object> caseData : badCases) {
            assertThrows(Problem.class, () -> Store.validateWorkspaceV1(caseData));
        }
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> firstCourse(Map<String, Object> ws) {
        return ((List<Map<String, Object>>) ws.get("courses")).get(0);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> firstPoint(Map<String, Object> ws) {
        return ((List<Map<String, Object>>) firstCourse(ws).get("points")).get(0);
    }

    @Test
    @SuppressWarnings("unchecked")
    void v2ExportAndReimportIsEquivalent() throws Exception {
        Store s = makeStore();
        s.migrateV1(v1Workspace());
        s.recordReview("c1", m("pointId", "p1", "ok", true, "answer", "", "mode", "flash",
                "day", "2026-12-22"));
        Map<String, Object> exported = s.exportBackup();
        assertEquals("zhiyu-backup", exported.get("kind"));
        assertEquals(2, num(exported.get("version")));
        Map<String, Object> data = (Map<String, Object>) exported.get("data");
        assertEquals(2, num(data.get("version")));
        assertEquals(1, ((List<Object>) data.get("courses")).size());

        Store other = makeStore();
        other.importBackup((Map<String, Object>) Json.parse(Json.dumps(exported)));
        assertEquals(exported, other.exportBackup());
        Map<String, Object> ws = other.workspace();
        List<Map<String, Object>> points = (List<Map<String, Object>>)
                ((List<Map<String, Object>>) ws.get("courses")).get(0).get("points");
        assertEquals(3, num(((Map<String, Object>) points.get(0).get("track")).get("tries")));
        List<Map<String, Object>> history = (List<Map<String, Object>>)
                ((List<Map<String, Object>>) ws.get("courses")).get(0).get("history");
        assertEquals("2026-12-22", history.get(history.size() - 1).get("day"));

        Store third = makeStore();
        third.importBackup(m("kind", "zhiyu-backup", "version", 1, "data", v1Workspace()));
        List<Map<String, Object>> thirdPoints = (List<Map<String, Object>>)
                ((List<Map<String, Object>>) third.workspace().get("courses")).get(0).get("points");
        assertEquals(2, thirdPoints.size());

        // v1 course package creates a new course
        Map<String, Object> card = new LinkedHashMap<>(localCard());
        card.put("sourceId", "x");
        Map<String, Object> packageData = m("kind", "zhiyu-course", "version", 1,
                "data", m("name", "共享课", "cover", 2, "points", list(card)));
        int before = ((List<Object>) third.workspace().get("courses")).size();
        Map<String, Object> ws2 = third.importBackup((Map<String, Object>) Json.parse(Json.dumps(packageData)));
        List<Map<String, Object>> courses2 = (List<Map<String, Object>>) ws2.get("courses");
        assertEquals(before + 1, courses2.size());
        Map<String, Object> shared = courses2.get(0);
        assertEquals("共享课", shared.get("name"));
        assertEquals(1, ((List<Object>) shared.get("points")).size());
        List<Map<String, Object>> sharedSources = (List<Map<String, Object>>) shared.get("sources");
        assertEquals("共享课程摘录", sharedSources.get(0).get("name"));
        assertEquals(LOCAL_BODY, ((Map<String, Object>) ((List<Object>) sharedSources.get(0).get("pages"))
                .get(0)).get("text"));
        // corrupted files rejected
        assertThrows(Problem.class, () -> third.importBackup(
                m("kind", "zhiyu-backup", "version", 2, "data", m("version", 2))));
        assertThrows(Problem.class, () -> third.importBackup(
                m("kind", "zhiyu-course", "version", 1, "data", m("name", "x", "points", list()))));
        assertThrows(Problem.class, () -> third.importBackup(
                m("kind", "other", "version", 1, "data", m())));
    }

    // ------------------------------------------------ 首屏摘要形态（1.1 / 1.2）

    /** 摘要相对全量允许缺失的字段（裁剪集合）与允许新增的字段，二者之外必须逐字段一致。 */
    private static final java.util.Set<String> SUMMARY_DROPS = java.util.Set.of(
            "courses[].sources[].pages[].text", "courses[].points[].body", "courses[].points[].explanation",
            "courses[].points[].questions", "courses[].points[].flashcards");
    private static final java.util.Set<String> SUMMARY_ADDS = java.util.Set.of("courses[].sources[].pageCount");

    /**
     * 同一 fixture 下 summary 与 full 的逐字段对账：这是防"双形态漂移"的关键——
     * 哪天全量形态加了字段而摘要漏投影、或摘要多塞/少删了东西，这里都会立刻失败。
     */
    private static void assertSummaryIsProjection(Object full, Object brief, String path) {
        if (full instanceof Map<?, ?> fm && brief instanceof Map<?, ?> bm) {
            for (Map.Entry<?, ?> entry : fm.entrySet()) {
                String child = path.isEmpty() ? String.valueOf(entry.getKey())
                        : path + "." + entry.getKey();
                if (!bm.containsKey(entry.getKey())) {
                    assertTrue(SUMMARY_DROPS.contains(child), "摘要缺了未列入裁剪的字段：" + child);
                    continue;
                }
                assertSummaryIsProjection(entry.getValue(), bm.get(entry.getKey()), child);
            }
            for (Object key : bm.keySet()) {
                String child = path.isEmpty() ? String.valueOf(key) : path + "." + key;
                assertTrue(fm.containsKey(key) || SUMMARY_ADDS.contains(child),
                        "摘要冒出全量形态没有的字段：" + child);
            }
        } else if (full instanceof List<?> fl && brief instanceof List<?> bl) {
            assertEquals(fl.size(), bl.size(), "列表长度不一致：" + path);
            for (int i = 0; i < fl.size(); i++) {
                assertSummaryIsProjection(fl.get(i), bl.get(i), path + "[]");
            }
        } else {
            assertEquals(full, brief, "同一字段取值不一致：" + path);
        }
    }

    /** 一课六点、每点六题三卡的题海 fixture：贴近真实库里"题目闪卡占摘要大头"的画像。 */
    private static List<Map<String, Object>> heavyStudyPoints() {
        StringBuilder longText = new StringBuilder();
        for (int i = 0; i < 12; i++) {
            longText.append("边际效用递减规律指出，连续增加一单位投入所带来的增量满足会逐渐下降");
        }
        String body = longText.toString();
        List<Map<String, Object>> points = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            List<Object> questions = new ArrayList<>();
            for (int j = 0; j < 6; j++) {
                questions.add(m("type", "single", "stem", "题干" + i + "第" + j + "问：" + body,
                        "options", list("选项甲" + i + j, "选项乙" + i + j, "选项丙" + i + j, "选项丁" + i + j),
                        "answer", "选项甲" + i + j, "keyPoints", list("要点甲", "要点乙"),
                        "explanation", "解析：" + body.substring(0, Math.min(body.length(), 120)),
                        "difficulty", 2, "sourceId", "s1", "page", 0, "quote", body));
            }
            List<Object> flashcards = new ArrayList<>();
            for (int j = 0; j < 3; j++) {
                flashcards.add(m("front", "卡片正面" + i + "-" + j, "back", "卡片背面：" + body,
                        "sourceId", "s1", "page", 0, "quote", body));
            }
            points.add(m("key", "heavy-" + i, "section", "第二章", "title", "重点概念" + i,
                    "body", body, "explanation", "讲解" + i, "examples", list("例子"), "misconceptions", list(),
                    "importance", 4, "priority", 3, "reason", "高频考点", "sourceId", "s1", "page", 0,
                    "quote", body, "prerequisites", list(), "questions", questions, "flashcards", flashcards));
        }
        return points;
    }

    @Test
    @SuppressWarnings("unchecked")
    void summaryWorkspaceIsFieldByFieldProjectionOfFull() throws Exception {
        Store s = makeStore();
        s.migrateV1(v1Workspace());
        Map<String, Object> fragment = s.addFragment(m("courseId", "c1", "sourceId", "s1", "page", 0,
                "quote", "机会成本是被放弃的最佳替代方案的价值。", "note", "对比线索", "tags", list("重点")));
        s.createThread(m("title", "成本对比", "fragmentIds", list(fragment.get("id"))));
        // 题海课：保证"题目+闪卡占摘要大头"的体积断言考的是真结构，而不是靠小样本侥幸
        s.createCourse(m("id", "c-heavy", "name", "题海课"));
        s.replaceAiPoints("c-heavy", heavyStudyPoints(), "m1");

        Map<String, Object> full = s.workspace();
        Map<String, Object> brief = s.workspaceSummary();

        assertSummaryIsProjection(full, brief, "");

        // 裁剪确实生效（防止哪天两边都留全文却仍"对账通过"）
        // 新课排在最前（position=MIN-1），一律按 id 取，别按下标赌顺序
        List<Map<String, Object>> courses = (List<Map<String, Object>>) full.get("courses");
        List<Map<String, Object>> briefCourses = (List<Map<String, Object>>) brief.get("courses");
        Map<String, Object> fullSource = (Map<String, Object>) ((List<Object>) courseOf(courses, "c1")
                .get("sources")).get(0);
        Map<String, Object> briefSource = (Map<String, Object>) ((List<Object>) courseOf(briefCourses, "c1")
                .get("sources")).get(0);
        Map<String, Object> fullPage = (Map<String, Object>) ((List<Object>) fullSource.get("pages")).get(0);
        Map<String, Object> briefPage = (Map<String, Object>) ((List<Object>) briefSource.get("pages")).get(0);
        assertEquals(List.of("label", "text"), new ArrayList<>(fullPage.keySet()));
        assertEquals(List.of("label"), new ArrayList<>(briefPage.keySet()));
        assertEquals(fullPage.get("label"), briefPage.get("label"));
        assertEquals(1, num(briefSource.get("pageCount")));
        Map<String, Object> fullPoint = (Map<String, Object>) ((List<Object>) courseOf(courses, "c1")
                .get("points")).get(0);
        Map<String, Object> briefPoint = (Map<String, Object>) ((List<Object>) courseOf(briefCourses, "c1")
                .get("points")).get(0);
        assertTrue(fullPoint.containsKey("body") && fullPoint.containsKey("explanation"));
        assertFalse(briefPoint.containsKey("body"));
        assertFalse(briefPoint.containsKey("explanation"));
        // 全量形态题目闪卡照常在场（对账基准本身没被误伤）
        assertFalse(((List<Object>) fullPoint.get("questions")).isEmpty());
        assertFalse(((List<Object>) fullPoint.get("flashcards")).isEmpty());
        // lazy-study-content：摘要不再整包下发题目与闪卡，改为 /points/{pid}/study 按需取
        assertFalse(briefPoint.containsKey("questions"));
        assertFalse(briefPoint.containsKey("flashcards"));
        // 但练习进度、引用与题面推导字段必须原样保留（首屏要显示风险、遮词与题面）
        assertEquals(fullPoint.get("track"), briefPoint.get("track"));
        assertEquals(fullPoint.get("quote"), briefPoint.get("quote"));
        for (String keep : new String[]{"question", "answer", "blank", "key", "choices"}) {
            assertEquals(fullPoint.get(keep), briefPoint.get(keep), "摘要应保留推导字段：" + keep);
        }
        // 顶层字段与碎片、线索保持全量
        assertEquals(full.get("version"), brief.get("version"));
        assertEquals(full.get("name"), brief.get("name"));
        assertEquals(full.get("initialized"), brief.get("initialized"));
        assertEquals(full.get("fragments"), brief.get("fragments"));
        assertEquals(full.get("threads"), brief.get("threads"));
        // 全量形态未被改动，且同内容重复投影字节稳定（文本路由的 ETag 靠这一点）
        assertEquals(full, s.workspace());
        assertEquals(Json.dumps(brief), Json.dumps(s.workspaceSummary()));
        assertTrue(Json.dumps(brief).length() < Json.dumps(full).length());

        // 体积收紧（lazy-study-content 1.1）：把每个考点的题目与闪卡按原键序塞回去，
        // 即还原出拆分前（一期）摘要；study 前的摘要必须小于它的一半——考的是
        // "题目闪卡占摘要大头"这一结构事实，题海 fixture 不足一半时该测试立刻示红。
        Map<String, Object> phaseOne = (Map<String, Object>) Json.parse(Json.dumps(brief));
        List<Map<String, Object>> poCourses = (List<Map<String, Object>>) phaseOne.get("courses");
        for (int i = 0; i < ((List<Object>) full.get("courses")).size(); i++) {
            List<Object> fPoints = (List<Object>) ((Map<String, Object>)
                    ((List<Object>) full.get("courses")).get(i)).get("points");
            List<Object> poPoints = (List<Object>) poCourses.get(i).get("points");
            for (int j = 0; j < fPoints.size(); j++) {
                Map<String, Object> fp = (Map<String, Object>) fPoints.get(j);
                ((Map<String, Object>) poPoints.get(j)).put("questions", fp.get("questions"));
                ((Map<String, Object>) poPoints.get(j)).put("flashcards", fp.get("flashcards"));
            }
        }
        int briefBytes = Json.dumps(brief).length();
        int phaseOneBytes = Json.dumps(phaseOne).length();
        assertTrue(briefBytes * 2 < phaseOneBytes,
                "题目闪卡应占摘要一半以上：" + phaseOneBytes + " -> " + briefBytes);
    }

    @Test
    @SuppressWarnings("unchecked")
    void sourcePagesJsonReadsTextAndAnswersNotFound() throws Exception {
        Store s = makeStore();
        s.migrateV1(v1Workspace());
        List<Map<String, Object>> pages = Json.decoded(s.sourcePagesJson("c1", "s1"), new ArrayList<>());
        assertEquals(1, pages.size());
        assertEquals("第 1–2 行", pages.get(0).get("label"));
        assertTrue(String.valueOf(pages.get(0).get("text")).contains("沉没成本"));

        Problem missingSource = assertThrows(Problem.class, () -> s.sourcePagesJson("c1", "nope"));
        assertEquals(404, missingSource.status);
        assertEquals("资料不存在。", missingSource.getMessage());
        Problem missingCourse = assertThrows(Problem.class, () -> s.sourcePagesJson("nope", "s1"));
        assertEquals(404, missingCourse.status);
        assertEquals("课程不存在。", missingCourse.getMessage());
    }

    // --------------------------------------------- 考点学习内容按需取（1.2）

    @Test
    @SuppressWarnings("unchecked")
    void pointStudyJsonMatchesFullShapeAndGuardsMembership() throws Exception {
        Store s = makeStore();
        s.migrateV1(v1Workspace());
        s.createCourse(m("id", "c-heavy", "name", "题海课"));
        s.replaceAiPoints("c-heavy", heavyStudyPoints(), "m1");
        s.createCourse(m("id", "c-empty", "name", "空题课"));
        s.replaceAiPoints("c-empty", List.of(basePoint()), "m1");
        List<Map<String, Object>> courses = (List<Map<String, Object>>) s.workspace().get("courses");

        // 题海考点：study 形状与 workspace() 全量形态逐字段、逐字节一致（两侧同一投影代码）
        Map<String, Object> heavy = (Map<String, Object>)
                ((List<Object>) courseOf(courses, "c-heavy").get("points")).get(0);
        String heavyId = (String) heavy.get("id");
        Map<String, Object> study = s.pointStudyJson("c-heavy", heavyId);
        assertEquals(List.of("questions", "flashcards"), new ArrayList<>(study.keySet()));
        assertEquals(heavy.get("questions"), study.get("questions"));
        assertEquals(heavy.get("flashcards"), study.get("flashcards"));
        assertEquals(6, ((List<Object>) study.get("questions")).size());
        assertEquals(3, ((List<Object>) study.get("flashcards")).size());
        assertEquals(Json.dumps(heavy.get("questions")), Json.dumps(study.get("questions")));
        assertEquals(Json.dumps(heavy.get("flashcards")), Json.dumps(study.get("flashcards")));

        // 没题目的考点：两键仍在、值为空数组——"缺键"与"0 题"不许是两种语义
        Map<String, Object> emptyPoint = (Map<String, Object>)
                ((List<Object>) courseOf(courses, "c-empty").get("points")).get(0);
        Map<String, Object> empty = s.pointStudyJson("c-empty", (String) emptyPoint.get("id"));
        assertEquals(List.of(), empty.get("questions"));
        assertEquals(List.of(), empty.get("flashcards"));

        // 404 三分：缺课→"课程不存在。"；缺点或点不属该课→"考点不存在。"
        Problem noCourse = assertThrows(Problem.class, () -> s.pointStudyJson("nope", "p1"));
        assertEquals(404, noCourse.status);
        assertEquals("课程不存在。", noCourse.getMessage());
        Problem noPoint = assertThrows(Problem.class, () -> s.pointStudyJson("c1", "nope"));
        assertEquals(404, noPoint.status);
        assertEquals("考点不存在。", noPoint.getMessage());
        Problem foreign = assertThrows(Problem.class, () -> s.pointStudyJson("c1", heavyId));
        assertEquals(404, foreign.status);
        assertEquals("考点不存在。", foreign.getMessage());
    }

    // ------------------------------------------------------ GenerationStorage

    private static Map<String, Object> aiPayloadPoint(String title, String key) {
        return m("key", key, "section", "第一章", "title", title, "body", "概述", "explanation", "讲解",
                "examples", list("例子"), "misconceptions", list("误区"), "importance", 4, "priority", 3,
                "reason", "重点资料", "sourceId", "s1", "page", 0, "quote", "原文",
                "prerequisites", list("p0"), "questions", list(m(
                        "type", "single", "stem", "题干？", "options", list("甲", "乙"), "answer", "甲",
                        "keyPoints", list(), "explanation", "解析", "difficulty", 2, "sourceId", "s1",
                        "page", 0, "quote", "原文")),
                "flashcards", list(m("front", "正面", "back", "背面", "sourceId", "s1", "page", 0,
                        "quote", "原文")));
    }

    private static Map<String, Object> basePoint() {
        return m("key", "p0", "section", "第一章", "title", "基础", "body", "基础", "explanation", "",
                "examples", list(), "misconceptions", list(), "importance", 3, "priority", 2,
                "reason", "", "sourceId", "s1", "page", 0, "quote", "原文", "prerequisites", list(),
                "questions", list(), "flashcards", list());
    }

    @Test
    @SuppressWarnings("unchecked")
    void cacheAndAiReplacementWithVersion() throws Exception {
        Store s = makeStore();
        s.createCourse(m("name", "经济学", "id", "c1"));
        s.cachePut("k1", "m", "1", "h", m("ok", true));
        assertEquals(m("ok", true), s.cacheGet("k1"));
        assertNull(s.cacheGet("missing"));

        s.replaceAiPoints("c1", java.util.Arrays.asList(aiPayloadPoint("甲概念", "p1"), basePoint()), "m1");
        List<Map<String, Object>> points = (List<Map<String, Object>>) s.courseWorkspace("c1").get("points");
        assertEquals(List.of("甲概念", "基础"), points.stream().map(p -> p.get("title")).toList());
        Map<String, Object> first = points.get(0);
        assertEquals("ai", first.get("origin"));
        assertEquals(list(points.get(1).get("id")), first.get("prerequisites"));
        assertFalse(s.hasAiVersion("c1"));
        s.replaceAiPoints("c1", java.util.Arrays.asList(aiPayloadPoint("乙概念", "p2"), basePoint()), "m2");
        assertTrue(s.hasAiVersion("c1"));
        points = (List<Map<String, Object>>) s.courseWorkspace("c1").get("points");
        assertEquals(List.of("乙概念", "基础"), points.stream().map(p -> p.get("title")).toList());
        Map<String, Object> restored = s.restoreAiVersion("c1");
        points = (List<Map<String, Object>>) restored.get("points");
        assertEquals(List.of("甲概念", "基础"), points.stream().map(p -> p.get("title")).toList());
        assertEquals(list(points.get(1).get("id")), points.get(0).get("prerequisites"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void legacyDatabaseGainsClaimColumnsWithoutDataLoss() throws Exception {
        Path dir = Files.createTempDirectory("zhiyu-legacy-threads");
        Path db = dir.resolve("zhiyu.db3");
        try (Connection conn = DriverManager.getConnection("jdbc:sqlite:" + db); Statement st = conn.createStatement()) {
            st.execute("CREATE TABLE threads (id TEXT PRIMARY KEY, title TEXT NOT NULL, "
                    + "note TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL DEFAULT 0, "
                    + "updated INTEGER NOT NULL DEFAULT 0, position INTEGER NOT NULL DEFAULT 0)");
            st.execute("CREATE TABLE thread_fragments (thread_id TEXT NOT NULL, fragment_id TEXT NOT NULL, "
                    + "position INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (thread_id, fragment_id))");
            st.execute("INSERT INTO threads(id,title,created,updated,position) VALUES('t1','旧线索',1,1,0)");
            st.execute("INSERT INTO thread_fragments(thread_id,fragment_id,position) VALUES('t1','f1',0)");
        }
        Store store = new Store(db);
        Map<String, Object> workspace = store.workspace();
        List<Map<String, Object>> threads = (List<Map<String, Object>>) workspace.get("threads");
        assertEquals(1, threads.size());
        assertEquals("旧线索", threads.get(0).get("title"));
        assertEquals("", threads.get(0).get("claim"));
        assertEquals(List.of(), threads.get(0).get("open"));
        assertEquals(List.of("f1"), threads.get(0).get("fragmentIds"));
        List<Map<String, Object>> members = (List<Map<String, Object>>) threads.get(0).get("members");
        assertEquals("", members.get(0).get("role"));
        assertEquals("", members.get(0).get("why"));
        try (Connection conn = DriverManager.getConnection("jdbc:sqlite:" + db);
             ResultSet rs = conn.createStatement().executeQuery("PRAGMA table_info(threads)")) {
            boolean hasClaim = false;
            while (rs.next()) {
                hasClaim |= "claim".equals(rs.getString("name"));
            }
            assertTrue(hasClaim, "启动后 threads 应已补上 claim 列");
        }
    }
}
