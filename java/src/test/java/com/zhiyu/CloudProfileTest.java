package com.zhiyu;

import com.zhiyu.web.GuardFilter;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Base64;

import static org.junit.jupiter.api.Assertions.*;

/** 云部署档案：设了口令+放行主机名后的门控行为（/healthz 免检、Basic 校验、主机名放行）。 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"zhiyu.access.password=s3cr3t-pw", "zhiyu.allowed.host=app.example"})
class CloudProfileTest {

    @LocalServerPort
    int port;

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry registry) throws Exception {
        Path publicDir = Files.createTempDirectory("zhiyu-cloud-public");
        Files.writeString(publicDir.resolve("index.html"), "OK");
        Path dataDir = Files.createTempDirectory("zhiyu-cloud-data");
        registry.add("zhiyu.public", publicDir::toString);
        registry.add("zhiyu.data-dir", dataDir::toString);
    }

    private String basic() {
        return "Basic " + Base64.getEncoder().encodeToString("anyone:s3cr3t-pw".getBytes(StandardCharsets.UTF_8));
    }

    private int call(String path, String host, String auth) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) URI.create("http://127.0.0.1:" + port + path)
                .toURL().openConnection();
        conn.setRequestMethod("GET");
        conn.setInstanceFollowRedirects(false);
        if (host != null) {
            conn.setRequestProperty("Host", host);
        }
        if (auth != null) {
            conn.setRequestProperty("Authorization", auth);
        }
        return conn.getResponseCode();
    }

    @Test
    void healthzIsAlwaysOpenAndLeakless() throws Exception {
        assertEquals(200, call("/healthz", "127.0.0.1:" + port, null), "探活免口令");
        assertEquals(200, call("/healthz", "bad.example", null), "探活免主机名校验");
    }

    @Test
    void protectedRoutesRequirePassword() throws Exception {
        HttpURLConnection anon = (HttpURLConnection) URI.create("http://127.0.0.1:" + port + "/api/status")
                .toURL().openConnection();
        anon.setRequestProperty("Host", "127.0.0.1:" + port);
        assertEquals(401, anon.getResponseCode());
        String challenge = anon.getHeaderField("WWW-Authenticate");
        assertNotNull(challenge, "401 必须带挑战头，否则浏览器不弹登录框");
        assertTrue(challenge.startsWith("Basic "), challenge);
        assertTrue(challenge.matches(".*realm=\"[\\x20-\\x7e]+\".*"), "realm 必须纯 ASCII（Tomcat 丢非 Latin-1 头）");
        assertEquals(401, call("/api/status", "127.0.0.1:" + port, null), "无口令必须 401");
        assertEquals(401, call("/api/status", "127.0.0.1:" + port, "Basic !!!!"), "坏 Base64 必须 401");
        assertEquals(401, call("/api/status", "127.0.0.1:" + port,
                "Basic " + Base64.getEncoder().encodeToString("x:wrong".getBytes(StandardCharsets.UTF_8))),
                "错口令必须 401");
        assertEquals(200, call("/api/status", "127.0.0.1:" + port, basic()), "对口令放行");
    }

    @Test
    void allowedHostPassesButOthersRejected() throws Exception {
        // 带口令访问放行的公网主机名（反代常见：Host 是域名、无端口）
        assertEquals(200, call("/api/status", "app.example", basic()), "放行主机名可访问");
        assertEquals(200, call("/api/status", "app.example:" + port, basic()), "带端口也放行");
        assertEquals(403, call("/api/status", "evil.example", basic()), "未放行主机名 403");
    }

    @Test
    void staticHostAllowlistMatching() {
        // 纯本机（空放行）：* 之外的都不匹配
        assertFalse(GuardFilter.hostAllowed("app.example", 8080, ""));
        assertTrue(GuardFilter.hostAllowed("app.example", 8080, "app.example"));
        assertTrue(GuardFilter.hostAllowed("app.example:8080", 8080, "app.example"));
        assertTrue(GuardFilter.hostAllowed("app.example", 8080, "a.test, app.example"));
        assertTrue(GuardFilter.hostAllowed("anything", 8080, "*"));
        assertFalse(GuardFilter.hostAllowed("app.example.evil.com", 8080, "app.example"), "后缀伪装必须拒");
    }
}
