package com.zhiyu;

import com.zhiyu.accounts.Accounts;
import com.zhiyu.accounts.Migrate;
import com.zhiyu.accounts.UserEnv;
import com.zhiyu.accounts.UserEnvs;
import com.zhiyu.gen.Generator;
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

/** HTTP contract for the account mode: registration, sessions, tenant isolation, throttle. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class AccountRoutesTest {

    @LocalServerPort
    int port;

    static Path dataDir;

    private static final String PASSWORD = "chaojia-mima-2026";

    @Autowired
    com.zhiyu.web.AuthFilter authFilter;

    @Autowired
    Accounts accounts;

    @Autowired
    UserEnvs envs;

    @Autowired
    Store singletonStore;

    @Autowired
    Generator singletonGenerator;

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry registry) throws Exception {
        Path publicDir = Files.createTempDirectory("zhiyu-account-public");
        Files.writeString(publicDir.resolve("index.html"), "OK");
        dataDir = Files.createTempDirectory("zhiyu-account-data");
        registry.add("zhiyu.public", publicDir::toString);
        registry.add("zhiyu.data-dir", dataDir::toString);
        registry.add("zhiyu.open-registration", () -> "1");
    }

    /** 限流按来源累积，除限流用例本身外，每个用例都从干净的桶开始。 */
    @BeforeEach
    void cleanSlate() {
        authFilter.resetRateLimits();
    }

    record Resp(int status, Map<String, Object> json, String text, List<String> cookies) {
        String cookie() {
            return cookies.isEmpty() ? null : cookies.get(0);
        }

        /** 取 zhiyu_session 的值，用于回灌下一个请求。 */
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

    /** headers 是键值交替的附加头（X-Forwarded-Proto / X-Forwarded-For 等）。 */
    private Resp call(String method, String path, Object body, String session, String... headers)
            throws Exception {
        HttpClient client = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(Duration.ofSeconds(10)).build();
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(Duration.ofSeconds(30));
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
        for (int i = 0; i + 1 < headers.length; i += 2) {
            builder.header(headers[i], headers[i + 1]);
        }
        HttpResponse<byte[]> response = client.send(builder.build(), HttpResponse.BodyHandlers.ofByteArray());
        String text = new String(response.body(), StandardCharsets.UTF_8);
        @SuppressWarnings("unchecked")
        Map<String, Object> json = text.trim().startsWith("{") ? (Map<String, Object>) Json.parse(text) : null;
        return new Resp(response.statusCode(), json, text, response.headers().allValues("Set-Cookie"));
    }

    private Resp get(String path) throws Exception {
        return call("GET", path, null, null);
    }

    private Resp get(String path, String session) throws Exception {
        return call("GET", path, null, session);
    }

    private Resp post(String path, Object body) throws Exception {
        return call("POST", path, body, null);
    }

    private Resp post(String path, Object body, String session) throws Exception {
        return call("POST", path, body, session);
    }

    private void putProfile(String session, String name) throws Exception {
        Resp resp = call("PUT", "/api/profile", map("name", name), session);
        assertEquals(200, resp.status(), resp.text());
        assertEquals(name, resp.json().get("name"));
    }

    private static Map<String, Object> map(Object... kv) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            out.put((String) kv[i], kv[i + 1]);
        }
        return out;
    }

    /** 注册并返回会话令牌。 */
    private String signUp(String name) throws Exception {
        Resp resp = post("/api/auth/register", map("name", name, "password", PASSWORD));
        assertEquals(200, resp.status(), resp.text());
        assertEquals(name, resp.json().get("name"));
        String token = resp.session();
        assertNotNull(token, "注册必须下发会话 Cookie");
        return token;
    }

    private void createCourse(String session, String name) throws Exception {
        assertEquals(200, post("/api/courses", map("name", name, "cover", 1, "exam", "2026-12-30",
                "goal", 80, "minutes", 30), session).status());
    }

    // ---------------------------------------------------------------- 注册与登录

    @Test
    void theGateIsOn() {
        assertTrue(authFilter.enabled());
    }

    @Test
    void errorMessagesNegotiateEnglishViaAcceptLanguage() throws Exception {
        Resp gate = call("GET", "/api/workspace", null, null, "Accept-Language", "en-US,en;q=0.9");
        assertEquals(401, gate.status(), gate.text());
        assertEquals("Please sign in first.", gate.json().get("error"));
        assertEquals(Boolean.TRUE, gate.json().get("login"));

        Resp loginEn = call("POST", "/api/auth/login", map("name", "nobody", "password", "wrongpass-2026"),
                null, "Accept-Language", "en");
        assertEquals(401, loginEn.status(), loginEn.text());
        assertEquals("Invalid username or password.", loginEn.json().get("error"));

        Resp loginZh = call("POST", "/api/auth/login", map("name", "nobody", "password", "wrongpass-2026"),
                null, "Accept-Language", "zh-CN,zh;q=0.9,en;q=0.8");
        assertEquals(401, loginZh.status(), loginZh.text());
        assertEquals("用户名或密码不正确。", loginZh.json().get("error"));
    }

    @Test
    void registrationSignInsWithSessionCookie() throws Exception {
        Resp resp = post("/api/auth/register", map("name", "航海士", "password", PASSWORD));
        assertEquals(200, resp.status(), resp.text());
        assertEquals("航海士", resp.json().get("name"));
        assertFalse(resp.text().contains(PASSWORD), "响应里不得出现口令");
        String cookie = resp.cookie();
        assertNotNull(cookie);
        assertTrue(cookie.startsWith("zhiyu_session="), cookie);
        assertTrue(cookie.contains("HttpOnly"), cookie);
        assertTrue(cookie.contains("Path=/"), cookie);
        assertTrue(cookie.contains("SameSite=Lax"), cookie);
        assertTrue(cookie.contains("Max-Age=2592000"), cookie);
        assertFalse(cookie.contains("Secure"), "明文 HTTP 场景不加 Secure");
        // 注册即登录：拿着下发的 Cookie 就是已登录态
        assertEquals("航海士", get("/api/auth/me", resp.session()).json().get("name"));
    }

    @Test
    void forwardedHttpsMarksSessionCookieSecure() throws Exception {
        Resp resp = call("POST", "/api/auth/register", map("name", "灯塔手", "password", PASSWORD),
                null, "X-Forwarded-Proto", "https");
        assertEquals(200, resp.status(), resp.text());
        assertTrue(resp.cookie().contains("Secure"), resp.cookie());
    }

    @Test
    void duplicateNameIgnoringCaseIsRejected() throws Exception {
        signUp("ZhangSan");
        Resp again = post("/api/auth/register", map("name", "ZHANGSAN", "password", PASSWORD));
        assertEquals(400, again.status(), again.text());
        assertNotNull(again.json().get("error"));
        assertFalse(again.text().contains(PASSWORD), "错误文案不得回显口令");
        // 没有创建第二个账户：原名仍可登录
        assertEquals(200, post("/api/auth/login", map("name", "ZhangSan", "password", PASSWORD)).status());
    }

    @Test
    void shortNameAndWeakPasswordAreRejected() throws Exception {
        assertEquals(400, post("/api/auth/register", map("name", "甲", "password", PASSWORD)).status());
        Resp weak = post("/api/auth/register", map("name", "船长", "password", "1234567"));
        assertEquals(400, weak.status(), weak.text());
        assertTrue(weak.text().contains("密码"), weak.text());
        assertFalse(weak.text().contains("1234567"), "错误文案不得回显口令");
        // 登录侧同样先过强度下限（不查库，避免把“用户不存在”混进来）
        assertEquals(400, post("/api/auth/login", map("name", "船长", "password", "1234567")).status());
    }

    @Test
    void unknownUserAndWrongPasswordAreIndistinguishable() throws Exception {
        signUp("已知者");
        Resp wrongPassword = post("/api/auth/login", map("name", "已知者", "password", "bucuoguqi-8"));
        Resp unknownUser = post("/api/auth/login", map("name", "没这人", "password", "bucuoguqi-8"));
        assertEquals(401, wrongPassword.status());
        assertEquals(wrongPassword.status(), unknownUser.status());
        assertEquals(wrongPassword.text(), unknownUser.text());
        assertFalse(unknownUser.text().contains("bucuoguqi-8"));
        // 正确口令照常放行
        assertEquals(200, post("/api/auth/login", map("name", "已知者", "password", PASSWORD)).status());
    }

    // ---------------------------------------------------------------- 会话门

    @Test
    void forgedCookieGetsLoginGate() throws Exception {
        Resp workspace = call("GET", "/api/workspace", null, "bu-shi-dui-hua-de-zhi");
        assertEquals(401, workspace.status());
        assertEquals("请先登录。", workspace.json().get("error"));
        assertEquals(Boolean.TRUE, workspace.json().get("login"));
        // 形状正确（32 字节 base64url）但服务端没登记，同样被拒
        Resp forged = call("GET", "/api/workspace", null,
                "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA");
        assertEquals(401, forged.status());
        assertEquals(Boolean.TRUE, forged.json().get("login"));
        Resp me = get("/api/auth/me");
        assertEquals(401, me.status());
        assertEquals(Boolean.TRUE, me.json().get("login"));
        // 开头的重复斜杠不得绕过会话门
        Resp sneaky = call("GET", "//api/workspace", null, null);
        assertEquals(401, sneaky.status(), sneaky.text());
    }

    @Test
    void logoutInvalidatesTheSessionAtOnce() throws Exception {
        String token = signUp("下船的人");
        assertEquals(200, get("/api/workspace", token).status());
        Resp logout = post("/api/auth/logout", map(), token);
        assertEquals(200, logout.status(), logout.text());
        assertEquals(Boolean.TRUE, logout.json().get("ok"));
        assertNotNull(logout.cookie());
        assertTrue(logout.cookie().contains("Max-Age=0"), logout.cookie());
        assertEquals(401, get("/api/workspace", token).status());
        assertEquals(401, get("/api/auth/me", token).status());
    }

    @Test
    void healthAndStaticStayOpenWhileOtherApisDoNot() throws Exception {
        assertEquals(200, get("/healthz").status());
        assertEquals(200, get("/index.html").status());
        assertEquals(401, get("/api/status").status());
        assertEquals(401, get("/api/backup").status());
        Resp unknown = call("DELETE", "/api/fragments", null, null);
        assertEquals(401, unknown.status(), "会话门必须在路由之前，未知 /api 路径也不放过");
        assertEquals(Boolean.TRUE, unknown.json().get("login"));
    }

    // ---------------------------------------------------------------- 多租户隔离

    @Test
    @SuppressWarnings("unchecked")
    void twoAccountsNeverSeeEachOthersData() throws Exception {
        String first = signUp("甲同学");
        String second = signUp("乙同学");
        assertNotEquals(first, second);
        createCourse(first, "甲的微观经济学");
        putProfile(first, "甲的称呼");
        createCourse(second, "乙的法理学");
        putProfile(second, "乙的称呼");

        Map<String, Object> secondWorkspace = get("/api/workspace", second).json();
        List<Map<String, Object>> secondCourses = (List<Map<String, Object>>) secondWorkspace.get("courses");
        assertEquals(1, secondCourses.size(), "乙只看得到自己的一门课");
        assertEquals("乙的法理学", secondCourses.get(0).get("name"));
        assertEquals("乙的称呼", secondWorkspace.get("name"));

        Map<String, Object> firstWorkspace = get("/api/workspace", first).json();
        List<Map<String, Object>> firstCourses = (List<Map<String, Object>>) firstWorkspace.get("courses");
        assertEquals(1, firstCourses.size());
        assertEquals("甲的微观经济学", firstCourses.get(0).get("name"));
        assertEquals("甲的称呼", firstWorkspace.get("name"));

        String firstBackup = get("/api/backup", first).text();
        assertTrue(firstBackup.contains("甲的微观经济学"));
        assertFalse(firstBackup.contains("乙的法理学"), "甲的备份不得含乙的数据");
        assertFalse(firstBackup.contains("乙的称呼"));
        String secondBackup = get("/api/backup", second).text();
        assertTrue(secondBackup.contains("乙的法理学"));
        assertFalse(secondBackup.contains("甲的微观经济学"));

        // 物理隔离：一人一个 SQLite 文件
        List<Path> tenants;
        try (var users = Files.list(dataDir.resolve("users"))) {
            tenants = users.toList();
        }
        assertTrue(tenants.size() >= 2, tenants.toString());
        for (Path dir : tenants) {
            assertTrue(Files.isRegularFile(dir.resolve("zhiyu.db3")), dir.toString());
        }

        // 默认单例库没被账户模式的写入污染
        Store bare = new Store(dataDir.resolve("zhiyu.db3"));
        try {
            assertEquals("同学", bare.getName());
            assertTrue(((List<?>) bare.workspace().get("courses")).isEmpty(),
                    "账户模式的写入不得落进默认单例库");
        } finally {
            bare.close();
        }
    }

    @Test
    void unauthenticatedCallsCreateNoTenant() throws Exception {
        int before = tenantDirs();
        assertEquals(401, get("/api/workspace").status());
        assertEquals(401, get("/api/auth/me").status());
        assertEquals(before, tenantDirs());
    }

    @Test
    void contextResolvesPerTenantAndFallsBackToSingletons() throws Exception {
        // 无上下文（默认模式/登录前）→ 回落注入的单例
        assertSame(singletonStore, envs.store());
        assertSame(singletonGenerator, envs.generator());
        assertNull(UserEnvs.currentUid());

        String token = signUp("上下文同学");
        createCourse(token, "上下文课");
        String uid = accounts.uidForToken(token);
        assertNotNull(uid, "会话令牌应能反查 uid");
        UserEnv env = envs.forUid(uid);
        assertNotSame(singletonStore, env.store);
        assertNotSame(singletonGenerator, env.generator);
        assertEquals(UserEnvs.userDb(dataDir, uid), env.store.getPath());
        assertSame(env.store, envs.forUid(uid).store, "同一 uid 必须复用同一套环境");
        // 该用户库里确有那门课，单例库里没有
        assertEquals(1, ((List<?>) env.store.workspace().get("courses")).size());
        assertTrue(((List<?>) singletonStore.workspace().get("courses")).isEmpty());
    }

    private static int tenantDirs() throws Exception {
        Path users = dataDir.resolve("users");
        if (!Files.isDirectory(users)) {
            return 0;
        }
        try (var list = Files.list(users)) {
            return (int) list.count();
        }
    }

    // ---------------------------------------------------------------- 限流

    @Test
    void authAttemptsAreThrottledPerIp() throws Exception {
        signUp("被轰炸的人");
        int throttled = 0;
        Resp first429 = null;
        for (int i = 0; i < 14; i++) {
            Resp resp = post("/api/auth/login", map("name", "被轰炸的人", "password", "bucuoguqi-8"));
            if (resp.status() == 429) {
                throttled++;
                if (first429 == null) {
                    first429 = resp;
                }
            } else {
                assertEquals(401, resp.status(), resp.text());
            }
        }
        assertNotNull(first429, "超过 10 次/分钟后必须开始 429");
        assertTrue(throttled >= 1);
        assertFalse(first429.json().containsKey("login"), "429 不是登录态判据");
        assertTrue(String.valueOf(first429.json().get("error")).contains("太频繁"), first429.text());
        // 限流期间不再校验口令：连正确密码也被挡在门外
        assertEquals(429, post("/api/auth/login", map("name", "被轰炸的人", "password", PASSWORD)).status());
        assertEquals(429, post("/api/auth/register", map("name", "新人甲", "password", PASSWORD)).status());
    }

    @Test
    void throttleIsPerSourceNotGlobal() throws Exception {
        signUp("本机用户");
        for (int i = 0; i < 10; i++) {
            post("/api/auth/login", map("name", "本机用户", "password", "bucuoguqi-8"));
        }
        // 换来源即换桶：另一个 X-Forwarded-For 仍能注册
        Resp other = call("POST", "/api/auth/register", map("name", "异地用户", "password", PASSWORD),
                null, "X-Forwarded-For", "203.0.113.9, 127.0.0.1");
        assertEquals(200, other.status(), other.text());
        authFilter.resetRateLimits();
        Resp back = post("/api/auth/register", map("name", "复位以后", "password", PASSWORD));
        assertEquals(200, back.status(), back.text());
    }

    // ---------------------------------------------------------------- 账户内核（不经 HTTP）

    @Test
    void sessionsAreStoredHashedOnly() throws Exception {
        Path dir = Files.createTempDirectory("zhiyu-accounts-hash");
        Accounts fresh = new Accounts(Accounts.dbIn(dir));
        String uid = fresh.register("哈希检校", PASSWORD);
        String token = fresh.issueSession(uid);
        assertEquals(43, token.length(), "32 字节 base64url 无填充");
        assertFalse(token.contains("+") || token.contains("/") || token.contains("="), "令牌需 URL 安全");
        assertEquals(uid, fresh.uidForToken(token));
        assertEquals("哈希检校", fresh.nameOf(uid));

        java.sql.Connection conn = java.sql.DriverManager.getConnection("jdbc:sqlite:" + Accounts.dbIn(dir));
        try (java.sql.Statement st = conn.createStatement();
             java.sql.ResultSet rs = st.executeQuery("SELECT token_hash, uid FROM sessions")) {
            assertTrue(rs.next());
            assertEquals(64, rs.getString("token_hash").length());
            assertEquals(Accounts.sha256Hex(token), rs.getString("token_hash"));
            assertNotEquals(token, rs.getString("token_hash"));
            assertEquals(uid, rs.getString("uid"));
        } finally {
            conn.close();
        }
        fresh.revokeSession(token);
        assertNull(fresh.uidForToken(token));
    }

    @Test
    void accountsDbFileIsCreatedLazilyNotOnBeanConstruction() throws Exception {
        // 铁律：光是把 Accounts 装配出来（默认模式也会装）不得在磁盘上留下任何新文件
        Path dir = Files.createTempDirectory("zhiyu-accounts-lazy");
        Accounts fresh = new Accounts(Accounts.dbIn(dir));
        assertFalse(Files.exists(Accounts.dbIn(dir)), "构造账户内核不应建库");
        assertFalse(Files.exists(dir.resolve("users")));
        fresh.register("延迟者", PASSWORD);
        assertTrue(Files.exists(Accounts.dbIn(dir)), "首次使用才建库");
    }

    @Test
    void passwordHashIsPbkdf2DeterministicPerSalt() {
        byte[] salt = new byte[Accounts.SALT_BYTES];
        new java.security.SecureRandom().nextBytes(salt);
        byte[] a = Accounts.pbkdf2("同一个口令", salt);
        byte[] b = Accounts.pbkdf2("同一个口令", salt);
        byte[] c = Accounts.pbkdf2("同一个口令!", salt);
        assertEquals(Accounts.HASH_BYTES, a.length);
        assertArrayEquals(a, b);
        assertFalse(Accounts.matches(a, c));
        assertTrue(Accounts.matches(a, b));
        assertEquals(120000, Accounts.ITERATIONS);
        assertEquals(16, Accounts.SALT_BYTES);
        assertEquals(32, Accounts.HASH_BYTES);
        assertEquals(30L * 24 * 60 * 60, Accounts.SESSION_SECONDS);
    }

    @Test
    void migrateSingleUserMovesTheLegacyDb() throws Exception {
        Path dir = Files.createTempDirectory("zhiyu-migrate");
        // 先造一份“今天”的单用户库：一门课 + 一个称呼
        Store legacy = new Store(dir.resolve("zhiyu.db3"));
        legacy.createCourse(map("name", "旧世界的课", "cover", 1, "exam", "2026-12-30",
                "goal", 80, "minutes", 30));
        legacy.setName("老同学");
        legacy.close();

        assertEquals(1, ZhiyuApplication.migrateSingleUser(new String[]{"--migrate-single-user"}, 0),
                "缺少名字/口令时应报用法并以退出码 1 结束");

        String uid = Migrate.singleUser(dir, "首个用户", PASSWORD);
        assertNotNull(uid);
        assertTrue(Files.isRegularFile(Accounts.dbIn(dir)));
        Path moved = UserEnvs.userDb(dir, uid);
        assertTrue(Files.isRegularFile(moved), moved.toString());
        Store tenant = new Store(moved);
        try {
            assertEquals("老同学", tenant.getName());
            assertTrue(tenant.workspace().toString().contains("旧世界的课"));
        } finally {
            tenant.close();
        }
        // 幂等：重复复制不覆盖，重复注册同名被拒
        assertFalse(Migrate.copySingleUserDb(dir, uid));
        assertEquals(400, expectProblem(() -> new Accounts(Accounts.dbIn(dir)).register("首个用户", PASSWORD)));
    }

    /** 断言抛 Problem，返回其状态码（同时确认文案不含敏感串由调用方检查）。 */
    private static int expectProblem(Runnable action) {
        try {
            action.run();
            fail("应当抛 Problem");
            return -1;
        } catch (Problem problem) {
            assertNotNull(problem.getMessage());
            return problem.status;
        }
    }
}
