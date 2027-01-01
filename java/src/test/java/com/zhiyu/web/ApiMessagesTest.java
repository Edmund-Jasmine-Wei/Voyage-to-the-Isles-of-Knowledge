package com.zhiyu.web;

import com.zhiyu.web.AuthController;
import com.zhiyu.web.AuthFilter;
import com.zhiyu.web.GuardFilter;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;

/** i18n P2：Accept-Language 协商只影响英文请求，中文态逐字节不变，映射表不残缺。 */
class ApiMessagesTest {

    private static final Pattern CJK = Pattern.compile("[\\u4e00-\\u9fff]");

    private static MockHttpServletRequest request(String acceptLanguage) {
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/workspace");
        if (acceptLanguage != null) {
            req.addHeader("Accept-Language", acceptLanguage);
        }
        return req;
    }

    @Test
    void negotiatesEnglishOnlyWhenHighestPreferenceIsEnglish() {
        assertFalse(ApiMessages.prefersEnglish(request(null)));
        assertFalse(ApiMessages.prefersEnglish(request("")));
        assertFalse(ApiMessages.prefersEnglish(request("zh-CN,zh;q=0.9,en;q=0.8")));
        assertFalse(ApiMessages.prefersEnglish(request("en;q=0, zh-CN;q=0.5")));
        assertFalse(ApiMessages.prefersEnglish(request("*")));
        assertTrue(ApiMessages.prefersEnglish(request("en")));
        assertTrue(ApiMessages.prefersEnglish(request("en-US,en;q=0.9")));
        assertTrue(ApiMessages.prefersEnglish(request("fr-FR,fr;q=0.9,en;q=0.5")));
        assertTrue(ApiMessages.prefersEnglish(request("zh;q=0.4,en-GB;q=0.8")));
        assertTrue(ApiMessages.prefersEnglish(request("EN-GB")));
    }

    @Test
    void defaultChineseResponsesRemainByteIdentical() throws Exception {
        MockHttpServletRequest req = request(null);
        MockHttpServletResponse resp = new MockHttpServletResponse();
        GuardFilter.writeJson(req, resp, 401, "需要访问口令。");
        assertTrue(resp.getContentAsString().contains("需要访问口令。"));

        MockHttpServletRequest zh = request("zh-CN,zh;q=0.9,en;q=0.8");
        MockHttpServletResponse respZh = new MockHttpServletResponse();
        GuardFilter.writeJson(zh, respZh, 401, "需要访问口令。");
        assertTrue(respZh.getContentAsString().contains("需要访问口令。"));
    }

    @Test
    void guardAndAuthFilterErrorsSpeakEnglishForEnglishRequests() throws Exception {
        MockHttpServletResponse guardResp = new MockHttpServletResponse();
        GuardFilter.writeJson(request("en-US,en;q=0.9"), guardResp, 403, "不允许跨站访问。");
        assertEquals(403, guardResp.getStatus());
        assertTrue(guardResp.getContentAsString().contains("Cross-site access is not allowed."));
        assertFalse(CJK.matcher(guardResp.getContentAsString()).find());

        MockHttpServletResponse gateResp = new MockHttpServletResponse();
        AuthFilter.write(gateResp, request("en"), 401, AuthFilter.GATE_MESSAGE, Boolean.TRUE);
        assertTrue(gateResp.getContentAsString().contains("Please sign in first."));
        assertTrue(gateResp.getContentAsString().replace(" ", "").contains("\"login\":true"));

        MockHttpServletResponse throttleResp = new MockHttpServletResponse();
        AuthFilter.write(throttleResp, request("en"), 429, AuthFilter.THROTTLED, null);
        assertTrue(throttleResp.getContentAsString().contains(
                "Too many attempts. Please try again in a minute."));
    }

    @Test
    void apiErrorAdviceFallbacksSpeakEnglishWithoutLeakingInternals() throws Exception {
        ApiErrorAdvice advice = new ApiErrorAdvice();
        MockHttpServletResponse unexpected = new MockHttpServletResponse();
        advice.unexpected(request("en"), unexpected, new IllegalStateException("jdbc:sqlite:C:\\secret\\zhiyu.db3"));
        assertEquals(500, unexpected.getStatus());
        String body = unexpected.getContentAsString();
        assertTrue(body.contains("The service failed to process the request. Please try again later."), body);
        assertFalse(body.contains("secret"), body);
        assertFalse(CJK.matcher(body).find(), body);

        MockHttpServletResponse unreadable = new MockHttpServletResponse();
        advice.unreadable(request("en"), unreadable, new IllegalArgumentException("bad json"));
        assertTrue(unreadable.getContentAsString().contains(
                "The request format is invalid. Check the file name or JSON content."));

        MockHttpServletResponse tooLarge = new MockHttpServletResponse();
        advice.tooLarge(request("en"), tooLarge, new IllegalArgumentException("large"));
        assertTrue(tooLarge.getContentAsString().contains("This upload exceeds the allowed limit."));
    }

