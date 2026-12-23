package com.zhiyu.store;

import com.zhiyu.Problem;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Port of store.py's whitelist validators. Every failure is a 400 Problem with
 * the same Chinese message the python server produced.
 */
public final class Check {

    public static final List<String> SOURCE_TYPES = List.of("notes", "slides", "focus", "exam");
    public static final List<String> ORIGINS = List.of("local", "ai");
    public static final List<String> QUESTION_TYPES =
            List.of("single", "multi", "judge", "fill", "term", "short", "essay", "calc");
    public static final List<String> PRACTICE_MODES =
            List.of("mix", "blank", "flash", "wrong", "single", "mock", "today", "type");
    public static final int SAMPLE_COUNT = 3;
    public static final int MAX_TEXT = 16384;
    public static final List<String> V1_FIELDS =
            List.of("title", "section", "reason", "body", "question", "answer", "blank", "key", "quote");

    private static final Pattern ID_PATTERN = Pattern.compile("[a-zA-Z0-9_-]{1,96}");
    private static final Pattern DATE_PATTERN = Pattern.compile("\\d{4}-\\d{2}-\\d{2}");
    private static final Set<String> OBJ_KEYS = Set.of("constructor", "hasOwnProperty", "isPrototypeOf",
            "propertyIsEnumerable", "toLocaleString", "toString", "valueOf", "__defineGetter__",
            "__defineSetter__", "__lookupGetter__", "__lookupSetter__", "__proto__");

    private Check() {
    }

    public static void check(boolean cond, String msg) {
        if (!cond) {
            throw new Problem(msg);
        }
    }

    public static void check(boolean cond) {
        check(cond, "文件内容不完整或格式有误。");
    }

    public static Map<String, Object> record(Object value, String msg) {
        check(value instanceof Map, msg);
        @SuppressWarnings("unchecked")
        Map<String, Object> out = (Map<String, Object>) value;
        return out;
    }

    public static Map<String, Object> record(Object value) {
        return record(value, "文件内容不完整或格式有误。");
    }

    public static List<Object> array(Object value, int max, int min, String msg) {
        check(value instanceof List, msg);
        List<?> list = (List<?>) value;
        check(list.size() >= min && list.size() <= max, msg);
        @SuppressWarnings("unchecked")
        List<Object> out = (List<Object>) list;
        return out;
    }

    public static List<Object> array(Object value, int max, int min) {
        return array(value, max, min, "文件内容不完整或格式有误。");
    }

    public static List<Object> array(Object value, int max) {
        return array(value, max, 0, "文件内容不完整或格式有误。");
    }

    public static String text(Object value, int max, boolean optional, String msg) {
        check(value instanceof String s && s.length() <= max && (optional || !s.trim().isEmpty()), msg);
        return (String) value;
    }

    public static String text(Object value, int max, String msg) {
        return text(value, max, false, msg);
    }

    public static String text(Object value, int max, boolean optional) {
        return text(value, max, optional, "文件内容不完整或格式有误。");
    }

    public static String text(Object value, int max) {
        return text(value, max, false, "文件内容不完整或格式有误。");
    }

    public static String text(Object value) {
        return text(value, MAX_TEXT, false, "文件内容不完整或格式有误。");
    }

    public static long num(Object value, long low, long high, String msg) {
        check((value instanceof Integer || value instanceof Long) && !(value instanceof Boolean), msg);
        long out = ((Number) value).longValue();
        check(out >= low && out <= high, msg);
        return out;
    }

    public static long num(Object value, long low, long high) {
        return num(value, low, high, "文件内容不完整或格式有误。");
    }

    public static long num(Object value) {
        return num(value, 0, Long.MAX_VALUE, "文件内容不完整或格式有误。");
    }

    public static boolean flag(Object value) {
        check(value instanceof Boolean, "文件内容不完整或格式有误。");
        return (Boolean) value;
    }

    public static String named(Object value, List<String> catalog) {
        check(value instanceof String s && catalog.contains(s));
        return (String) value;
    }

    public static boolean validDate(String value) {
        if (value == null || DATE_PATTERN.matcher(value).matches()) {
            if (value == null) {
                return false;
            }
            try {
                return LocalDate.parse(value).toString().equals(value);
            } catch (DateTimeParseException e) {
                return false;
            }
        }
        return false;
    }

    public static String day(Object value) {
        check(value instanceof String s && validDate(s), "文件中的日期无效。");
        return (String) value;
    }

    public static String id(Object value, Set<String> seen) {
        boolean ok = value instanceof String s && ID_PATTERN.matcher(s).matches()
                && !OBJ_KEYS.contains(s) && !s.equals("all");
        check(ok, "文件包含无效或重复的编号。");
        if (seen != null) {
            check(seen.add((String) value), "文件包含无效或重复的编号。");
        }
        return (String) value;
    }

    public static String id(Object value) {
        return id(value, null);
    }

    public static int intOf(Object value) {
        return ((Number) value).intValue();
    }
}
