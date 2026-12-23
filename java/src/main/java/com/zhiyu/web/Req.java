package com.zhiyu.web;

import com.zhiyu.Problem;
import com.zhiyu.parse.ParseService;
import com.zhiyu.store.Json;
import jakarta.servlet.http.HttpServletRequest;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Collections;
import java.util.List;
import java.util.Map;

/** Port of LocalHandler.read_body + the JSON route guards. */
public final class Req {

    private Req() {
    }

    public static byte[] body(HttpServletRequest request, String expectedType, long limitBytes) {
        String contentType = request.getContentType();
        String primary = contentType == null ? "" : contentType.split(";")[0].trim().toLowerCase();
        if (!primary.equals(expectedType)) {
            throw new Problem("提交的数据格式不正确。", 415);
        }
        if (request.getHeader("Transfer-Encoding") != null) {
            throw new Problem("请求缺少有效的内容长度。", 411);
        }
        List<String> lengths = Collections.list(request.getHeaders("Content-Length"));
        if (lengths.size() != 1 || !lengths.get(0).matches("\\d{1,12}")) {
            throw new Problem("请求缺少有效的内容长度。", 411);
        }
        long size = Long.parseLong(lengths.get(0));
        if (size > limitBytes) {
            throw new Problem("本次提交不能超过 " + (limitBytes / ParseService.MIB) + " MiB。", 413);
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        long remaining = size;
        try {
            while (remaining > 0) {
                int read = request.getInputStream().read(buffer, 0, (int) Math.min(buffer.length, remaining));
                if (read < 0) {
                    break;
                }
                out.write(buffer, 0, read);
                remaining -= read;
            }
        } catch (IOException e) {
            throw new Problem("未收到完整内容，请重试。");
        }
        if (out.size() != size) {
            throw new Problem("未收到完整内容，请重试。");
        }
        return out.toByteArray();
    }

    /** Returns the parsed JSON value; invalid syntax mirrors python's dispatch ValueError. */
    public static Object jsonValue(HttpServletRequest request, long limitBytes) {
        byte[] raw = body(request, "application/json", limitBytes);
        return Json.parse(new String(raw, java.nio.charset.StandardCharsets.UTF_8));
    }

    public static Map<String, Object> jsonObject(HttpServletRequest request, long limitBytes) {
        Object value = jsonValue(request, limitBytes);
        if (!(value instanceof Map)) {
            throw new Problem("请求格式不正确。");
        }
        @SuppressWarnings("unchecked")
        Map<String, Object> out = (Map<String, Object>) value;
        return out;
    }
}
