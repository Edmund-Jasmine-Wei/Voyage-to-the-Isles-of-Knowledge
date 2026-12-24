package com.zhiyu.gen;

import com.zhiyu.Problem;
import com.zhiyu.store.Json;
import com.zhiyu.store.Store;
import org.junit.jupiter.api.BeforeEach;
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
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

/** Port of tests/test_generator.py JobExecution. */
class JobExecutionTest {

    static final String PAGE_ONE = ParityFixturesTest.PAGE_ONE;
    static final String PAGE_TWO = ParityFixturesTest.PAGE_TWO;
    static final String QUOTE = ParityFixturesTest.QUOTE;

    Store store;

    @BeforeEach
    void setUp() throws Exception {
        Path dir = Files.createTempDirectory("zhiyu-gen");
        store = new Store(dir.resolve("gen.db3"));
        store.createCourse(map("name", "经济学", "id", "c1"));
        Map<String, Object> source = map("id", "s1", "name", "笔记.md", "type", "notes",
                "pages", List.of(
                        map("label", "第 1 页", "text", PAGE_ONE),
                        map("label", "第 2 页", "text", PAGE_TWO)));
        Map<String, Object> card = map("title", "机会成本", "section", "第一章", "reason", "重点标注",
                "body", QUOTE, "question", "什么是机会成本？", "answer", QUOTE,
                "blank", "机会成本是____的最佳替代方案的价值。", "key", "被放弃",
                "choices", List.of("被放弃", "已发生"), "quote", QUOTE, "sourceId", "s1", "page", 0,
                "priority", 3);
        store.addSource("c1", map("source", source, "cards", List.of(card)));
    }

