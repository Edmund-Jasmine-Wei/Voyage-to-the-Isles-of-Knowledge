package com.zhiyu.ai;

import com.zhiyu.Problem;
import com.zhiyu.ZhiyuConfig;
import com.zhiyu.store.Json;
import org.springframework.stereotype.Component;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Port of AIConfig.complete(): OpenAI-compatible chat proxy. The key is only ever
 * placed in the Authorization header of the configured host; redirects are never
 * followed; upstream 401/402/403 mark the Problem fatal so the generator stops.
 *
 * <p>{@link #stream} reuses the same request shape with {@code stream:true} and
 * forwards upstream SSE deltas to a listener, so the tutor drawer can render the
 * answer incrementally. Upstream servers that ignore {@code stream:true} and
 * answer with one plain JSON body are still accepted (emitted as a single delta).</p>
 */
@Component
public class AiProxy {

    public interface ModelProvider {
        /** Returns {"text": reply}; throws Problem (possibly fatal) on any failure. */
        Map<String, Object> complete(Object request);
    }

    /**
     * 流式转发接收端：{@link #open()} 在上游已确认可流式返回后调用一次（此前失败仍可回 JSON 错误），
     * 之后只会走 delta/error/done 之一，且每个回调各自 flush 才能让浏览器逐段看到。
     */
    public interface StreamListener {
        void open() throws IOException;

        void delta(String text) throws IOException;

        void done() throws IOException;

        void error(String message) throws IOException;
    }

    private record StreamOutcome(long chars, boolean truncated, String error) {
    }

    private static final long RESPONSE_LIMIT = 4L * 1024 * 1024;

    /** Shared client keeps connection pooling across the generator's serial calls. */
    private static final HttpClient CLIENT = HttpClient.newBuilder()
            .followRedirects(HttpClient.Redirect.NEVER)
            .connectTimeout(Duration.ofSeconds(30))
            .build();

    private final ConfigHolder holder;

    public AiProxy(ConfigHolder holder) {
        this.holder = holder;
    }

    public Map<String, Object> complete(Object requestValue) {
        ZhiyuConfig config = holder.get();
        Map<String, Object> payload = buildPayload(requestValue, config, false);
        HttpResponse<InputStream> response = send(payload, config);
        try (InputStream in = response.body()) {
            if (response.statusCode() != 200) {
                throw httpProblem(response.statusCode());
            }
            byte[] raw = readLimited(in);
            try {
                Map<String, Object> parsed = parseReply(raw);
                Object choices = parsed.get("choices");
                if (!(choices instanceof List) || ((List<?>) choices).isEmpty()
                        || !(((List<?>) choices).get(0) instanceof Map)) {
                    throw new IllegalArgumentException();
                }
                Map<String, Object> choice = (Map<String, Object>) ((List<?>) choices).get(0);
                if ("length".equals(choice.get("finish_reason"))) {
                    throw new Problem("模型回复被截断，请减少材料或题目数量后重试。", 502);
                }
                Object messageNode = choice.get("message");
                if (!(messageNode instanceof Map)) {
                    throw new IllegalArgumentException();
                }
                Object text = ((Map<String, Object>) messageNode).get("content");
                if (!(text instanceof String str) || str.isBlank()) {
                    throw new Problem("模型没有返回有效文字，请重试。", 502);
                }
                return Map.of("text", str);
            } catch (Problem problem) {
                throw problem;
            } catch (RuntimeException e) {
                throw new Problem("模型回复格式不兼容，请检查服务是否支持 Chat Completions。", 502);
            }
        } catch (IOException e) {
            throw new Problem("模型回复格式不兼容，请检查服务是否支持 Chat Completions。", 502);
        }
    }

    /**
     * 流式完成：校验与 {@link #complete} 完全一致；上游非 200 / 未配置 / 连不上时照旧抛 Problem，
     * 由调用方回普通 JSON 错误。一旦 {@link StreamListener#open()} 被调用，本方法不再抛出任何异常，
     * 失败通过 error 事件告知客户端（半截回答绝不冒充完成）。
     */
    public void stream(Object requestValue, StreamListener listener) {
        ZhiyuConfig config = holder.get();
        Map<String, Object> payload = buildPayload(requestValue, config, true);
        HttpResponse<InputStream> response = send(payload, config);
        InputStream in = response.body();
        try {
            if (response.statusCode() != 200) {
                throw httpProblem(response.statusCode());
            }
            try {
                listener.open();
            } catch (IOException clientGone) {
                return;
            }
            String contentType = response.headers().firstValue("Content-Type").orElse("")
                    .toLowerCase(Locale.ROOT);
            boolean sse = contentType.contains("text/event-stream");
            StreamOutcome outcome;
            try {
                outcome = sse ? pumpSse(in, listener) : pumpJson(in, listener);
            } catch (IOException clientGone) {
                // 浏览器断开：停止读上游（try/finally 关闭连接），不再发任何事件
                return;
            } catch (RuntimeException unexpected) {
                outcome = new StreamOutcome(0, false, "服务处理失败，请稍后重试。");
            }
            String problem = outcome.error != null ? outcome.error
                    : outcome.truncated ? "模型回复被截断，请减少材料或题目数量后重试。"
                    : outcome.chars == 0 ? "模型没有返回有效文字，请重试。"
                    : null;
            try {
                if (problem != null) {
                    listener.error(problem);
                } else {
                    listener.done();
                }
            } catch (IOException clientGone) {
                // 完成/错误事件写不出去：客户端已断开，无需处理
            }
        } finally {
            try {
                in.close();
            } catch (IOException ignored) {
                // 关闭上游连接失败不影响响应
            }
        }
    }

    private Map<String, Object> buildPayload(Object requestValue, ZhiyuConfig config, boolean stream) {
        if (!(requestValue instanceof Map)) {
            throw new Problem("需要 system 和 prompt 两个文本字段。");
        }
        Map<String, Object> request = (Map<String, Object>) requestValue;
        if (!(request.get("system") instanceof String) || !(request.get("prompt") instanceof String)) {
            throw new Problem("需要 system 和 prompt 两个文本字段。");
        }
        String prompt = (String) request.get("prompt");
        if (prompt.isBlank()) {
            throw new Problem("请填写要发送的内容。");
        }
        if (!config.enabled) {
            throw new Problem("AI 服务未配置。请设置 ZHIYU_API_KEY 或检查 ZHIYU_BASE_URL 后重启。", 503);
        }
        Map<String, Object> message = new LinkedHashMap<>();
        message.put("role", "system");
        message.put("content", request.get("system"));
        Map<String, Object> user = new LinkedHashMap<>();
        user.put("role", "user");
        user.put("content", prompt);
        List<Object> messages = new ArrayList<>();
        messages.add(message);
        messages.add(user);
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("model", config.model);
        payload.put("stream", stream);
        payload.put("messages", messages);
        if ("api.deepseek.com".equals(config.host)) {
            Map<String, Object> thinking = new LinkedHashMap<>();
            thinking.put("type", "disabled");
            payload.put("thinking", thinking);
            payload.put("max_tokens", 16384);
        }
        return payload;
    }

    private HttpResponse<InputStream> send(Map<String, Object> payload, ZhiyuConfig config) {
        String scheme = config.https ? "https" : "http";
        int port = config.port == -1 ? (config.https ? 443 : 80) : config.port;
        URI uri = URI.create(scheme + "://" + config.host + ":" + port + config.path);
        HttpRequest.Builder builder = HttpRequest.newBuilder(uri)
                .timeout(Duration.ofSeconds(150))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(Json.dumps(payload), StandardCharsets.UTF_8));
        if (!config.key.isEmpty()) {
            builder.header("Authorization", "Bearer " + config.key);
        }
        try {
            return CLIENT.send(builder.build(), HttpResponse.BodyHandlers.ofInputStream());
        } catch (HttpTimeoutException e) {
            throw new Problem("模型响应超时，请缩小材料范围后重试。", 504);
        } catch (IOException e) {
            throw new Problem("无法连接模型服务，请检查地址、网络或本地模型状态。", 502);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new Problem("无法连接模型服务，请检查地址、网络或本地模型状态。", 502);
        }
    }

    private static Problem httpProblem(int status) {
        String message = switch (status) {
            case 401 -> "模型服务未接受密钥。";
            case 402 -> "模型账户余额不足。";
            case 403 -> "模型服务拒绝访问。";
            case 404 -> "请检查模型名称和服务地址。";
            case 429 -> "模型请求过于频繁，请稍后重试。";
            default -> "模型服务返回 HTTP " + status + "，请检查配置或稍后重试。";
        };
        Problem problem = new Problem(message, 502);
        problem.fatal = status == 401 || status == 402 || status == 403;
        return problem;
    }

    private static Map<String, Object> parseReply(byte[] raw) {
        Object parsedAny = Json.parse(new String(raw, StandardCharsets.UTF_8));
        if (!(parsedAny instanceof Map)) {
            throw new IllegalArgumentException();
        }
        return (Map<String, Object>) parsedAny;
    }

    /** 解析 OpenAI 兼容的 SSE 增量：只认 data: 行，[DONE] 结束，忽略注释与其他字段。 */
    private StreamOutcome pumpSse(InputStream in, StreamListener listener) throws IOException {
        BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8));
        long chars = 0;
        boolean truncated = false;
        while (true) {
            String line;
            try {
                line = reader.readLine();
            } catch (IOException e) {
                return new StreamOutcome(chars, false, "模型连接中断，请重试。");
            }
            if (line == null) {
                break;
            }
            if (!line.startsWith("data:")) {
                continue;
            }
            String data = line.substring(5).trim();
            if (data.isEmpty()) {
                continue;
            }
            if ("[DONE]".equals(data)) {
                break;
            }
            Map<String, Object> parsed;
            try {
                Object any = Json.parse(data);
                if (!(any instanceof Map)) {
                    continue;
                }
                parsed = (Map<String, Object>) any;
            } catch (Problem notJson) {
                continue;
            }
            if (parsed.get("error") != null) {
                return new StreamOutcome(chars, false, "模型服务返回错误，请稍后重试。");
            }
            Object choices = parsed.get("choices");
            if (!(choices instanceof List) || ((List<?>) choices).isEmpty()
                    || !(((List<?>) choices).get(0) instanceof Map)) {
                continue;
            }
            Map<String, Object> choice = (Map<String, Object>) ((List<?>) choices).get(0);
            if ("length".equals(choice.get("finish_reason"))) {
                truncated = true;
            }
            Object deltaNode = choice.get("delta");
            if (deltaNode instanceof Map) {
                Object content = ((Map<String, Object>) deltaNode).get("content");
                if (content instanceof String piece && !piece.isEmpty()) {
                    chars += piece.length();
                    if (chars > RESPONSE_LIMIT) {
                        return new StreamOutcome(chars, false, "模型回复过长，请缩小材料范围。");
                    }
                    // 下游写失败直接冒泡给 stream()：浏览器已断开，立即停止读上游
                    listener.delta(piece);
                }
            }
        }
        return new StreamOutcome(chars, truncated, null);
    }

    /** 兼容忽略 stream:true、直接回整段 JSON 的上游：按非流式解析后一次性作为一个 delta 发出。 */
    private StreamOutcome pumpJson(InputStream in, StreamListener listener) throws IOException {
        byte[] raw;
        try {
            raw = readLimited(in);
        } catch (Problem tooLong) {
            return new StreamOutcome(0, false, tooLong.getMessage());
        } catch (IOException e) {
            return new StreamOutcome(0, false, "模型连接中断，请重试。");
        }
        Map<String, Object> parsed;
        try {
            parsed = parseReply(raw);
        } catch (RuntimeException e) {
            return new StreamOutcome(0, false, "模型回复格式不兼容，请检查服务是否支持 Chat Completions。");
        }
        Object choices = parsed.get("choices");
        if (!(choices instanceof List) || ((List<?>) choices).isEmpty()
                || !(((List<?>) choices).get(0) instanceof Map)) {
            return new StreamOutcome(0, false, "模型回复格式不兼容，请检查服务是否支持 Chat Completions。");
        }
        Map<String, Object> choice = (Map<String, Object>) ((List<?>) choices).get(0);
        boolean truncated = "length".equals(choice.get("finish_reason"));
        Object text = null;
        if (choice.get("message") instanceof Map) {
            text = ((Map<String, Object>) choice.get("message")).get("content");
        }
        if (!(text instanceof String str) || str.isBlank()) {
            return new StreamOutcome(0, truncated, "模型没有返回有效文字，请重试。");
        }
        if (str.length() > RESPONSE_LIMIT) {
            return new StreamOutcome(0, false, "模型回复过长，请缩小材料范围。");
        }
        listener.delta(str);
        return new StreamOutcome(str.length(), truncated, null);
    }

    private static byte[] readLimited(InputStream in) throws IOException {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        byte[] chunk = new byte[8192];
        long total = 0;
        int read;
        while ((read = in.read(chunk)) != -1) {
            total += read;
            if (total > RESPONSE_LIMIT) {
                throw new Problem("模型回复过长，请缩小材料范围。", 502);
            }
            buffer.write(chunk, 0, read);
        }
        return buffer.toByteArray();
    }

    /** Adapter used by the generator stage (and tests inject their own fake). */
    @Component
    public static class ViaProxy implements ModelProvider {
        private final AiProxy proxy;

        public ViaProxy(AiProxy proxy) {
            this.proxy = proxy;
        }

        @Override
        public Map<String, Object> complete(Object request) {
            return proxy.complete(request);
        }
    }
}
