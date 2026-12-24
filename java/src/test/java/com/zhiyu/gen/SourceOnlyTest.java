package com.zhiyu.gen;

import com.zhiyu.Problem;
import com.zhiyu.store.Store;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class SourceOnlyTest {
    @TempDir Path directory;
    Store store;

    @BeforeEach
    void setup() {
        store = new Store(directory.resolve("course.db3"));
        store.createCourse(Map.of("name", "经济学", "id", "c1"));
    }

    private static Map<String, Object> source(String id, String text) {
        return Map.of("id", id, "type", "notes", "name", id + ".txt",
                "pages", List.of(Map.of("label", "第 1 页", "text", text)));
    }

    private static Map<String, Object> raw(String id, String text) {
        return Map.of("source", source(id, text), "cards", List.of(), "sourceOnly", true);
    }

    @Test
    void onlyAnExplicitEmptyCardArrayCanDeferGeneration() {
        Map<String, Object> source = source("s1", "课堂摘记");
        assertThrows(Problem.class, () -> store.addSource("c1", Map.of("source", source, "cards", List.of())));
        assertThrows(Problem.class, () -> store.addSource("c1", Map.of("source", source, "sourceOnly", true)));
        assertThrows(Problem.class, () -> store.addSource("c1", Map.of("source", source, "sourceOnly", true,
                "cards", List.of(Map.of("quote", "无效考点")))));
        for (String text : List.of(" \n\u00a0\u3000\u200b", "\ufffd", "x\0y")) {
            assertThrows(Problem.class, () -> store.addSource("c1", raw("s1", text)));
        }
        assertEquals(List.of(), store.courseWorkspace("c1").get("sources"));
    }

    @Test
    void retainsPagesAndRejectsRenamedCopiesWithinOneCourse() {
        String text = "  课堂 \n 记录 \n";
        Map<String, Object> result = store.addSource("c1", raw("s1", text));
        assertEquals(0, result.get("added"));
        assertEquals(List.of(), result.get("pointIds"));
        assertThrows(Problem.class, () -> store.addSource("c1", raw("s1", "另一段内容")));
        assertThrows(Problem.class, () -> store.addSource("c1", raw("s2", "课堂 记录")));
        store.createCourse(Map.of("name", "其他课程", "id", "c2"));
        store.addSource("c2", raw("s2", "课堂 记录"));
        Store restored = new Store(directory.resolve("restored.db3"));
        restored.importBackup(store.exportBackup());
        assertEquals(List.of(source("s1", text)), restored.courseWorkspace("c1").get("sources"));
        assertEquals(List.of(), restored.courseWorkspace("c1").get("points"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void existingGeneratorCanStartFromAnEmptyPointList() throws Exception {
        store.addSource("c1", raw("s1", JobExecutionTest.PAGE_ONE));
        assertEquals(List.of(), store.courseWorkspace("c1").get("points"));
        // Reuse the in-process fixture for the three model stages, without network access.
        JobExecutionTest fixture = new JobExecutionTest();
        fixture.store = store;
        Generator generator = new Generator(store, fixture.standardProvider(new ArrayList<>(), null));
        String jobId = (String) generator.createJob("c1").get("id");
        assertEquals("done", fixture.waitDone(jobId, 15).get("status"));
        List<Map<String, Object>> points = (List<Map<String, Object>>) store.courseWorkspace("c1").get("points");
        assertEquals(1, points.size());
        assertEquals("ai", points.get(0).get("origin"));
        assertEquals("s1", points.get(0).get("sourceId"));
        assertEquals(JobExecutionTest.QUOTE, points.get(0).get("quote"));
    }
}
