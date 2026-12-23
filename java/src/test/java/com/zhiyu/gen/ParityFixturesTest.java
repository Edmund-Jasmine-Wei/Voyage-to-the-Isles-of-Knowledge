package com.zhiyu.gen;

import com.zhiyu.store.Json;
import org.junit.jupiter.api.Test;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Byte-parity lock (task 3.2): the python generator.py wrote these fixtures via
 * scripts/dump_parity_fixtures.py; the Java constants, hash inputs and prompt
 * payloads must reproduce them exactly, so old cache rows stay valid after the
 * cutover. Fixtures survive the Python removal.
 */
class ParityFixturesTest {

    static final String PAGE_ONE = "机会成本是做出选择时所放弃的最佳替代方案的价值。它强调被放弃的选项中价值最高的一个。\n"
            + "沉没成本是已经发生且无法收回的成本，不应影响当前决策。";
    static final String PAGE_TWO = "边际成本是增加一单位产量所增加的总成本。";
    static final String QUOTE = "机会成本是做出选择时所放弃的最佳替代方案的价值。";
    static final String FOCUS_PAGE = "重点：需求价格弹性=需求量变化的百分比/价格变化的百分比。";
    static final String MODEL = "fake-study-model";

    private static Map<String, Object> load(String name) {
        try (InputStream in = ParityFixturesTest.class.getResourceAsStream("/parity/" + name)) {
            assertNotNull(in, "missing fixture " + name + "; run scripts/dump_parity_fixtures.py");
            String text = new String(in.readAllBytes(), StandardCharsets.UTF_8);
            Object parsed = Json.parse(text);
            assertTrue(parsed instanceof Map);
            @SuppressWarnings("unchecked")
            Map<String, Object> out = (Map<String, Object>) parsed;
            return out;
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    static List<Map<String, Object>> fixtureSources() {
        Map<String, Object> s1 = new LinkedHashMap<>();
        s1.put("id", "s1");
        s1.put("name", "笔记.md");
        s1.put("type", "notes");
        s1.put("pages", List.of(
                Map.of("label", "第 1 页", "text", PAGE_ONE),
                Map.of("label", "第 2 页", "text", PAGE_TWO)));
        Map<String, Object> s2 = new LinkedHashMap<>();
        s2.put("id", "s2");
        s2.put("name", "复习范围.pdf");
        s2.put("type", "focus");
        s2.put("pages", List.of(Map.of("label", "第 1 页", "text", FOCUS_PAGE)));
        List<Map<String, Object>> sources = new ArrayList<>();
        sources.add(s1);
        sources.add(s2);
        return sources;
    }

    @Test
    void constantsMatchPython() {
        Map<String, Object> constants = load("constants.json");
        assertEquals(constants.get("PROMPT_VERSION"), Pipeline.PROMPT_VERSION);
        assertEquals(constants.get("SUMMARIZE_SYSTEM"), Pipeline.SUMMARIZE_SYSTEM);
        assertEquals(constants.get("OUTLINE_SYSTEM"), Pipeline.OUTLINE_SYSTEM);
        assertEquals(constants.get("DETAIL_SYSTEM"), Pipeline.DETAIL_SYSTEM);
        assertEquals(((Number) constants.get("CHUNK_SIZE")).intValue(), Pipeline.CHUNK_SIZE);
        assertEquals(((Number) constants.get("CHUNK_OVERLAP")).intValue(), Pipeline.CHUNK_OVERLAP);
        assertEquals(((Number) constants.get("MATERIAL_LIMIT")).intValue(), Pipeline.MATERIAL_LIMIT);
    }

    @Test
    void hashesMatchPython() {
        Map<String, Object> fixture = load("hashes.json");
        String computed = Pipeline.contentHash(fixtureSources());
        assertEquals(fixture.get("content_hash"), computed);
        Map<String, Object> keys = (Map<String, Object>) fixture.get("cache_keys");
        List<Map<String, Object>> chunks = Pipeline.chunkPages("s1",
                (List<Map<String, Object>>) fixtureSources().get(0).get("pages"));
        assertEquals(keys.get("summarize:s1:0:0"),
                Pipeline.cacheKey("summarize", computed, MODEL, (String) chunks.get(0).get("chunk_id")));
        assertEquals(keys.get("summarize:" + chunks.get(chunks.size() - 1).get("chunk_id")),
                Pipeline.cacheKey("summarize", computed, MODEL,
                        (String) chunks.get(chunks.size() - 1).get("chunk_id")));
        assertEquals(keys.get("outline"), Pipeline.cacheKey("outline", computed, MODEL, "outline"));
        assertEquals(keys.get("detail_k1"), Pipeline.cacheKey("detail", computed, MODEL, "k1"));
    }

    @Test
    void promptPayloadsMatchPython() {
        Map<String, Object> fixture = load("prompt_payloads.json");
        List<Map<String, Object>> sources = fixtureSources();
        List<Map<String, Object>> chunks = Pipeline.chunkPages("s1",
                (List<Map<String, Object>>) sources.get(0).get("pages"));
        assertEquals(fixture.get("summarize"),
                Pipeline.summarizePrompt(chunks.get(0), sources.get(0)));

        List<Map<String, Object>> summaries = new ArrayList<>();
        for (Map<String, Object> chunk : chunks) {
            Map<String, Object> summary = new LinkedHashMap<>();
            summary.put("chunk_id", chunk.get("chunk_id"));
            summary.put("source", "笔记.md");
            summary.put("type", "notes");
            summary.put("page", chunk.get("label"));
            summary.put("summary", Json.parse("{\"concepts\": [{\"name\": \"机会成本\", \"summary\": \"说明\", "
                    + "\"quote\": \"" + QUOTE + "\"}], \"key_sentences\": [\"" + QUOTE + "\"], "
                    + "\"exam_hints\": []}"));
            summaries.add(summary);
        }
        assertEquals(fixture.get("outline"), Pipeline.outlinePrompt(summaries, sources));

        Map<String, Object> point = new LinkedHashMap<>();
        point.put("title", "机会成本");
        point.put("chapter", "第一章 成本");
        point.put("summary", "说明");
        point.put("importance", 4);
        point.put("priority", 3);
        point.put("reason", "资料标注重点");
        Map<String, Map<String, Object>> byId = new LinkedHashMap<>();
        for (Map<String, Object> s : sources) {
            byId.put((String) s.get("id"), s);
        }
        List<Map<String, Object>> material = Pipeline.trimMaterial(chunks, "机会成本", 1500);
        assertEquals(fixture.get("detail"), Pipeline.detailPrompt(point, material, byId));

        List<String> texts = new ArrayList<>();
        for (Map<String, Object> chunk : material) {
            texts.add((String) chunk.get("text"));
        }
        assertEquals(fixture.get("trim"), com.zhiyu.PyJson.dumps(texts));
    }
}
