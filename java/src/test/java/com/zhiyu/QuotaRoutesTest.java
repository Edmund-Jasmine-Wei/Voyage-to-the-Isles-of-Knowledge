package com.zhiyu;

import com.zhiyu.accounts.Accounts;
import com.zhiyu.accounts.UserEnvs;
import com.zhiyu.store.Json;
import com.zhiyu.store.Store;
import org.junit.jupiter.api.BeforeEach;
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

/** 每用户存储配额（user-storage-quota）：三个大写入入口拦截、瘦身路径永远畅通、默认模式不受限。 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"zhiyu.user-quota-mb=1"})
class QuotaRoutesTest {

    @LocalServerPort
    int port;

    static Path dataDir;

    @Autowired
    com.zhiyu.web.AuthFilter authFilter;

    @Autowired
    UserEnvs envs;

    @Autowired
    Accounts accounts;

    @Autowired
    Store singletonStore;

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry registry) throws Exception {
        Path publicDir = Files.createTempDirectory("zhiyu-quota-public");
        Files.writeString(publicDir.resolve("index.html"), "OK");
        dataDir = Files.createTempDirectory("zhiyu-quota-data");
        registry.add("zhiyu.public", publicDir::toString);
        registry.add("zhiyu.data-dir", dataDir::toString);
        registry.add("zhiyu.open-registration", () -> "1");
    }

    @BeforeEach
    void cleanSlate() {
        authFilter.resetRateLimits();
    }

    record Resp(int status, Map<String, Object> json, String text, List<String> cookies) {
        String session() {
            for (String cookie : cookies) {
                String pair = cookie.split(";", 2)[0];
                if (pair.startsWith("zhiyu_session=")) {
                    return pair.substring("zhiyu_session=".length());
                }
            }
            return null;
        }
    }

    private static Map<String, Object> map(Object... kv) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            out.put((String) kv[i], kv[i + 1]);
        }
        return out;
    }

    @SuppressWarnings("unchecked")
    private Resp call(String method, String path, Object body, String session) throws Exception {
        HttpClient client = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(Duration.ofSeconds(10)).build();
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(Duration.ofSeconds(60));
        if ("GET".equals(method)) {
            builder.GET();
        } else if (body == null) {
            builder.method(method, HttpRequest.BodyPublishers.noBody());
        } else {
            builder.method(method, HttpRequest.BodyPublishers.ofByteArray(
                    PyJson.dumps(body).getBytes(StandardCharsets.UTF_8)));
            builder.header("Content-Type", "application/json");
        }
        if (session != null) {
            builder.header("Cookie", "zhiyu_session=" + session);
        }
        HttpResponse<byte[]> response = client.send(builder.build(), HttpResponse.BodyHandlers.ofByteArray());
        String text = new String(response.body(), StandardCharsets.UTF_8);
        Map<String, Object> json = text.trim().startsWith("{") ? (Map<String, Object>) Json.parse(text) : null;
        return new Resp(response.statusCode(), json, text, response.headers().allValues("Set-Cookie"));
    }

    private String signUp(String name) throws Exception {
        Resp resp = call("POST", "/api/auth/register", map("name", name, "password", "koudai-mima-88"), null);
        assertEquals(200, resp.status(), resp.text());
        return resp.session();
    }

    /** 约 400KB 的一页文本——三次灌入即越过 1MB 配额。 */
    private static String bigText() {
        return "配额测试语料：成本口径决定结论。".repeat(30_000);
    }

    private String addSource(String session, String cid, String sid) throws Exception {
        Resp resp = call("POST", "/api/courses/" + cid + "/sources", map(
                "source", map("id", sid, "name", sid + ".md", "type", "notes",
                        "pages", List.of(map("label", "第 1 页", "text", bigText()))),
                "cards", List.of(), "sourceOnly", true), session);
        return resp.status() == 403 ? "403" : String.valueOf(resp.status());
    }

    @Test
    void sourcesBlockedOnceQuotaExceededButReadExportDeleteStayOpen() throws Exception {
        String session = signUp("配额住户");
        Resp course = call("POST", "/api/courses", map("name", "配额课", "cover", 1,
                "exam", "2026-12-30", "goal", 80, "minutes", 30), session);
        assertEquals(200, course.status(), course.text());
        String cid = (String) course.json().get("id");

        String blocked = null;
        for (int k = 1; k <= 8 && blocked == null; k++) {
            String out = addSource(session, cid, "s" + k);
            if ("403".equals(out)) {
                blocked = String.valueOf(k);
            } else {
                assertEquals("200", out, "第 " + k + " 次灌入应成功");
            }
        }
        assertNotNull(blocked, "八次 400KB 灌入内必须触发 403");

        Resp denied = call("POST", "/api/courses/" + cid + "/sources", map(
                "source", map("id", "sx", "name", "sx.md", "type", "notes",
                        "pages", List.of(map("label", "第 1 页", "text", "小"))),
                "cards", List.of(), "sourceOnly", true), session);
        assertEquals(403, denied.status());
        assertTrue(String.valueOf(denied.json().get("error")).contains("存储空间已满"), denied.text());
        assertFalse(denied.text().contains("/opt"), "文案不泄露路径");
        assertFalse(denied.text().contains("quota"), "文案不说内部词");

        // 读、导出、删除永远畅通
        assertEquals(200, call("GET", "/api/workspace", null, session).status());
        assertEquals(200, call("GET", "/api/backup", null, session).status());
        assertEquals(200, call("DELETE", "/api/courses/" + cid, null, session).status());
    }

    @Test
    void backupImportAndMigrateAlsoRespectQuota() throws Exception {
        String session = signUp("备份住户");
        // 先把库灌过限
        Resp course = call("POST", "/api/courses", map("name", "备份课", "cover", 1,
                "exam", "2026-12-30", "goal", 80, "minutes", 30), session);
        String cid = (String) course.json().get("id");
        for (int k = 1; k <= 8; k++) {
            if ("403".equals(addSource(session, cid, "b" + k))) {
                break;
            }
        }
        Resp importDenied = call("POST", "/api/backup/import", map("kind", "zhiyu-backup",
                "version", 2, "data", map("name", "x", "courses", List.of())), session);
        assertEquals(403, importDenied.status(), importDenied.text());
        assertTrue(String.valueOf(importDenied.json().get("error")).contains("存储空间已满"));

        // migrate 的顺序纪律：已有课程先 409（与配额无关），空库才轮到配额检查——防御性双保险
        Resp migrateOrder = call("POST", "/api/migrate", map("kind", "zhiyu-backup",
                "version", 1, "data", map("name", "x")), session);
        assertEquals(409, migrateOrder.status(), migrateOrder.text());
    }

    @Test
    void quotaIsPerAccountNotGlobal() throws Exception {
        String first = signUp("先住的人");
        Resp course = call("POST", "/api/courses", map("name", "占满课", "cover", 1,
                "exam", "2026-12-30", "goal", 80, "minutes", 30), first);
        String cid = (String) course.json().get("id");
        for (int k = 1; k <= 8; k++) {
            if ("403".equals(addSource(first, cid, "q" + k))) {
                break;
            }
        }
        // 第二个人全新空库，写入照常——配额按账户隔离
        String second = signUp("后住的人");
        Resp course2 = call("POST", "/api/courses", map("name", "新课", "cover", 1,
                "exam", "2026-12-30", "goal", 80, "minutes", 30), second);
        assertEquals(200, course2.status(), course2.text());
        assertEquals("200", addSource(second, (String) course2.json().get("id"), "fresh"));
    }

    @Test
    void usedBytesSumsWalAndShmAndZeroForMissing() throws Exception {
        String session = signUp("尺子住户");
        String uid = accounts.uidByName("尺子住户");
        assertNotNull(uid);
        Resp course = call("POST", "/api/courses", map("name", "尺子课", "cover", 1,
                "exam", "2026-12-30", "goal", 80, "minutes", 30), session);
        // 中语料（约 240KB UTF-8）：确保建库但不撞 1MB 配额
        Resp r1 = call("POST", "/api/courses/" + course.json().get("id") + "/sources", map(
                "source", map("id", "r1", "name", "r1.md", "type", "notes",
                        "pages", List.of(map("label", "第 1 页", "text", "小语料。".repeat(20_000)))),
                "cards", List.of(), "sourceOnly", true), session);
        assertEquals(200, r1.status(), r1.text());
        long before = envs.usedBytes(uid);
        assertTrue(before > 0, "建库后占用应大于 0");
        // 小写入继续增长（400KB 巨块会撞 1MB 配额，那不是本用例要测的）
        Resp tiny = call("POST", "/api/courses/" + course.json().get("id") + "/sources", map(
                "source", map("id", "r2", "name", "r2.md", "type", "notes",
                        "pages", List.of(map("label", "第 1 页", "text", "小语料。".repeat(2000)))),
                "cards", List.of(), "sourceOnly", true), session);
        assertEquals(200, tiny.status(), tiny.text());
        long after = envs.usedBytes(uid);
        assertTrue(after > before, "再写入后占用应增长（含 WAL）：" + before + " -> " + after);
        assertEquals(0L, envs.usedBytes("no-such-uid-xyz"), "不存在的账户计 0");
    }
}
