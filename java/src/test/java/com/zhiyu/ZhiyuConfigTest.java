package com.zhiyu;

import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class ZhiyuConfigTest {

    private static Map<String, String> env(String... pairs) {
        Map<String, String> out = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) {
            out.put(pairs[i], pairs[i + 1]);
        }
        return out;
    }

    @Test
    void offlineDefaults() {
        ZhiyuConfig config = new ZhiyuConfig(env());
        assertFalse(config.enabled);
        assertEquals("deepseek-flash", config.model);
        assertEquals("api.deepseek.com", config.provider);
        assertEquals("/chat/completions", config.path);
        assertFalse(config.local);
        assertEquals(Map.of("ai", false, "model", "deepseek-flash", "provider", "api.deepseek.com"),
                config.status());
    }

    @Test
    void ollamaLocalNeedsNoKey() {
        ZhiyuConfig config = new ZhiyuConfig(env("ZHIYU_BASE_URL", "http://127.0.0.1:11434/v1/", "ZHIYU_MODEL", "test"));
        assertTrue(config.enabled);
        assertTrue(config.local);
        assertEquals("127.0.0.1:11434", config.provider);
        assertEquals("/v1/chat/completions", config.path);
        assertEquals("test", config.model);
    }

    @Test
    void loopbackNames() {
        assertTrue(new ZhiyuConfig(env("ZHIYU_BASE_URL", "http://localhost:11434/v1")).enabled);
        assertTrue(new ZhiyuConfig(env("ZHIYU_BASE_URL", "http://[::1]:11434/v1")).enabled);
        assertFalse(new ZhiyuConfig(env("ZHIYU_BASE_URL", "http://[::1]0:11434/v1")).enabled);
    }

    @Test
    void remoteRequiresHttps() {
        assertFalse(new ZhiyuConfig(env("ZHIYU_BASE_URL", "http://api.example.com")).enabled);
        ZhiyuConfig withKey = new ZhiyuConfig(env("ZHIYU_BASE_URL", "https://api.example.com", "ZHIYU_API_KEY", "k"));
        assertTrue(withKey.enabled);
        assertTrue(withKey.https);
        assertEquals("api.example.com", withKey.provider);
    }

    @Test
    void malformedBasesDisable() {
        for (String base : new String[]{
                "https://api.example.com/v1?debug=1",   // query
                "https://api.example.com/v1#frag",      // fragment
                "https://user:pw@api.example.com",      // userinfo
                "https://api.example.com:0/v1",         // zero port
                "http://127.0.0.1:11434/v1\\evil",      // backslash
                "http://127.0.0.1 /v1",                 // embedded space -> bad chars
                "https://api.example.com/中文路径",       // non-ascii
                "api.example.com",                      // no scheme
                "https://",                             // no host
        }) {
            assertFalse(new ZhiyuConfig(env("ZHIYU_BASE_URL", base)).enabled, base);
        }
    }

    @Test
    void providerKeepsAuthorityCase() {
        ZhiyuConfig config = new ZhiyuConfig(env("ZHIYU_BASE_URL", "https://API.DeepSeek.com", "ZHIYU_API_KEY", "k"));
        assertEquals("API.DeepSeek.com", config.provider);
    }
}
