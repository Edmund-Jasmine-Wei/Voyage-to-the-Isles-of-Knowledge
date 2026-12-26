package com.zhiyu;

import com.zhiyu.accounts.Accounts;
import com.zhiyu.store.Json;
import com.zhiyu.web.AuthFilter;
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
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

/** HTTP contract for the admin console: role guards, promotion/demotion, disabling and forced logout. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class AdminRoutesTest {

    private static final String PASSWORD = "chaojia-mima-2026";
    private static final AtomicInteger SEQ = new AtomicInteger();

    @LocalServerPort
    int port;

    static Path dataDir;

    @Autowired
    AuthFilter authFilter;

    @Autowired
    Accounts accounts;

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry registry) throws Exception {
        Path publicDir = Files.createTempDirectory("zhiyu-admin-public");
        Files.writeString(publicDir.resolve("index.html"), "OK");
        dataDir = Files.createTempDirectory("zhiyu-admin-data");
        registry.add("zhiyu.public", publicDir::toString);
        registry.add("zhiyu.data-dir", dataDir::toString);
        registry.add("zhiyu.open-registration", () -> "1");
    }

    @BeforeEach
    void resetRateLimit() {
        authFilter.resetRateLimits();
    }

    record Resp(int status, Map<String, Object> json, String text, List<String> cookies) {
        String session() {
            for (String raw : cookies) {
                String pair = raw.split(";")[0].trim();
                if (pair.startsWith("zhiyu_session=")) {
                    return pair.substring("zhiyu_session=".length());
                }
            }
            return null;
        }
    }

    record User(String name, String id, String session) {
    }

    private static String freshName(String prefix) {
        return prefix + SEQ.incrementAndGet();
    }

    private static Map<String, Object> map(Object... kv) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (int i = 0; i + 1 < kv.length; i += 2) {
            out.put((String) kv[i], kv[i + 1]);
        }
        return out;
    }

    private Resp call(String method, String path, Object body, String session) throws Exception {
        HttpClient client = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(Duration.ofSeconds(10))
                .build();
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(Duration.ofSeconds(30));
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
        @SuppressWarnings("unchecked")
        Map<String, Object> json = text.trim().startsWith("{") ? (Map<String, Object>) Json.parse(text) : null;
        return new Resp(response.statusCode(), json, text, response.headers().allValues("Set-Cookie"));
    }

    private Resp get(String path, String session) throws Exception {
        return call("GET", path, null, session);
    }

    private Resp post(String path, Object body, String session) throws Exception {
        return call("POST", path, body, session);
    }

    private String login(String name) throws Exception {
        Resp resp = post("/api/auth/login", map("name", name, "password", PASSWORD), null);
        assertEquals(200, resp.status(), resp.text());
        assertNotNull(resp.session());
        return resp.session();
    }

    /** A known administrator without relying on registration order across test methods. */
    private String adminSession() throws Exception {
        String name = freshName("adm");
        String uid = accounts.register(name, PASSWORD);
        accounts.setRole(uid, true);
        return login(name);
    }

    private User newUser() throws Exception {
        String name = freshName("usr");
        Resp resp = post("/api/auth/register", map("name", name, "password", PASSWORD), null);
        assertEquals(200, resp.status(), resp.text());
        String id = accounts.uidByName(name);
        assertNotNull(id);
        return new User(name, id, resp.session());
    }

    @Test
    @SuppressWarnings("unchecked")
    void adminApisRequireAnAdminAndOverviewNeverLeaksSecrets() throws Exception {
        Resp anonymous = get("/api/admin/overview", null);
        assertEquals(401, anonymous.status(), anonymous.text());

        String admin = adminSession();
        User user = newUser();

        Resp adminMe = get("/api/auth/me", admin);
        assertEquals(Boolean.TRUE, adminMe.json().get("admin"));

        Resp denied = get("/api/admin/overview", user.session());
        assertEquals(403, denied.status(), denied.text());
        assertEquals("需要管理员权限。", denied.json().get("error"));
        Resp deniedWrite = post("/api/admin/users/" + user.id() + "/role",
                map("admin", true), user.session());
        assertEquals(403, deniedWrite.status(), deniedWrite.text());

        Resp overview = get("/api/admin/overview", admin);
        assertEquals(200, overview.status(), overview.text());
        assertEquals(Boolean.TRUE, overview.json().get("registration"));
        assertTrue(((Number) overview.json().get("accounts")).intValue() >= 2);
        assertFalse(overview.text().contains(PASSWORD), "后台响应不得包含口令");

        List<Map<String, Object>> users = (List<Map<String, Object>>) overview.json().get("users");
        Map<String, Object> adminRow = users.stream()
                .filter(row -> Boolean.TRUE.equals(row.get("self"))).findFirst().orElseThrow();
        Map<String, Object> userRow = users.stream()
                .filter(row -> user.id().equals(row.get("id"))).findFirst().orElseThrow();
        assertEquals("admin", adminRow.get("role"));
        assertEquals("user", userRow.get("role"));
        assertFalse(userRow.containsKey("pw_hash"));
        assertFalse(userRow.containsKey("pw_salt"));
        assertFalse(userRow.containsKey("token_hash"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void promotionAndDemotionTakeEffectImmediately() throws Exception {
        String admin = adminSession();
        User user = newUser();

        Resp promote = post("/api/admin/users/" + user.id() + "/role",
                map("admin", true), admin);
        assertEquals(200, promote.status(), promote.text());
        assertEquals(Boolean.TRUE, get("/api/auth/me", user.session()).json().get("admin"));
        assertEquals(200, get("/api/admin/overview", user.session()).status());

        Resp demote = post("/api/admin/users/" + user.id() + "/role",
                map("admin", false), admin);
        assertEquals(200, demote.status(), demote.text());
        assertEquals(Boolean.FALSE, get("/api/auth/me", user.session()).json().get("admin"));
        assertEquals(403, get("/api/admin/overview", user.session()).status());

        String adminId = String.valueOf(((List<Map<String, Object>>) get("/api/admin/overview", admin)
                .json().get("users")).stream().filter(row -> Boolean.TRUE.equals(row.get("self")))
                .findFirst().orElseThrow().get("id"));
        Resp selfDemote = post("/api/admin/users/" + adminId + "/role",
                map("admin", false), admin);
        assertEquals(400, selfDemote.status(), selfDemote.text());
        assertEquals("不能取消当前登录账号的管理员身份。", selfDemote.json().get("error"));
        Resp selfDisable = post("/api/admin/users/" + adminId + "/disable",
                map("disabled", true), admin);
        assertEquals(400, selfDisable.status(), selfDisable.text());
        assertEquals("不能停用当前登录的管理员账号。", selfDisable.json().get("error"));

        Resp unknown = post("/api/admin/users/no-such-user/role", map("admin", true), admin);
        assertEquals(404, unknown.status(), unknown.text());
    }

    @Test
    @SuppressWarnings("unchecked")
    void disablingRevokesSessionsAndBlocksLoginUntilRestored() throws Exception {
        String admin = adminSession();
        User user = newUser();

        Resp disable = post("/api/admin/users/" + user.id() + "/disable",
                map("disabled", true), admin);
        assertEquals(200, disable.status(), disable.text());
        assertEquals(Boolean.TRUE, disable.json().get("disabled"));
        assertEquals(401, get("/api/auth/me", user.session()).status());
        assertEquals(401, get("/api/workspace", user.session()).status());
        Resp blocked = post("/api/auth/login", map("name", user.name(), "password", PASSWORD), null);
        assertEquals(403, blocked.status(), blocked.text());
        assertTrue(blocked.text().contains("已被停用"), blocked.text());

        Map<String, Object> row = ((List<Map<String, Object>>) get("/api/admin/overview", admin)
                .json().get("users")).stream()
                .filter(item -> user.id().equals(item.get("id"))).findFirst().orElseThrow();
        assertEquals(Boolean.TRUE, row.get("disabled"));
        assertEquals(0, ((Number) row.get("sessions")).intValue());

        Resp restore = post("/api/admin/users/" + user.id() + "/disable",
                map("disabled", false), admin);
        assertEquals(200, restore.status(), restore.text());
        assertEquals(401, get("/api/auth/me", user.session()).status(), "旧会话不得复活");
        String fresh = login(user.name());
        assertEquals(user.name(), get("/api/auth/me", fresh).json().get("name"));
    }

    @Test
    void forcedLogoutInvalidatesEverySessionWithoutDisablingTheAccount() throws Exception {
        String admin = adminSession();
        User user = newUser();
        assertEquals(200, get("/api/workspace", user.session()).status());

        Resp logout = post("/api/admin/users/" + user.id() + "/logout", map(), admin);
        assertEquals(200, logout.status(), logout.text());
        assertEquals(401, get("/api/auth/me", user.session()).status());
        assertEquals(401, get("/api/workspace", user.session()).status());

        String fresh = login(user.name());
        assertEquals(user.name(), get("/api/auth/me", fresh).json().get("name"));
    }

    @Test
    void firstAccountIsAdminAndTheLastEnabledAdminIsProtected() throws Exception {
        Path dir = Files.createTempDirectory("zhiyu-admin-unit");
        Accounts fresh = new Accounts(Accounts.dbIn(dir));
        String first = fresh.register("首位管理员", PASSWORD);
        String second = fresh.register("普通成员", PASSWORD);
        assertTrue(fresh.isAdmin(first), "第一个账户必须自动成为管理员");
        assertFalse(fresh.isAdmin(second));

        Problem demote = assertThrows(Problem.class, () -> fresh.setRole(first, false));
        assertEquals(400, demote.status);
        assertEquals("至少保留一个可用的管理员账号。", demote.getMessage());
        Problem disable = assertThrows(Problem.class, () -> fresh.setDisabled(first, true));
        assertEquals(400, disable.status);

        fresh.setRole(second, true);
        fresh.setRole(first, false);
        assertFalse(fresh.isAdmin(first));
        assertTrue(fresh.isAdmin(second));
        Problem lastAdmin = assertThrows(Problem.class, () -> fresh.setRole(second, false));
        assertEquals(400, lastAdmin.status);
        Problem lastDisable = assertThrows(Problem.class, () -> fresh.setDisabled(second, true));
        assertEquals(400, lastDisable.status);

        Problem missing = assertThrows(Problem.class, () -> fresh.setRole("no-such-user", true));
        assertEquals(404, missing.status);
    }
}
