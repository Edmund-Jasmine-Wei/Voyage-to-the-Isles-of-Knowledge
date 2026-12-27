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
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 每用户存储配额（openspec user-storage-quota 任务 1.3）：账户模式 + 1MB 配额。
 * 覆盖 spec 四个场景与对抗审查的修复点——四个大写入门全拦（含备份导入、管线启动）、
 * 检查先于读体、超限后读/删/导出照旧、删完额度即时回落（逻辑口径，瘦身能重开写门）、
 * debates 的账户模式字节帽。库内容一律用独立临时目录，互不沾染。
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class QuotaRoutesTest {

    @LocalServerPort
    int port;

    static Path dataDir;

    private static final String PASSWORD = "kouran-quota-2026";

    @Autowired
    Accounts accounts;

    @Autowired
    UserEnvs envs;

    @Autowired
    com.zhiyu.web.AuthFilter authFilter;

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry registry) throws Exception {
        Path publicDir = Files.createTempDirectory("zhiyu-quota-public");
        Files.writeString(publicDir.resolve("index.html"), "OK");
        dataDir = Files.createTempDirectory("zhiyu-quota-data");
        registry.add("zhiyu.public", publicDir::toString);
        registry.add("zhiyu.data-dir", dataDir::toString);
        registry.add("zhiyu.open-registration", () -> "1");
        registry.add("zhiyu.user-quota-mb", () -> "1");
    }

    @BeforeEach
    void cleanSlate() {
        authFilter.resetRateLimits();
    }

    // ---------------------------------------------------------------- HTTP 小工具

    private Resp call(String method, String path, Object body, String session) throws Exception {
        HttpClient client = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(Duration.ofSeconds(10)).build();
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(Duration.ofSeconds(60));
        if (method.equals("GET")) {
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
        @SuppressWarnings("unchecked")
        Map<String, Object> json = text.trim().startsWith("{") ? (Map<String, Object>) Json.parse(text) : null;
        return new Resp(response.statusCode(), json, text);
    }

    record Resp(int status, Map<String, Object> json, String text) {
    }

    private Resp get(String path, String session) throws Exception {
        return call("GET", path, null, session);
    }

    private Resp post(String path, Object body, String session) throws Exception {
        return call("POST", path, body, session);
    }

    private static Map<String, Object> map(Object... kv) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            out.put((String) kv[i], kv[i + 1]);
        }
        return out;
    }

    // ---------------------------------------------------------------- 造超限账户

    /** 直接把租户库写到超过 1MB 配额（绕开控制器，模拟“历史写入把库养大”）。 */
    private String overQuotaUser(String name) throws Exception {
        String token = register(name);
        String uid = accounts.uidForToken(token);
        assertNotNull(uid);
        Store store = envs.forUid(uid).store;
        Map<String, Object> course = store.createCourse(map("name", "超限填充课", "cover", 1,
                "exam", "2026-12-30", "goal", 80, "minutes", 30));
        String cid = (String) course.get("id");
        List<Map<String, Object>> pages = new ArrayList<>();
        String big = "海".repeat(500_000); // 一页约 1.5MB UTF-8，稳超 1MB 配额
        for (int i = 0; i < 2; i++) {
            pages.add(map("label", "第" + i + "页", "text", big));
        }
        store.addSource(cid, map("source", map("id", "s-fill", "name", "大部头资料", "type", "notes",
                "pages", pages), "sourceOnly", true, "cards", List.of()));
        assertTrue(envs.usedBytes(uid) > 1024 * 1024,
                "前提不成立：usedBytes 应已越过 1MB，实际 " + envs.usedBytes(uid));
        return token;
    }

    // ---------------------------------------------------------------- 场景断言

    @Test
    void addSourceOverQuotaIsRejectedAndLibraryUnchanged() throws Exception {
        String token = overQuotaUser("超限甲");
        Resp resp = post("/api/courses/any/sources", map("source",
                map("id", "s-new", "name", "新资料", "type", "notes",
                        "pages", List.of(map("label", "p", "text", "短"))),
                "sourceOnly", true, "cards", List.of()), token);
        assertEquals(403, resp.status(), resp.text());
        assertTrue(resp.text().contains("存储空间已满"), resp.text());
        // honest-polish D5 翻转旧钉：403 必须带容量数字（"已满但不报数"让用户无从行动），
        // 路径仍然严禁泄露。配额=1MB（见 props），消息必须回显"上限 1 MB"。
        assertTrue(resp.text().contains("上限 1 MB"), resp.text());
        var matcher = java.util.regex.Pattern.compile("已用 (\\d+) MB").matcher(resp.text());
        assertTrue(matcher.find(), "配额 403 必须报出已用数字：" + resp.text());
        long shownBytes = Long.parseLong(matcher.group(1)) * 1024 * 1024;
        String uid = accounts.uidForToken(token);
        // 诚实口径：向下取整，报出的已用不得超过实际（留 64KB 余量吸收两次量体间的 WAL 抖动）
        assertTrue(shownBytes <= envs.usedBytes(uid) + 64 * 1024,
                "已用数字不得虚报（宁可少报，不四舍五入夸大）");
        assertTrue(Long.parseLong(matcher.group(1)) >= 1, "超限即已用至少 1MB");
        assertFalse(resp.text().contains(".db3"), resp.text());
        assertFalse(resp.text().contains(dataDir.toString()), resp.text());
        // 库内容不变：还是那门课、那份资料
        Resp ws = get("/api/workspace", token);
        assertEquals(200, ws.status());
        assertTrue(ws.text().contains("超限填充课"));
        assertTrue(ws.text().contains("大部头资料"));
        assertFalse(ws.text().contains("新资料"));
    }

    @Test
    void backupImportOverQuotaIsRejectedAndLibraryUnchanged() throws Exception {
        String token = overQuotaUser("超限乙");
        Resp resp = post("/api/backup/import", map("kind", "zhiyu-backup", "version", 2,
                "data", map("name", "乙", "courses", List.of())), token);
        assertEquals(403, resp.status(), resp.text());
        assertTrue(resp.text().contains("存储空间已满"), resp.text());
        assertTrue(resp.text().contains("已用 "), resp.text());
        assertTrue(resp.text().contains("上限 1 MB"), resp.text());
        // importBackup 成功会整体替换工作区：课程还在即证明未受理
        Resp ws = get("/api/workspace", token);
        assertEquals(200, ws.status());
        assertTrue(ws.text().contains("超限填充课"), "超限导入后库内容必须不变");
    }

    @Test
    void migrateOverQuotaIsRejectedBeforeBodyIsAccepted() throws Exception {
        // 超限且已有课程：新顺序下 403 先于 409（“存储空间已满”更可行动），且不必传完请求体。
        String token = overQuotaUser("超限丙");
        Resp resp = post("/api/migrate", v1Payload("迁移载荷不该被受理"), token);
        assertEquals(403, resp.status(), resp.text());
        assertTrue(resp.text().contains("存储空间已满"), resp.text());
    }

    @Test
    void generateStartIsGatedForOverQuotaAccounts() throws Exception {
        // 生成管线在后台线程写库（无 Current 上下文），必须在启动时就拦；
        // 测试环境没配模型——若不先 403，控制器会回 503，两种状态码即分辨了检查次序。
        String token = overQuotaUser("超限丁");
        Resp ws = get("/api/workspace", token);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> courses = (List<Map<String, Object>>) ws.json().get("courses");
        String cid = (String) courses.get(0).get("id");
        Resp resp = post("/api/courses/" + cid + "/generate", map(), token);
        assertEquals(403, resp.status(), resp.text());
        assertTrue(resp.text().contains("存储空间已满"), resp.text());
    }

    @Test
    void readsExportAndDeleteStayOpenAndSlimmingReopensTheGates() throws Exception {
        String token = overQuotaUser("超限戊");
        // 读与导出永不拦
        assertEquals(200, get("/api/workspace", token).status());
        Resp backup = get("/api/backup", token);
        assertEquals(200, backup.status(), backup.text());
        assertTrue(backup.text().contains("大部头资料"));

        // 删课（不拦）之后额度必须即时回落——逻辑口径的用意：瘦身真的能把写门重开，
        // 而不是“删除成功但磁盘不缩、三扇门永久 403”的死循环。
        Resp ws = get("/api/workspace", token);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> courses = (List<Map<String, Object>>) ws.json().get("courses");
        String cid = (String) courses.get(0).get("id");
        assertEquals(200, call("DELETE", "/api/courses/" + cid, null, token).status());

        String uid = accounts.uidForToken(token);
        assertTrue(envs.usedBytes(uid) < 1024 * 1024,
                "删空之后逻辑占用应回落到配额内，实际 " + envs.usedBytes(uid));

        // 重开验证：新课文 + 正常小资料写入恢复放行
        assertEquals(200, post("/api/courses", map("name", "瘦身后新课", "cover", 1,
                "exam", "2026-12-30", "goal", 80, "minutes", 30), token).status());
        Resp ws2 = get("/api/workspace", token);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> again = (List<Map<String, Object>>) ws2.json().get("courses");
        String fresh = (String) again.get(0).get("id");
        Resp added = post("/api/courses/" + fresh + "/sources", map("source",
                map("id", "s-ok", "name", "小资料", "type", "notes",
                        "pages", List.of(map("label", "p1", "text", "一行正文"))),
                "sourceOnly", true, "cards", List.of()), token);
        assertEquals(200, added.status(), added.text());
    }

    @Test
    void debateRoundsAreCappedInAccountModeOnlyUnderQuota() throws Exception {
        String token = register("帽子手"); // 未超限：证明帽不是配额门的替身，是独立的字节帽
        assertEquals(200, post("/api/threads", map("title", "字节帽线索"), token).status());
        Resp ws = get("/api/workspace", token);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> threads = (List<Map<String, Object>>) ws.json().get("threads");
        String tid = (String) threads.get(0).get("id");

        Resp bloated = post("/api/threads/" + tid + "/debates", map("rounds",
                List.of(map("junk", "水".repeat(40_000))), "outcome", "胜"), token);
        assertEquals(400, bloated.status(), bloated.text());
        assertTrue(bloated.text().contains("答辩记录过长"), bloated.text());

        Resp legit = post("/api/threads/" + tid + "/debates", map("rounds",
                List.of(map("kind", "控", "ok", true, "hits", 1, "total", 2, "hint", false)),
                "outcome", "险胜", "boosts", 1), token);
        assertEquals(200, legit.status(), legit.text());
    }

    // ---------------------------------------------------------------- 直接装配的注册

    private static final HttpClient RAW = HttpClient.newBuilder()
            .followRedirects(HttpClient.Redirect.NEVER).build();

    /** 与 AccountRoutesTest 同款：从 Set-Cookie 里取会话令牌。 */
    private String register(String name) throws Exception {
        HttpRequest req = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/auth/register"))
                .timeout(Duration.ofSeconds(30))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(PyJson.dumps(
                        map("name", name, "password", PASSWORD)), StandardCharsets.UTF_8))
                .build();
        HttpResponse<byte[]> resp = RAW.send(req, HttpResponse.BodyHandlers.ofByteArray());
        assertEquals(200, resp.statusCode(), new String(resp.body(), StandardCharsets.UTF_8));
        for (String cookie : resp.headers().allValues("Set-Cookie")) {
            String pair = cookie.split(";")[0].trim();
            if (pair.startsWith("zhiyu_session=")) {
                return pair.substring("zhiyu_session=".length());
            }
        }
        fail("注册必须下发会话 Cookie");
        return null;
    }

    private static Map<String, Object> v1Payload(String courseName) {
        return map("version", 1, "name", "迁移者", "courses", List.of(
                map("id", "c-mig", "name", courseName, "cover", 1, "exam", "2026-12-30",
                        "goal", 80, "minutes", 30, "sources", List.of(), "points", List.of())));
    }
}
