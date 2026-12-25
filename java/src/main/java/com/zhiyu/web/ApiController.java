package com.zhiyu.web;

import com.zhiyu.Problem;
import com.zhiyu.ai.AiProxy;
import com.zhiyu.parse.ParseService;
import com.zhiyu.store.Json;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.Semaphore;

/** Port of the POST half of LocalHandler: /api/parse and /api/ai with python slot limits. */
@RestController
public class ApiController {

    private static final long MIB = ParseService.MIB;
    private static final Semaphore PARSE_SLOTS = new Semaphore(2);
    private static final Semaphore AI_SLOTS = new Semaphore(2);

    private final AiProxy ai;

    public ApiController(AiProxy ai) {
        this.ai = ai;
    }

    @PostMapping("/api/parse")
    public void parse(HttpServletRequest request, HttpServletResponse response) throws IOException {
        if (!PARSE_SLOTS.tryAcquire()) {
            throw new Problem("当前任务较多，请稍后再试。", 429);
        }
        try {
            String name = request.getParameter("name");
            if (name == null || name.isBlank()) {
                throw new Problem("请提供文件名。");
            }
            byte[] data = Req.body(request, "application/octet-stream", ParseService.maxUpload);
            write(response, request, ParseService.parseMaterial(name, data));
        } finally {
            PARSE_SLOTS.release();
        }
    }

    @PostMapping("/api/ai")
    public void ai(HttpServletRequest request, HttpServletResponse response) throws IOException {
        if (!AI_SLOTS.tryAcquire()) {
            throw new Problem("当前任务较多，请稍后再试。", 429);
        }
        try {
            write(response, request, ai.complete(Req.jsonValue(request, MIB)));
        } finally {
            AI_SLOTS.release();
        }
    }

    static void write(HttpServletResponse response, HttpServletRequest request, Object body) throws IOException {
        byte[] payload = Json.dumps(body).getBytes(StandardCharsets.UTF_8);
        response.setStatus(200);
        response.setContentType("application/json; charset=utf-8");
        response.setHeader("Content-Length", String.valueOf(payload.length));
        if (!"HEAD".equalsIgnoreCase(request.getMethod())) {
            response.getOutputStream().write(payload);
        }
    }

    /**
     * 可条件复用的 JSON 写出：对最终响应字节算强 ETag（{@link Etag}，与静态文件同一算法），
     * If-None-Match 命中就回 304 空正文，只省正文传输、不省回源校验。
     * 供资料原文路由使用；其余接口继续走不缓存的 {@link #write}。
     */
    static void writeRevalidatable(HttpServletResponse response, HttpServletRequest request, Object body)
            throws IOException {
        byte[] payload = Json.dumps(body).getBytes(StandardCharsets.UTF_8);
        String etag = Etag.of(payload);
        response.setContentType("application/json; charset=utf-8");
        response.setHeader("ETag", etag);
        if (etag.equals(request.getHeader("If-None-Match"))) {
            response.setStatus(HttpServletResponse.SC_NOT_MODIFIED);
            return;
        }
        response.setStatus(200);
        response.setHeader("Content-Length", String.valueOf(payload.length));
        if (!"HEAD".equalsIgnoreCase(request.getMethod())) {
            response.getOutputStream().write(payload);
        }
    }
}
