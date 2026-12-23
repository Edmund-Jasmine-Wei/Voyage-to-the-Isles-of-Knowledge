package com.zhiyu;

import java.net.URI;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.Function;

/**
 * Port of server.AIConfig. Only the local process can select a provider or
 * provide credentials; the key never leaves this object.
 */
public final class ZhiyuConfig {

    public final String model;
    public final String key;
    public final boolean enabled;
    public final String provider;
    public final boolean local;
    public final boolean https;
    public final String host;
    public final int port; // -1 when unset
    public final String path;

    public ZhiyuConfig() {
        this(ZhiyuConfig::fromEnvironment);
    }

    public ZhiyuConfig(Map<String, String> values) {
        this(values::get);
    }

    public ZhiyuConfig(Function<String, String> get) {
        String raw = get.apply("ZHIYU_MODEL");
        this.model = trimOrEmpty(raw).isEmpty() ? "deepseek-flash" : trimOrEmpty(raw);
        this.key = trimOrEmpty(get.apply("ZHIYU_API_KEY"));
        String base = trimOrEmpty(get.apply("ZHIYU_BASE_URL"));
        if (base.isEmpty()) {
            base = "https://api.deepseek.com";
        }
        boolean en = false;
        boolean isLocal = false;
        boolean isHttps = false;
        String h = null;
        int p = -1;
        String u = null;
        String prov = "";
        try {
            if (!isAscii(base) || hasBadChars(base)) {
                throw new Problem("bad base url");
            }
            URI url = new URI(base);
            String scheme = url.getScheme();
            String hostname = url.getHost();
            if (hostname == null || hostname.isEmpty()) {
                throw new Problem("missing host");
            }
            if (url.getUserInfo() != null) {
                throw new Problem("userinfo not allowed");
            }
            if (isNotEmpty(url.getRawQuery()) || isNotEmpty(url.getRawFragment())) {
                throw new Problem("query or fragment not allowed");
            }
            if (hostname.length() > 2 && hostname.startsWith("[") && hostname.endsWith("]")) {
                hostname = hostname.substring(1, hostname.length() - 1);
            }
            isLocal = hostname.equals("127.0.0.1") || hostname.equals("localhost") || hostname.equals("::1");
            int parsed = url.getPort();
            if (parsed == 0) {
                throw new Problem("zero port");
            }
            if (!"https".equals(scheme) && !(isLocal && "http".equals(scheme))) {
                throw new Problem("scheme not allowed");
            }
            h = hostname;
            p = parsed;
            String rawPath = url.getPath() == null ? "" : url.getPath();
            u = trimTrailingSlashes(rawPath) + "/chat/completions";
            prov = url.getAuthority();
            isHttps = "https".equals(scheme);
            en = !key.isEmpty() || isLocal;
        } catch (Exception ignored) {
            h = null;
            p = -1;
            u = null;
            prov = "";
            isLocal = false;
            isHttps = false;
            en = false;
        }
        this.host = h;
        this.port = p;
        this.path = u;
        this.provider = prov;
        this.enabled = en;
        this.local = isLocal;
        this.https = isHttps;
    }

    public Map<String, Object> status() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ai", enabled);
        out.put("model", model);
        out.put("provider", provider);
        return out;
    }

    private static String fromEnvironment(String name) {
        String property = System.getProperty(name);
        if (property != null) {
            return property;
        }
        return System.getenv(name);
    }

    private static String trimOrEmpty(String value) {
        return value == null ? "" : value.trim();
    }

    private static boolean isNotEmpty(String value) {
        return value != null && !value.isEmpty();
    }

    private static boolean isAscii(String value) {
        for (int i = 0; i < value.length(); i++) {
            if (value.charAt(i) > 0x7f) {
                return false;
            }
        }
        return true;
    }

    /** Mirrors python's re.search(r"[\x00-\x20\x7f\\\\]", base). */
    private static boolean hasBadChars(String value) {
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c <= 0x20 || c == 0x7f || c == '\\') {
                return true;
            }
        }
        return false;
    }

    private static String trimTrailingSlashes(String value) {
        int end = value.length();
        while (end > 0 && value.charAt(end - 1) == '/') {
            end--;
        }
        return value.substring(0, end);
    }
}
