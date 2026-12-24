package com.zhiyu.store;

import com.zhiyu.Problem;
import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/** Source-anchored fragments and cross-course threads. */
class FragmentThreadTest {

    private static Map<String, Object> m(Object... kv) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            out.put((String) kv[i], kv[i + 1]);
        }
        return out;
    }

    private static Store makeStore() throws Exception {
        Path dir = Files.createTempDirectory("zhiyu-fragment");
        return new Store(dir.resolve("zhiyu.db3"));
    }

    private static String courseWithSource(Store store, String name, String sourceText) {
        String cid = (String) store.createCourse(m("name", name, "cover", 1, "exam", "2026-12-30",
                "goal", 80, "minutes", 30)).get("id");
        store.addSource(cid, m("source", m("id", "s1", "name", "笔记.md", "type", "notes",
                        "pages", List.of(m("label", "第 1 页", "text", sourceText))),
                "cards", List.of(), "sourceOnly", true));
        return cid;
    }

    @Test
    @SuppressWarnings("unchecked")
    void fragmentsRequireAnchoredTextAndRoundTripInBackup() throws Exception {
        Store store = makeStore();
        String text = "机会成本是被放弃的最佳替代方案的价值。沉没成本是已经产生且无法收回的成本。";
        String quote = "机会成本是被放弃的最佳替代方案的价值。";
        String cid = courseWithSource(store, "经济学", text);
        Map<String, Object> fragment = store.addFragment(m("courseId", cid, "sourceId", "s1",
                "page", 0, "quote", quote, "start", 0, "end", quote.length(), "note", "第一遍"));
        String fid = (String) fragment.get("id");
        assertEquals(0, ((Number) fragment.get("start")).intValue());
        assertEquals(quote, fragment.get("quote"));
        assertEquals(List.of(), fragment.get("tags"));

        assertThrows(Problem.class, () -> store.addFragment(m("courseId", cid, "sourceId", "s1",
                "page", 0, "quote", quote, "start", 0, "end", quote.length())));
        assertThrows(Problem.class, () -> store.addFragment(m("courseId", cid, "sourceId", "s1",
                "page", 0, "quote", "这句话不在原文中")));
        assertThrows(Problem.class, () -> store.addFragment(m("courseId", cid, "sourceId", "s1",
                "page", 1, "quote", quote)));

        Map<String, Object> second = store.addFragment(m("courseId", cid, "sourceId", "s1",
                "page", 0, "quote", "沉没成本是已经产生且无法收回的成本。", "tags", List.of("成本", "成本")));
        String fid2 = (String) second.get("id");
        assertEquals(List.of("成本"), second.get("tags"));
        assertEquals(text.indexOf("沉没成本"), ((Number) second.get("start")).intValue());

        Map<String, Object> edited = store.updateFragment(fid, m("note", "考前再看", "tags", List.of("重点")));
        assertEquals("考前再看", edited.get("note"));
        assertEquals(List.of("重点"), edited.get("tags"));
        assertThrows(Problem.class, () -> store.updateFragment("missing", m("note", "x")));

        Map<String, Object> thread = store.createThread(m("title", "成本的概念链",
                "note", "从机会到沉没", "fragmentIds", List.of(fid, fid2)));
        String tid = (String) thread.get("id");
        assertEquals(List.of(fid, fid2), thread.get("fragmentIds"));
        assertThrows(Problem.class, () -> store.createThread(m("title", "x",
                "fragmentIds", List.of("missing"))));

        Map<String, Object> updated = store.updateThread(tid, m("title", "成本线索",
                "fragmentIds", List.of(fid2, fid)));
        assertEquals("成本线索", updated.get("title"));
        assertEquals(List.of(fid2, fid), updated.get("fragmentIds"));

        Map<String, Object> ws = store.workspace();
        assertEquals(2, ((List<Object>) ws.get("fragments")).size());
        assertEquals(1, ((List<Object>) ws.get("threads")).size());

        Map<String, Object> backup = store.exportBackup();
        Map<String, Object> data = (Map<String, Object>) backup.get("data");
        assertEquals(2, ((List<Object>) data.get("fragments")).size());
        Store restored = makeStore();
        restored.importBackup((Map<String, Object>) Json.parse(Json.dumps(backup)));
        assertEquals(backup, restored.exportBackup());

        assertTrue(store.deleteFragment(fid));
        Map<String, Object> afterDelete = store.workspace();
        Map<String, Object> remainingThread = ((List<Map<String, Object>>) afterDelete.get("threads")).get(0);
        assertEquals(List.of(fid2), remainingThread.get("fragmentIds"));
        assertTrue(store.deleteThread(tid));
        assertFalse(store.workspace().containsKey("threads"));
        assertTrue(store.deleteCourse(cid));
        assertFalse(store.workspace().containsKey("fragments"));
    }

    @Test
    void crossCourseThreadKeepsCourseCascadeConsistent() throws Exception {
        Store store = makeStore();
        String a = courseWithSource(store, "课程甲", "机会成本是被放弃的最佳替代方案的价值。");
        String b = courseWithSource(store, "课程乙", "沉没成本是已经产生且无法收回的成本。");
        String fa = (String) store.addFragment(m("courseId", a, "sourceId", "s1", "page", 0,
                "quote", "机会成本是被放弃的最佳替代方案的价值。")).get("id");
        String fb = (String) store.addFragment(m("courseId", b, "sourceId", "s1", "page", 0,
                "quote", "沉没成本是已经产生且无法收回的成本。")).get("id");
        String tid = (String) store.createThread(m("title", "两门课的成本", "fragmentIds", List.of(fa, fb))).get("id");
        assertTrue(store.deleteCourse(a));
        Map<String, Object> ws = store.workspace();
        assertFalse(ws.containsKey("fragments") && ((List<?>) ws.get("fragments")).stream()
                .anyMatch(f -> a.equals(((Map<?, ?>) f).get("courseId"))));
        Map<String, Object> thread = ((List<Map<String, Object>>) ws.get("threads")).stream()
                .filter(t -> tid.equals(t.get("id"))).findFirst().orElseThrow();
        assertEquals(List.of(fb), thread.get("fragmentIds"));
    }
}
