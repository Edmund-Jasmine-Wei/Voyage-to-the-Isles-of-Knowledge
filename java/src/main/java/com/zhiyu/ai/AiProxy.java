package com.zhiyu.ai;

import com.zhiyu.Problem;
import com.zhiyu.ZhiyuConfig;
import com.zhiyu.store.Json;
import org.springframework.stereotype.Component;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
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
import java.util.Map;

/**
 * Port of AIConfig.complete(): OpenAI-compatible chat proxy. The key is only ever
 * placed in the Authorization header of the configured host; redirects are never
 * followed; upstream 401/402/403 mark the Problem fatal so the generator stops.
 */
@Component
public class AiProxy {

    public interface ModelProvider {
        /** Returns {"text": reply}; throws Problem (possibly fatal) on any failure. */
        Map<String, Object> complete(Object request);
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
        payload.put("stream", false);
        payload.put("messages", messages);
        if ("api.deepseek.com".equals(config.host)) {
            Map<String, Object> thinking = new LinkedHashMap<>();
            thinking.put("type", "disabled");
            payload.put("thinking", thinking);
            payload.put("max_tokens", 16384);
        }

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
        HttpResponse<InputStream> response;
        try {
            response = CLIENT.send(builder.build(), HttpResponse.BodyHandlers.ofInputStream());
        } catch (HttpTimeoutException e) {
            throw new Problem("模型响应超时，请缩小材料范围后重试。", 504);
        } catch (IOException e) {
            throw new Problem("无法连接模型服务，请检查地址、网络或本地模型状态。", 502);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new Problem("无法连接模型服务，请检查地址、网络或本地模型状态。", 502);
        }
        try (InputStream in = response.body()) {
            int status = response.statusCode();
            if (status != 200) {
                String errors = switch (status) {
                    case 401 -> "模型服务未接受密钥。";
                    case 402 -> "模型账户余额不足。";
                    case 403 -> "模型服务拒绝访问。";
                    case 404 -> "请检查模型名称和服务地址。";
                    case 429 -> "模型请求过于频繁，请稍后重试。";
                    default -> "模型服务返回 HTTP " + status + "，请检查配置或稍后重试。";
                };
                Problem problem = new Problem(errors, 502);
                problem.fatal = status == 401 || status == 402 || status == 403;
                throw problem;
            }
            byte[] raw = readLimited(in);
            Map<String, Object> parsed;
            try {
                Object parsedAny = Json.parse(new String(raw, StandardCharsets.UTF_8));
                if (!(parsedAny instanceof Map)) {
                    throw new IllegalArgumentException();
                }
                parsed = (Map<String, Object>) parsedAny;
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
