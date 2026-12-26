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
 * 铁律的回归网：不设 ZHIYU_OPEN_REGISTRATION 时（本机双击即用的形态），
 * 既有路由不得多出登录门、不得下发会话 Cookie、不得在数据目录里留下账户文件。
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class DefaultModeAccountsTest {

    @LocalServerPort
    int port;

    static Path dataDir;

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry registry) throws Exception {
        Path publicDir = Files.createTempDirectory("zhiyu-single-public");
        Files.writeString(publicDir.resolve("index.html"), "OK");
        dataDir = Files.createTempDirectory("zhiyu-single-data");
        registry.add("zhiyu.public", publicDir::toString);
        registry.add("zhiyu.data-dir", dataDir::toString);
        // 关键：不注册 zhiyu.open-registration，保持默认（空）
    }

    record Resp(int status, Map<String, Object> json, String text, List<String> cookies) {
    }

    private Resp call(String method, String path, Object body) throws Exception {
        HttpClient client = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(Duration.ofSeconds(10)).build();
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(Duration.ofSeconds(20));
        if (method.equals("GET")) {
            builder.GET();
        } else if (body == null) {
            builder.method(method, HttpRequest.BodyPublishers.noBody());
        } else {
            builder.method(method, HttpRequest.BodyPublishers.ofByteArray(
                    PyJson.dumps(body).getBytes(StandardCharsets.UTF_8)));
            builder.header("Content-Type", "application/json");
        }
        HttpResponse<byte[]> response = client.send(builder.build(), HttpResponse.BodyHandlers.ofByteArray());
        String text = new String(response.body(), StandardCharsets.UTF_8);
        @SuppressWarnings("unchecked")
        Map<String, Object> json = text.trim().startsWith("{") ? (Map<String, Object>) Json.parse(text) : null;
        return new Resp(response.statusCode(), json, text, response.headers().allValues("Set-Cookie"));
    }

    private static Map<String, Object> map(Object... kv) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            out.put((String) kv[i], kv[i + 1]);
        }
        return out;
    }

    @Autowired
    com.zhiyu.web.AuthFilter authFilter;

    @Test
    void theGateItselfIsOff() {
        assertFalse(authFilter.enabled(), "未设 zhiyu.open-registration 时会话门必须整条直通");
    }

    @Test
    void meAnswersTwohundredWithoutAnySession() throws Exception {
        Resp me = call("GET", "/api/auth/me", null);
        assertEquals(200, me.status(), me.text());
        assertEquals("同学", me.json().get("name"), "默认模式回本机档案称呼，前端因此无感");
        assertFalse(me.json().containsKey("login"));
        assertTrue(me.cookies().isEmpty(), "默认模式不下发会话 Cookie");
    }

    @Test
    void everyApiStaysOpenAndWritesTheSingletonDb() throws Exception {
        Resp workspace = call("GET", "/api/workspace", null);
        assertEquals(200, workspace.status(), workspace.text());
        assertTrue(workspace.cookies().isEmpty());

        Resp course = call("POST", "/api/courses", map("name", "单用户课", "cover", 1,
                "exam", "2026-12-30", "goal", 80, "minutes", 30));
        assertEquals(200, course.status(), course.text());
        assertTrue(((List<?>) call("GET", "/api/workspace", null).json().get("courses")).size() >= 1);
        assertEquals(200, call("GET", "/api/backup", null).status());
        assertEquals(200, call("GET", "/healthz", null).status());
    }

    @Test
    void registrationIsRefusedAndLeavesNoAccountFiles() throws Exception {
        Resp register = call("POST", "/api/auth/register",
                map("name", "不速之客", "password", "mima-12345"));
        assertEquals(400, register.status(), register.text());
        assertTrue(String.valueOf(register.json().get("error")).contains("本机"), register.text());
        assertFalse(register.text().contains("mima-12345"));
        // 被拒的注册不应在数据目录里落下账户库或租户目录
        assertFalse(Files.exists(dataDir.resolve("accounts.db3")));
        assertFalse(Files.exists(dataDir.resolve("users")));
    }

    @Test
    void adminApisAreUnavailableAndCreateNoAccountFiles() throws Exception {
        Resp overview = call("GET", "/api/admin/overview", null);
        assertEquals(403, overview.status(), overview.text());
        assertTrue(String.valueOf(overview.json().get("error")).contains("账户模式"), overview.text());
        assertFalse(Files.exists(dataDir.resolve("accounts.db3")));
        assertFalse(Files.exists(dataDir.resolve("users")));
    }

    @Test
    void logoutIsIdempotentWithoutSession() throws Exception {
        Resp logout = call("POST", "/api/auth/logout", map());
        assertEquals(200, logout.status(), logout.text());
        assertEquals(Boolean.TRUE, logout.json().get("ok"));
    }

    /** 备用码找回在本机模式下同样没有对象可认证：400 拒绝，且照样不许落下账户库。 */
    @Test
    void recoveryIsRefusedAndLeavesNoAccountFiles() throws Exception {
        Resp recover = call("POST", "/api/auth/recover",
                map("name", "不速之客", "code", "QK4F-9ZTB", "password", "mima-12345"));
        assertEquals(400, recover.status(), recover.text());
        assertTrue(String.valueOf(recover.json().get("error")).contains("本机"), recover.text());
        assertFalse(recover.text().contains("mima-12345"), "文案不得回显口令");
        assertFalse(recover.text().contains("QK4F-9ZTB"), "文案不得回显备用码");
        assertFalse(Files.exists(dataDir.resolve("accounts.db3")), "本机模式不得因找回请求建账户库");
        assertFalse(Files.exists(dataDir.resolve("users")));
    }
}