    static Map<String, Object> map(Object... kv) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            out.put((String) kv[i], kv[i + 1]);
        }
        return out;
    }

    interface DetailOverride {
        Map<String, Object> apply(String chunkId, int detailCallIndex);
    }

    Generator.Provider standardProvider(List<String> calls, DetailOverride override) {
        return (system, prompt) -> {
            calls.add(system);
            Object payloadAny = Json.parse(splitPrompt(prompt));
            Map<String, Object> payload = (Map<String, Object>) payloadAny;
            if (system.equals(Pipeline.SUMMARIZE_SYSTEM)) {
                return com.zhiyu.PyJson.dumps(map("concepts",
                                List.of(map("name", "机会成本", "summary", "说明", "quote", QUOTE)),
                        "key_sentences", List.of(QUOTE), "exam_hints", List.of()));
            }
            if (system.equals(Pipeline.OUTLINE_SYSTEM)) {
                List<Map<String, Object>> summaries =
                        (List<Map<String, Object>>) payload.get("summaries");
                String chunkId = (String) summaries.get(0).get("chunk_id");
                return com.zhiyu.PyJson.dumps(map("chapters", List.of("第一章 成本"), "points", List.of(
                        map("key", "k1", "title", "机会成本", "chapter", "第一章 成本", "summary", "说明",
                                "importance", 4, "priority", 3, "reason", "资料标注重点",
                                "prerequisites", List.of(), "chunks", List.of(chunkId),
                                "quotes", List.of(map("chunk_id", chunkId, "quote", QUOTE))))));
            }
            if (system.equals(Pipeline.DETAIL_SYSTEM)) {
                List<Map<String, Object>> chunks = (List<Map<String, Object>>) payload.get("chunks");
                String chunkId = (String) chunks.get(0).get("chunk_id");
                int index = (int) calls.stream().filter(s -> s.equals(Pipeline.DETAIL_SYSTEM)).count();
                Map<String, Object> data = override != null
                        ? override.apply(chunkId, index)
                        : GeneratorUnitTest.detailData(chunkId, QUOTE);
                return com.zhiyu.PyJson.dumps(data);
            }
            throw new AssertionError("unexpected prompt");
        };
    }

    static String splitPrompt(String prompt) {
        int cut = prompt.indexOf("\n\n上一次输出");
        return cut < 0 ? prompt : prompt.substring(0, cut);
    }

    Map<String, Object> waitDone(String jobId, long timeoutSeconds) throws Exception {
        long deadline = System.currentTimeMillis() + timeoutSeconds * 1000;
        while (System.currentTimeMillis() < deadline) {
            Map<String, Object> job = store.getJob(jobId);
            if (job != null) {
                String status = (String) job.get("status");
                if (status.equals("done") || status.equals("failed") || status.equals("cancelled")) {
                    return job;
                }
            }
            Thread.sleep(15);
        }
        throw new AssertionError("job did not settle");
    }

    long cacheEntries() throws Exception {
        try (Connection conn = DriverManager.getConnection("jdbc:sqlite:" + store.getPath());
             Statement st = conn.createStatement();
             ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM cache_entries")) {
            rs.next();
            return rs.getLong(1);
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void mapCallsEachChunkOnceThenCacheHits() throws Exception {
        List<String> calls = new ArrayList<>();
        Generator generator = new Generator(store, standardProvider(calls, null));
        Map<String, Object> state = generator.createJob("c1");
        waitDone((String) state.get("id"), 15);
        state = generator.jobState((String) state.get("id"));
        assertEquals("done", state.get("status"), state.toString());
        List<Map<String, Object>> chunks = Pipeline.chunkPages("s1", List.of(
                map("label", "第 1 页", "text", PAGE_ONE), map("label", "第 2 页", "text", PAGE_TWO)));
        assertEquals(chunks.size(), calls.stream().filter(s -> s.equals(Pipeline.SUMMARIZE_SYSTEM)).count());
        assertEquals(1, calls.stream().filter(s -> s.equals(Pipeline.OUTLINE_SYSTEM)).count());
        assertEquals(1, calls.stream().filter(s -> s.equals(Pipeline.DETAIL_SYSTEM)).count());
        assertEquals(calls.size(), ((Number) state.get("modelCalls")).longValue());
        assertEquals(calls.size(), cacheEntries());

        List<String> callsTwo = new ArrayList<>(calls);
        Generator second = new Generator(store, standardProvider(callsTwo, null));
        Map<String, Object> state2 = second.createJob("c1");
        waitDone((String) state2.get("id"), 15);
        state2 = second.jobState((String) state2.get("id"));
        assertEquals("done", state2.get("status"));
        assertEquals(0, ((Number) state2.get("modelCalls")).longValue());
        assertEquals(calls.size(), callsTwo.size());
        assertEquals(true, state2.get("cached"));

        // new model -> cache miss -> regenerated, old AI content kept as a version
        List<String> callsThree = new ArrayList<>(calls);
        Generator third = new Generator(store, standardProvider(callsThree, null), "other-model", true);
        Map<String, Object> state3 = third.createJob("c1");
        waitDone((String) state3.get("id"), 15);
        assertEquals(calls.size() * 2, callsThree.size());
        assertEquals(true, third.jobState((String) state3.get("id")).get("hasPreviousVersion"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void retryOnceWithFeedbackThenSucceed() throws Exception {
        List<String> calls = new ArrayList<>();
        DetailOverride override = (chunkId, n) -> {
            Map<String, Object> data = GeneratorUnitTest.detailData(chunkId, QUOTE);
            if (n == 1) {
                ((Map<String, Object>) GeneratorUnitTest.questions(data).get(0)).put(
                        "quote", "第一次是改写过的摘录");
            }
            return data;
        };
        Generator generator = new Generator(store, standardProvider(calls, override));
        Map<String, Object> state = generator.createJob("c1");
        waitDone((String) state.get("id"), 15);
        state = generator.jobState((String) state.get("id"));
        assertEquals("done", state.get("status"));
        assertEquals(2, calls.stream().filter(s -> s.equals(Pipeline.DETAIL_SYSTEM)).count());
        Map<String, Object> detailStep = null;
        for (Map<String, Object> s : store.listSteps((String) state.get("id"))) {
            if ("detail".equals(s.get("kind"))) {
                detailStep = s;
            }
        }
        assertEquals(2, ((Number) detailStep.get("attempts")).longValue());
        Map<String, Object> result = (Map<String, Object>) Json.parse((String) detailStep.get("result_json"));
        assertEquals(8, ((List<Object>) result.get("questions")).size());
        assertFalse(result.containsKey("rejected"));
        Map<String, Object> course = store.courseWorkspace("c1");
        Map<String, Object> ai = (Map<String, Object>) ((List<Map<String, Object>>) course.get("points")).stream()
                .filter(p -> p.get("origin").equals("ai")).findFirst().orElseThrow();
        assertEquals(8, ((List<Object>) ai.get("questions")).size());
    }

    @Test
    @SuppressWarnings("unchecked")
    void retryExhaustedRecordsRejectedItems() throws Exception {
        List<String> calls = new ArrayList<>();
        DetailOverride override = (chunkId, n) -> {
            Map<String, Object> data = GeneratorUnitTest.detailData(chunkId, QUOTE);
            ((Map<String, Object>) GeneratorUnitTest.questions(data).get(0)).put("quote", "始终无效的摘录");
            return data;
        };
        Generator generator = new Generator(store, standardProvider(calls, override));
        Map<String, Object> state = generator.createJob("c1");
        waitDone((String) state.get("id"), 15);
        state = generator.jobState((String) state.get("id"));
        assertEquals("done", state.get("status"));
        assertEquals(2, calls.stream().filter(s -> s.equals(Pipeline.DETAIL_SYSTEM)).count());
        Map<String, Object> detailStep = null;
        for (Map<String, Object> s : store.listSteps((String) state.get("id"))) {
            if ("detail".equals(s.get("kind"))) {
                detailStep = s;
            }
        }
        Map<String, Object> result = (Map<String, Object>) Json.parse((String) detailStep.get("result_json"));
        assertEquals(1, ((List<Object>) result.get("rejected")).size());
        assertEquals("question",
                ((Map<String, Object>) ((List<Object>) result.get("rejected")).get(0)).get("kind"));
        assertEquals(1, ((Number) state.get("rejectedCount")).longValue());
        Map<String, Object> ai = (Map<String, Object>) ((List<Map<String, Object>>)
                store.courseWorkspace("c1").get("points")).stream()
                .filter(p -> p.get("origin").equals("ai")).findFirst().orElseThrow();
        assertEquals(7, ((List<Object>) ai.get("questions")).size());
    }

    @Test
    void fatalProviderErrorFailsImmediatelyWithMessage() throws Exception {
        List<String> calls = new ArrayList<>();
        Generator.Provider provider = (system, prompt) -> {
            calls.add(system);
            Problem fatal = new Problem("模型账户余额不足。", 502);
            fatal.fatal = true;
            throw fatal;
        };
        Generator generator = new Generator(store, provider);
        Map<String, Object> state = generator.createJob("c1");
        Map<String, Object> job = waitDone((String) state.get("id"), 15);
        assertEquals("failed", job.get("status"));
        assertEquals("模型账户余额不足。", job.get("error"));
        assertEquals(1, calls.size());
    }

    @Test
    void interruptedJobParksAsPausedWhenNoModelConfigured() throws Exception {
        List<String> calls = new ArrayList<>();
        Generator first = new Generator(store, standardProvider(calls, null));
        Map<String, Object> job = store.createJob("c1", "custom");
        store.addStep((String) job.get("id"), "summarize:chunk", "summarize", 0L, "");
        store.updateJob((String) job.get("id"), map("status", "running"));
        // restart without a model: the job must never stay "running"
        Generator offline = new Generator(store, standardProvider(calls, null), "custom", false);
        assertEquals(List.of(), offline.resume());
        Map<String, Object> parked = store.getJob((String) job.get("id"));
        assertEquals("paused", parked.get("status"));
        assertTrue(String.valueOf(parked.get("error")).contains("未接入模型"));
        Map<String, Object> state = offline.jobState((String) job.get("id"));
        assertEquals("paused", state.get("status"));
        // configuring a model and restarting revives it
        Generator back = new Generator(store, standardProvider(calls, null), "custom", true);
        assertEquals(List.of(job.get("id")), back.resume());
        String after = String.valueOf(store.getJob((String) job.get("id")).get("status"));
        assertTrue(List.of("pending", "running", "done").contains(after), after);
    }

    @Test
    @SuppressWarnings("unchecked")
    void interruptedJobResumesWithoutRedoingFinishedSteps() throws Exception {
        List<String> calls = new ArrayList<>();
        Generator first = new Generator(store, standardProvider(calls, null));
        Map<String, Object> job = store.createJob("c1", "custom");
        List<Map<String, Object>> chunks = Pipeline.chunkPages("s1", List.of(
                map("label", "第 1 页", "text", PAGE_ONE), map("label", "第 2 页", "text", PAGE_TWO)));
        for (int i = 0; i < chunks.size(); i++) {
            store.addStep((String) job.get("id"), "summarize:" + chunks.get(i).get("chunk_id"), "summarize",
                    (long) i, "");
        }
        store.addStep((String) job.get("id"), "outline", "outline", (long) chunks.size(), "");
        Map<String, Object> step = store.getStep((String) job.get("id"),
                "summarize:" + chunks.get(0).get("chunk_id"));
        store.updateStep((String) step.get("id"), map("status", "done", "result_json",
                map("concepts", List.of(), "key_sentences", List.of(), "exam_hints", List.of())));
        store.updateJob((String) job.get("id"), map("status", "running"));
        // a fresh "process" picks up the interrupted job
        Generator second = new Generator(store, standardProvider(calls, null));
        assertEquals(List.of(job.get("id")), second.resume());
        waitDone((String) job.get("id"), 15);
        Map<String, Object> state = second.jobState((String) job.get("id"));
        assertEquals("done", state.get("status"), state.toString());
        assertEquals(chunks.size() - 1,
                calls.stream().filter(s -> s.equals(Pipeline.SUMMARIZE_SYSTEM)).count());
        Map<String, Object> done = store.getStep((String) job.get("id"),
                "summarize:" + chunks.get(0).get("chunk_id"));
        assertEquals("done", done.get("status"));
        assertEquals(0, ((Number) done.get("attempts")).longValue());
        Map<String, Object> ai = (Map<String, Object>) ((List<Map<String, Object>>)
                store.courseWorkspace("c1").get("points")).stream()
                .filter(p -> p.get("origin").equals("ai")).findFirst().orElseThrow();
        assertEquals("机会成本", ai.get("title"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void cancelAndProgressFields() throws Exception {
        List<String> calls = new ArrayList<>();
        Generator.Provider inner = standardProvider(calls, null);
        CountDownLatch gate = new CountDownLatch(1);
        CountDownLatch reached = new CountDownLatch(1);
        AtomicInteger seen = new AtomicInteger();
        Generator.Provider provider = (system, prompt) -> {
            if (seen.incrementAndGet() == 2) {
                reached.countDown();
                assertTrue(gate.await(5, TimeUnit.SECONDS));
            }
            return inner.complete(system, prompt);
        };
        Generator generator = new Generator(store, provider);
        Map<String, Object> state = generator.createJob("c1");
        assertTrue(reached.await(5, TimeUnit.SECONDS), "provider was never called twice");
        Map<String, Object> running = generator.jobState((String) state.get("id"));
        assertEquals("running", running.get("status"));
        assertEquals("summarize", running.get("currentStep"));
        assertTrue(((String) running.get("currentLabel")).contains("资料片段"));
        assertEquals(3, ((Number) running.get("totalSteps")).intValue());
        assertEquals(1, ((Number) running.get("doneSteps")).intValue());
        Map<String, Object> cancelled = generator.cancel((String) state.get("id"));
        assertEquals("cancelled", cancelled.get("status"));
        gate.countDown();
        Thread.sleep(200);
        Map<String, Object> finalState = generator.jobState((String) state.get("id"));
        assertEquals("cancelled", finalState.get("status"));
        assertTrue(((Number) finalState.get("doneSteps")).intValue()
                < ((Number) finalState.get("totalSteps")).intValue());
        List<Map<String, Object>> points = (List<Map<String, Object>>) store.courseWorkspace("c1").get("points");
        assertEquals(List.of("local"), points.stream().map(p -> (String) p.get("origin")).toList());
    }
}