    @Test
    void successMessagesAndDynamicTemplatesAreLocalized() {
        MockHttpServletRequest en = request("en");
        assertEquals("Your password has been reset. Sign in with your new password.",
                ApiMessages.localize(en, "密码已重置，请用新密码登录。"));
        assertEquals("If that username exists, a reset email has been sent and remains valid for 30 minutes. "
                        + "Check your inbox and spam folder.",
                ApiMessages.localize(en, AuthController.FORGOT_MESSAGE));
        assertEquals("Storage is full: 12 MB used of 100 MB. "
                        + "Delete courses or materials you no longer need and try again.",
                ApiMessages.localize(en,
                        "账户存储空间已满，已用 12 MB / 上限 100 MB，请先删除不需要的课程或资料后重试。"));
        assertEquals("This upload cannot exceed 30 MiB.",
                ApiMessages.localize(en, "本次提交不能超过 30 MiB。"));
        assertEquals("Username must be 2–24 characters.",
                ApiMessages.localize(en, "用户名需为 2–24 个字符。"));
        assertEquals("Password must be at least 8 characters.",
                ApiMessages.localize(en, "密码至少 8 个字符。"));
        assertEquals("Password is too long (maximum 256 characters).",
                ApiMessages.localize(en, "密码过长（最多 256 个字符）。"));
        assertEquals("The model service returned HTTP 429. Check your configuration or try again later.",
                ApiMessages.localize(en, "模型服务返回 HTTP 429，请检查配置或稍后重试。"));
        assertEquals("未登记的句子原样回落。",
                ApiMessages.localize(en, "未登记的句子原样回落。"));
        assertEquals("需要访问口令。", ApiMessages.localize(request("zh-CN"), "需要访问口令。"));
        assertTrue(AuthController.resetMailEn("https://example.test/#reset?t=x").contains("Reset your password"));
        assertFalse(CJK.matcher(AuthController.resetMailEn("https://example.test/#reset?t=x")).find());
        assertFalse(CJK.matcher(AuthController.changedMailEn()).find());
    }

    @Test
    void englishTableIsNonTrivialAndContainsNoChineseExceptLocalFilename() {
        Map<String, String> table = ApiMessages.englishTable();
        assertTrue(table.size() >= 120, "英文错误表必须覆盖主要接口，实际 " + table.size());
        for (Map.Entry<String, String> entry : table.entrySet()) {
            String zh = entry.getKey();
            String en = entry.getValue();
            assertNotNull(zh);
            assertNotNull(en);
            assertFalse(en.isBlank(), zh);
            if (zh.contains("接入模型.cmd")) {
                assertTrue(en.contains("接入模型.cmd"), "本机中文文件名保持原样：" + en);
                continue;
            }
            assertFalse(CJK.matcher(en).find(), "英文译文不得残留中文：" + zh + " → " + en);
        }
    }

    @Test
    void everyLiteralProblemMessageHasEnglishTranslation() throws IOException {
        Path root = Paths.get("src/main/java");
        if (!Files.isDirectory(root)) {
            root = Paths.get("java/src/main/java");
        }
        assertTrue(Files.isDirectory(root), "找不到 Java 源码目录: " + root.toAbsolutePath());
        Pattern call = Pattern.compile(
                "new\\s+Problem\\(\\s*\"((?:\\\\.|[^\"\\\\])*)\"\\s*(?:,\\s*\\d+\\s*)?\\)");
        List<String> missing = new ArrayList<>();
        try (Stream<Path> files = Files.walk(root)) {
            for (Path file : files.filter(p -> p.toString().endsWith(".java")).toList()) {
                String source = Files.readString(file, StandardCharsets.UTF_8);
                Matcher matcher = call.matcher(source);
                while (matcher.find()) {
                    String message = matcher.group(1);
                    if (!CJK.matcher(message).find()) {
                        continue;
                    }
                    if (ApiMessages.englishFor(message) == null) {
                        missing.add(root.relativize(file) + ": " + message);
                    }
                }
            }
        }
        assertTrue(missing.isEmpty(), "以下 Problem 文案缺少英文协商译文（补进 ApiMessages）：\n  "
                + String.join("\n  ", missing));
    }
}
