package com.zhiyu;

import com.zhiyu.store.Json;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 配额对默认（本机单用户）模式零影响（user-storage-quota 任务 1.3）：
 * 这里把 zhiyu.user-quota-mb 配成 1MB（远小于用例写入的体量），而默认模式没有登录态、
 * {@code Current.uid()==null}，四个写入门与大答辩体必须全部照常放行——“自己的电脑自己管”。
 * 空串 env 不炸站的验证在 {@code com.zhiyu.web.QuotaBlankEnvTest}（需真起一个 context）。
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class QuotaDefaultModeTest {

    @LocalServerPort
    int port;

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry registry) throws Exception {
        Path publicDir = Files.createTempDirectory("zhiyu-qdefault-public");
        Files.writeString(publicDir.resolve("index.html"), "OK");
        Path dataDir = Files.createTempDirectory("zhiyu-qdefault-data");
        registry.add("zhiyu.public", publicDir::toString);
        registry.add("zhiyu.data-dir", dataDir::toString);
        registry.add("zhiyu.user-quota-mb", () -> "1");
    }

    record Resp(int status, String text) {
    }

    private Resp send(String method, String path, Object body) throws Exception {
        HttpClient client = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(Duration.ofSeconds(10)).build();
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(Duration.ofSeconds(60));
        if (body == null) {
            if (method.equals("GET")) {
                builder.GET();
            } else {
                builder.method(method, HttpRequest.BodyPublishers.noBody());
            }
        } else {
            builder.method(method, HttpRequest.BodyPublishers.ofByteArray(
                    PyJson.dumps(body).getBytes(StandardCharsets.UTF_8)));
            builder.header("Content-Type", "application/json");
        }
        HttpResponse<byte[]> response = client.send(builder.build(), HttpResponse.BodyHandlers.ofByteArray());
        return new Resp(response.statusCode(), new String(response.body(), StandardCharsets.UTF_8));
    }

    private static Map<String, Object> map(Object... kv) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            out.put((String) kv[i], kv[i + 1]);
        }
        return out;
    }

    @Test
    @SuppressWarnings("unchecked")
    void defaultModeBigWritesStayUnrestrictedEvenPastTheNumber() throws Exception {
        Resp created = send("POST", "/api/courses", map("name", "本机大课", "cover", 1,
                "exam", "2026-12-30", "goal", 80, "minutes", 30));
        assertEquals(200, created.status(), created.text());
        Map<String, Object> course = (Map<String, Object>) Json.parse(created.text());
        String cid = (String) course.get("id");

        // 约 2MB 的资料正文：若配额在本机模式误生效，这里会 403
        String big = "舟".repeat(700_000);
        Resp added = send("POST", "/api/courses/" + cid + "/sources", map("source",
                map("id", "s-big", "name", "本机大资料", "type", "notes",
                        "pages", List.of(map("label", "p1", "text", big))),
                "sourceOnly", true, "cards", List.of()));
        assertEquals(200, added.status(), added.text());
        assertTrue(added.text().contains("s-big"));

        // debates 的 32KB 字节帽只属账户模式：默认模式原样放行（行为逐字节不变）
        Resp thread = send("POST", "/api/threads", map("title", "本机线索"));
        assertEquals(200, thread.status(), thread.text());
        Map<String, Object> t = (Map<String, Object>) Json.parse(thread.text());
        Resp debate = send("POST", "/api/threads/" + t.get("id") + "/debates", map("rounds",
                List.of(map("junk", "潮".repeat(60_000))), "outcome", "休庭待考"));
        assertEquals(200, debate.status(), debate.text());

        // 库已远超 1MB 的“配额”，备份导入在本机模式仍照收（配额直通）——直接回灌自家备份
        Resp backup = send("GET", "/api/backup", null);
        assertEquals(200, backup.status(), backup.text());
        Map<String, Object> payload = (Map<String, Object>) Json.parse(backup.text());
        Resp imported = send("POST", "/api/backup/import", payload);
        assertEquals(200, imported.status(), imported.text());

        // 迁移入口同样直通：已有课程 → 409（不是 403），说明本机模式压根没做配额检查
        Resp migrated = send("POST", "/api/migrate", map("version", 1, "name", "x",
                "courses", List.of()));
        assertEquals(409, migrated.status(), migrated.text());
    }
}
