package com.zhiyu;

import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;

class PyJsonTest {

    private static Map<String, Object> map(Object... kv) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            out.put((String) kv[i], kv[i + 1]);
        }
        return out;
    }

    @Test
    void defaultSeparatorsAndOrder() {
        assertEquals("{\"a\": 1, \"b\": [true, null, \"中\"]}",
                PyJson.dumps(map("a", 1, "b", java.util.Arrays.asList(true, null, "中"))));
        assertEquals("[\"a\", \"b\"]", PyJson.dumps(List.of("a", "b")));
        assertEquals("{}", PyJson.dumps(map()));
        assertEquals("[]", PyJson.dumps(List.of()));
    }

    @Test
    void escapingMatchesPythonDumps() {
        assertEquals("\"a/b\"", PyJson.dumps("a/b"));                 // slash not escaped
        assertEquals("\"a\\\"b\\\\c\\nd\\te\"", PyJson.dumps("a\"b\\c\nd\te"));
        assertEquals("\"\\u0001\"", PyJson.dumps("\u0001"));    // control -> backslash-u escape
        assertEquals("\"\\b\\f\"", PyJson.dumps("\b\f"));
        assertEquals("1", PyJson.dumps(1));
        assertEquals("true, false", PyJson.dumps(List.of(true, false))
                .replace("[", "").replace("]", ""));
    }
}
