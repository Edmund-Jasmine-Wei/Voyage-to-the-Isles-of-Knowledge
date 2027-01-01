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
    static final Semaphore AI_SLOTS = new Semaphore(2);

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

    /**
     * 学习助手流式回答：与 /api/ai 同一校验与限额，但应答为 SSE（每事件一行 data: {...}）。
     * 开始流式前的失败（未配置 503、请求体不合法 400、上游非 200）仍按普通 JSON 错误返回；
     * 流开始后只发 delta/done 或 delta/error，绝不把半截回答当完成。
     */
    @PostMapping("/api/ai/stream")
    public void aiStream(HttpServletRequest request, HttpServletResponse response) throws IOException {
        if (!AI_SLOTS.tryAcquire()) {
            throw new Problem("当前任务较多，请稍后再试。", 429);
        }
        try {
            ai.stream(Req.jsonValue(request, MIB), new SseListener(request, response));
        } finally {
            AI_SLOTS.release();
        }
    }

    /** SSE 写出器：open() 先落头并 flush，之后每个事件立即 flush 才能逐段到达浏览器。 */
    private static final class SseListener implements AiProxy.StreamListener {
        private final HttpServletRequest request;
        private final HttpServletResponse response;
        private java.io.OutputStream out;

        SseListener(HttpServletRequest request, HttpServletResponse response) {
            this.request = request;
            this.response = response;
        }

        @Override
        public void open() throws IOException {
            response.setStatus(200);
            response.setContentType("text/event-stream; charset=utf-8");
            response.setCharacterEncoding("UTF-8");
            response.setHeader("Cache-Control", "no-store");
            // 反向代理默认会攒满缓冲再回：显式关闭，增量文字才能及时可见。
            response.setHeader("X-Accel-Buffering", "no");
            out = response.getOutputStream();
            out.flush();
        }

        private void send(Map<String, Object> event) throws IOException {
            out.write(("data: " + Json.dumps(event) + "\n\n").getBytes(StandardCharsets.UTF_8));
            out.flush();
        }

        @Override
        public void delta(String text) throws IOException {
            send(Map.of("delta", text));
        }

        @Override
        public void done() throws IOException {
            send(Map.of("done", true));
        }

        @Override
        public void error(String message) throws IOException {
            send(Map.of("error", ApiMessages.localize(request, message)));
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
