package com.zhiyu;

import com.zhiyu.accounts.Accounts;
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
import java.sql.DriverManager;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 备用码找回的 HTTP 契约（password-recovery 组 1）：注册一次性得 5 码、凭码重置、
 * 用后整套作废、错码与不存在用户同响应、限流与默认模式拒绝。
 *
 * <p>独立数据目录：与 {@link AccountRoutesTest} 各跑一套库与一套限流桶，互不串扰。
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class RecoveryCodeRoutesTest {

    @LocalServerPort
    int port;

    static Path dataDir;

    private static final String PASSWORD = "chaojia-mima-2026";
    private static final String NEW_PASSWORD = "xinde-mima-2026";
    private static final String THIRD_PASSWORD = "sanquan-mima-2026";
    /** 与 Accounts.CODE_ALPHABET 同集合：显示格式 XXXX-XXXX，且永不含 0O1IL。 */
    private static final String CODE_SHAPE = "[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-"
            + "[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}";

    @Autowired
    com.zhiyu.web.AuthFilter authFilter;

    @Autowired
    com.zhiyu.web.AuthController authController;

    @Autowired
    Accounts accounts;

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry registry) throws Exception {
        Path publicDir = Files.createTempDirectory("zhiyu-recover-public");
        Files.writeString(publicDir.resolve("index.html"), "OK");
        dataDir = Files.createTempDirectory("zhiyu-recover-data");
        registry.add("zhiyu.public", publicDir::toString);
        registry.add("zhiyu.data-dir", dataDir::toString);
        registry.add("zhiyu.open-registration", () -> "1");
    }

    /** 限流按来源与账户累积，除限流用例本身外，每个用例都从干净的桶开始。 */
    @BeforeEach
    void cleanSlate() {
        unstrottle();
    }

    private void unstrottle() {
        authFilter.resetRateLimits();
        authController.resetRateLimits();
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

    @SuppressWarnings("unchecked")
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
        Map<String, Object> json = text.trim().startsWith("{")
                ? (Map<String, Object>) com.zhiyu.store.Json.parse(text) : null;
        return new Resp(response.statusCode(), json, text, response.headers().allValues("Set-Cookie"));
    }

    private Resp post(String path, Object body) throws Exception {
        return call("POST", path, body, null);
    }

    private Resp get(String path, String session) throws Exception {
        return call("GET", path, null, session);
    }

    private static Map<String, Object> map(Object... kv) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            out.put((String) kv[i], kv[i + 1]);
        }
        return out;
    }

    /** 注册并校验基本形状，返回响应（含会话令牌与一次性 codes）。 */
    private Resp signUp(String name) throws Exception {
        Resp resp = post("/api/auth/register", map("name", name, "password", PASSWORD));
        assertEquals(200, resp.status(), resp.text());
        assertNotNull(resp.session(), "注册必须下发会话 Cookie");
        assertNotNull(resp.json().get("codes"), "注册响应必须带备用码");
        return resp;
    }

    @SuppressWarnings("unchecked")
    private static List<String> codesOf(Resp resp) {
        return (List<String>) resp.json().get("codes");
    }

    private Resp recover(String name, String code, String password, String... headers) throws Exception {
        return call("POST", "/api/auth/recover", map("name", name, "code", code, "password", password),
                null, headers);
    }

    // ---------------------------------------------------------------- 注册即得备用码

    @Test
    void registrationHandsOutFiveReadableCodes() throws Exception {
        Resp resp = signUp("备用码同学");
        List<String> codes = codesOf(resp);
        assertEquals(Accounts.RECOVERY_CODE_COUNT, codes.size(), codes.toString());
        for (String code : codes) {
            assertTrue(code.matches(CODE_SHAPE), code);
            assertEquals(9, code.length(), "显示格式固定 XXXX-XXXX");
            assertFalse(code.contains("0") || code.contains("O") || code.contains("1")
                    || code.contains("I") || code.contains("L"), "易混淆字符必须剔除：" + code);
        }
        assertEquals(5, codes.stream().distinct().count(), codes.toString());
        assertFalse(resp.text().contains(PASSWORD), "响应不得回显口令");
        assertEquals(Set.of("name", "codes"), resp.json().keySet(), resp.text());
    }

    @Test
    void codesAreShownOnceAndStoredHashed() throws Exception {
        Resp resp = signUp("只给一次");
        List<String> codes = codesOf(resp);
        // 登录与 me 都不再带码：明文只存在于注册那一次响应里
        Resp login = post("/api/auth/login", map("name", "只给一次", "password", PASSWORD));
        assertEquals(200, login.status(), login.text());
        assertFalse(login.json().containsKey("codes"), login.text());
        Resp me = get("/api/auth/me", login.session());
        assertEquals(200, me.status(), me.text());
        assertFalse(me.json().containsKey("codes"), me.text());
        assertFalse(get("/api/workspace", login.session()).text().contains(codes.get(0)),
                "任何接口正文都不得再出现备用码");
        // 库里只有 64 位十六进制摘要，明文与它互不相等（同库还有别人家的码，按 uid 取）
        String uid = accounts.uidForToken(resp.session());
        assertNotNull(uid);
        List<String> hashes = new ArrayList<>();
        try (java.sql.Connection conn = DriverManager.getConnection(
                "jdbc:sqlite:" + Accounts.dbIn(dataDir));
             java.sql.PreparedStatement ps = conn.prepareStatement(
                     "SELECT code_hash, used, created FROM recovery_codes WHERE uid=?")) {
            ps.setString(1, uid);
            try (java.sql.ResultSet rs = ps.executeQuery()) {
                assertTrue(rs.next(), "注册应登记备用码");
                assertEquals(64, rs.getString("code_hash").length());
                assertEquals(0, rs.getInt("used"));
                assertNotNull(rs.getString("created"));
                do {
                    hashes.add(rs.getString("code_hash"));
                } while (rs.next());
            }
        }
        assertEquals(5, hashes.size(), hashes.toString());
        for (String code : codes) {
            assertFalse(hashes.contains(code), "明文不得入库");
            assertTrue(hashes.contains(Accounts.sha256Hex(Accounts.normalizeCode(code))),
                    "库里存的应是它的 SHA-256：" + code);
        }
    }

    // ---------------------------------------------------------------- 凭码重置

    @Test
    void recoverResetsPasswordKillsSessionsAndReturnsFreshSet() throws Exception {
        Resp born = signUp("忘密码的人");
        String bornToken = born.session();
        String loginToken = post("/api/auth/login", map("name", "忘密码的人", "password", PASSWORD)).session();
        assertNotNull(loginToken);
        List<String> codes = codesOf(born);

        Resp done = recover("忘密码的人", codes.get(0), NEW_PASSWORD);
        assertEquals(200, done.status(), done.text());
        List<String> fresh = codesOf(done);
        assertEquals(5, fresh.size(), fresh.toString());
        assertEquals(Set.of("codes"), done.json().keySet(), done.text());
        assertEquals(0, fresh.stream().filter(codes::contains).count(), "新签发的应全是新码：" + fresh);
        assertTrue(done.cookies().isEmpty(), "找回不顺便登录：" + done.cookies());
        assertFalse(done.text().contains(NEW_PASSWORD), "响应不得回显新口令");

        // 旧登录态一律吊销（注册时与后来登录时拿到的都算）
        assertEquals(401, get("/api/auth/me", bornToken).status());
        assertEquals(401, get("/api/workspace", bornToken).status());
        assertEquals(401, get("/api/auth/me", loginToken).status());
        // 旧口令失效、新口令可用
        Resp oldPassword = post("/api/auth/login", map("name", "忘密码的人", "password", PASSWORD));
        assertEquals(401, oldPassword.status(), oldPassword.text());
        assertEquals(200, post("/api/auth/login", map("name", "忘密码的人", "password", NEW_PASSWORD)).status());
        // 新一套照常能用，且大小写与连字符随意（手抄带不带杠都认）
        unstrottle();
        Resp again = recover("忘密码的人", fresh.get(2).toLowerCase().replace("-", ""), THIRD_PASSWORD);
        assertEquals(200, again.status(), again.text());
        assertEquals(5, codesOf(again).size());
        assertEquals(200, post("/api/auth/login", map("name", "忘密码的人", "password", THIRD_PASSWORD)).status());
    }

    @Test
    void usingOneCodeDoomsTheWholeSet() throws Exception {
        List<String> codes = codesOf(signUp("整套作废"));
        assertEquals(200, recover("整套作废", codes.get(3), NEW_PASSWORD).status());
        for (int i = 0; i < codes.size(); i++) {
            if (i == 3) {
                continue;
            }
            unstrottle();
            Resp stale = recover("整套作废", codes.get(i), THIRD_PASSWORD);
            assertEquals(401, stale.status(), "同套其余码必须一起作废：" + stale.text());
        }
        // 口令没被动过：废码失败不能顺手改密
        unstrottle();
        assertEquals(200, post("/api/auth/login", map("name", "整套作废", "password", NEW_PASSWORD)).status());
    }

    @Test
    void markedUsedRowNeverValidatesAgain() throws Exception {
        List<String> codes = codesOf(signUp("单次使用"));
        String uid = accounts.uidForToken(post("/api/auth/login",
                map("name", "单次使用", "password", PASSWORD)).session());
        assertNotNull(uid);
        // 直接把库里这套标成已用，模拟“同一个码被用第二次”的那一刻（整套作废之外的第二道闸）
        try (java.sql.Connection conn = DriverManager.getConnection(
                "jdbc:sqlite:" + Accounts.dbIn(dataDir));
             java.sql.PreparedStatement ps = conn.prepareStatement(
                     "UPDATE recovery_codes SET used=1 WHERE uid=?")) {
            ps.setString(1, uid);
            assertEquals(5, ps.executeUpdate());
        }
        Resp rejected = recover("单次使用", codes.get(0), NEW_PASSWORD);
        assertEquals(401, rejected.status(), rejected.text());
        assertEquals(200, post("/api/auth/login", map("name", "单次使用", "password", PASSWORD)).status());
    }

    // ---------------------------------------------------------------- 不泄露存在性

    @Test
    void wrongCodeAndUnknownUserAreIndistinguishable() throws Exception {
        signUp("在场者");
        Resp badCode = recover("在场者", "ZZZZ-ZZZZ", NEW_PASSWORD);
        unstrottle();
        Resp noUser = recover("压根没这人", "ZZZZ-ZZZZ", NEW_PASSWORD);
        assertEquals(401, badCode.status(), badCode.text());
        assertEquals(noUser.status(), badCode.status());
        assertEquals(noUser.text(), badCode.text());
        assertFalse(noUser.text().contains("压根没这人") || noUser.text().contains("在场者"),
                "文案不得回显用户名：" + noUser.text());
        assertFalse(noUser.text().contains(NEW_PASSWORD));
        // 空码落在同一段文案上，不给“码形对不对”的额外反馈
        unstrottle();
        Resp empty = recover("在场者", "", NEW_PASSWORD);
        assertEquals(401, empty.status(), empty.text());
        assertEquals(noUser.text(), empty.text());
        // 在场者的码与口令都还在原位
        assertEquals(200, post("/api/auth/login", map("name", "在场者", "password", PASSWORD)).status());
    }

    @Test
    void recoveryEnforcesTheSamePasswordFloor() throws Exception {
        List<String> codes = codesOf(signUp("弱口令者"));
        Resp weak = recover("弱口令者", codes.get(0), "1234567");
        assertEquals(400, weak.status(), weak.text());
        assertTrue(weak.text().contains("密码"), weak.text());
        assertFalse(weak.text().contains("1234567"), "文案不得回显口令");
        // 强度不够时码没被消耗，改密也没发生
        assertEquals(200, post("/api/auth/login", map("name", "弱口令者", "password", PASSWORD)).status());
        unstrottle();
        assertEquals(200, recover("弱口令者", codes.get(0), NEW_PASSWORD).status());
    }

    @Test
    void missingFieldsAreRefused() throws Exception {
        signUp("缺字段的人");
        assertEquals(400, post("/api/auth/recover", map("name", "缺字段的人", "password", NEW_PASSWORD)).status());
        unstrottle();
        assertEquals(400, post("/api/auth/recover", map("name", "缺字段的人", "code", "AAAA-AAAA")).status());
        unstrottle();
        assertEquals(400, post("/api/auth/recover", map("code", "AAAA-AAAA", "password", NEW_PASSWORD)).status());
        unstrottle();
        assertEquals(400, post("/api/auth/recover", map("name", 7, "code", "AAAA-AAAA",
                "password", NEW_PASSWORD)).status());
        // 缺字段的请求同样不消耗可用码
        List<String> codes = codesOf(post("/api/auth/register",
                map("name", "缺字段的人二", "password", PASSWORD)));
        unstrottle();
        assertEquals(200, recover("缺字段的人二", codes.get(0), NEW_PASSWORD).status());
    }

    // ---------------------------------------------------------------- 重新生成与老库迁移

    @Test
    void regeneratingWipesThePreviousSet() throws Exception {
        Path dir = Files.createTempDirectory("zhiyu-recover-kernel");
        Accounts kernel = new Accounts(Accounts.dbIn(dir));
        String uid = kernel.register("重新生成", PASSWORD);
        List<String> first = kernel.issueRecoveryCodes(uid);
        assertEquals(5, first.size());
        List<String> second = kernel.issueRecoveryCodes(uid);
        assertEquals(5, second.size());
        assertEquals(0, second.stream().filter(first::contains).count(), "重新生成应是全新五码");
        // 旧套整体作废，且作废动作不碰口令
        assertEquals(401, expectProblem(() -> kernel.recover("重新生成", first.get(0), NEW_PASSWORD)));
        assertEquals(uid, kernel.login("重新生成", PASSWORD));
        // 换上的这套是活的
        List<String> third = kernel.recover("重新生成", second.get(1), NEW_PASSWORD);
        assertEquals(5, third.size());
        assertEquals(uid, kernel.login("重新生成", NEW_PASSWORD));
        // 用过的那套此刻也全废
        assertEquals(401, expectProblem(() -> kernel.recover("重新生成", second.get(2), THIRD_PASSWORD)));
    }

    @Test
    void oldDatabaseWithoutTheTableIsUpgradedOnDemand() throws Exception {
        Path dir = Files.createTempDirectory("zhiyu-recover-legacy");
        Accounts kernel = new Accounts(Accounts.dbIn(dir));
        String uid = kernel.register("老库用户", PASSWORD);
        kernel.issueRecoveryCodes(uid);
        // 模拟 account-system 时代的库：备用码表整张不存在
        try (java.sql.Connection conn = DriverManager.getConnection("jdbc:sqlite:" + Accounts.dbIn(dir));
             java.sql.Statement st = conn.createStatement()) {
            st.execute("DROP TABLE recovery_codes");
        }
        // 重启后换个实例打开同一个文件：ensure() 的 CREATE TABLE IF NOT EXISTS 把表补回来
        Accounts reopened = new Accounts(Accounts.dbIn(dir));
        List<String> revived = reopened.issueRecoveryCodes(uid);
        assertEquals(5, revived.size());
        assertEquals(uid, reopened.login("老库用户", PASSWORD));
        List<String> after = reopened.recover("老库用户", revived.get(4), NEW_PASSWORD);
        assertEquals(5, after.size());
        assertEquals(uid, reopened.login("老库用户", NEW_PASSWORD));
    }

    /** 断言抛 Problem 并返回其状态码。 */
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

    // ---------------------------------------------------------------- 限流

    @Test
    void recoveryIsThrottledOncePerFiveMinutesPerAccount() throws Exception {
        List<String> codes = codesOf(signUp("被限流的人"));
        Resp ok = recover("被限流的人", codes.get(0), NEW_PASSWORD, "X-Forwarded-For", "203.0.113.1");
        assertEquals(200, ok.status(), ok.text());
        // 换来源也拦不住账户维度的桶：5 分钟内第 2 次直接 429，且不再校验码
        Resp twice = recover("被限流的人", codesOf(ok).get(0), THIRD_PASSWORD, "X-Forwarded-For", "203.0.113.2");
        assertEquals(429, twice.status(), twice.text());
        assertTrue(String.valueOf(twice.json().get("error")).contains("太频繁"), twice.text());
        assertFalse(twice.json().containsKey("codes"), twice.text());
        // 大写小写混着写刷不出额外配额（桶按小写合并）
        Resp mixed = recover("被限流的人", codesOf(ok).get(0), THIRD_PASSWORD, "X-Forwarded-For", "203.0.113.3");
        assertEquals(429, mixed.status(), mixed.text());
        // 别的账户不受牵连：名字桶各算各的，IP 桶还有余量
        List<String> other = codesOf(signUp("隔壁的人"));
        assertEquals(200, recover("隔壁的人", other.get(0), NEW_PASSWORD, "X-Forwarded-For", "203.0.113.1")
                .status());
    }

    @Test
    void recoveryIpBucketAllowsFivePerHour() throws Exception {
        List<String> names = List.of("刷一", "刷二", "刷三", "刷四", "刷五", "刷六");
        Map<String, List<String>> sets = new LinkedHashMap<>();
        for (String name : names) {
            sets.put(name, codesOf(signUp(name)));
        }
        for (int i = 0; i < 5; i++) {
            String name = names.get(i);
            Resp resp = recover(name, sets.get(name).get(0), NEW_PASSWORD, "X-Forwarded-For", "198.51.100.7");
            assertEquals(200, resp.status(), "同 IP 前 5 次应放行：" + resp.text());
        }
        Resp sixth = recover("刷六", sets.get("刷六").get(0), NEW_PASSWORD, "X-Forwarded-For", "198.51.100.7");
        assertEquals(429, sixth.status(), sixth.text());
        assertTrue(String.valueOf(sixth.json().get("error")).contains("太频繁"), sixth.text());
        // 计数先于存在性判断：第 6 次连库都不必查，编个不存在的名字同样是 429
        Resp ghost = recover("没这个名", "ZZZZ-ZZZZ", NEW_PASSWORD, "X-Forwarded-For", "198.51.100.7");
        assertEquals(429, ghost.status(), ghost.text());
        // 换来源即换 IP 桶：刷六的两次 429 都出在 IP 桶上，它的名字桶一次没消耗，
        // 因此换个 X-Forwarded-For 就照常放行（复位动作会连 IP 桶一起清，那样等于没测）
        Resp moved = recover("刷六", sets.get("刷六").get(0), NEW_PASSWORD, "X-Forwarded-For", "198.51.100.8");
        assertEquals(200, moved.status(), moved.text());
        assertEquals(5, codesOf(moved).size());
    }

    @Test
    void throttledAttemptsLeakNothing() throws Exception {
        List<String> codes = codesOf(signUp("泄漏检查"));
        Resp ok = recover("泄漏检查", codes.get(0), NEW_PASSWORD, "X-Forwarded-For", "203.0.113.5");
        assertEquals(200, ok.status(), ok.text());
        Resp blocked = recover("泄漏检查", codesOf(ok).get(0), THIRD_PASSWORD, "X-Forwarded-For", "203.0.113.6");
        assertEquals(429, blocked.status(), blocked.text());
        assertEquals(Set.of("error"), blocked.json().keySet(), blocked.text());
        assertFalse(blocked.text().contains(codes.get(0)), "429 正文不得含备用码");
        assertFalse(blocked.text().contains(codesOf(ok).get(0)), "429 正文不得含备用码");
        assertFalse(blocked.text().contains(THIRD_PASSWORD), "429 正文不得含口令");
        assertTrue(blocked.cookies().isEmpty(), "429 不下发会话 Cookie");
    }
}
