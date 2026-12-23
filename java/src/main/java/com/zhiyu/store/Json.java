package com.zhiyu.store;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhiyu.Problem;

import java.util.List;
import java.util.Map;

/** JSON text helpers: Jackson for tolerant reading, PyJson for byte-identical writing. */
public final class Json {

    private static final ObjectMapper MAPPER = new ObjectMapper();

    private Json() {
    }

    /** Parses JSON text into LinkedHashMap/ArrayList/String/Integer|Long/Double/Boolean/null trees. */
    public static Object parse(String text) {
        try {
            return MAPPER.readValue(text, Object.class);
        } catch (JsonProcessingException e) {
            throw new Problem("请求格式不正确，请检查文件名或 JSON 内容。");
        }
    }

    @SuppressWarnings("unchecked")
    public static Map<String, Object> parseObject(String text) {
        Object value = parse(text);
        return value instanceof Map ? (Map<String, Object>) value : null;
    }

    public static String dumps(Object value) {
        return com.zhiyu.PyJson.dumps(value);
    }

    /** Python store._decoded: parse only when the shape matches, else the given default. */
    @SuppressWarnings("unchecked")
    public static <T> T decoded(Object raw, T fallback) {
        if (!(raw instanceof String text)) {
            return fallback;
        }
        try {
            Object value = MAPPER.readValue(text, Object.class);
            if (fallback instanceof Map && value instanceof Map) {
                return (T) value;
            }
            if (fallback instanceof List && value instanceof List) {
                return (T) value;
            }
            if (fallback instanceof String && value instanceof String) {
                return (T) value;
            }
        } catch (Exception ignored) {
            // fall through
        }
        return fallback;
    }
}
