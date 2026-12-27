package com.zhiyu;

import com.zhiyu.store.Store;
import com.zhiyu.web.ApiErrorAdvice;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;

/**
 * honest-polish D5 / local-service-contract 增改条款：兜底 500 文案不绑定部署形态——
 * 云端用户被要求"重启本机服务"是审计实拍抓到的硬伤。两道钉分开锁住两层实现：
 * ApiErrorAdvice 的未捕获异常兜底（直接调 advice，顺带锁"不回显内部信息"），
 * 以及 Store 的 connect 失败兜底（建好库后删掉数据目录，让后续读写必然开不了连接）。
 */
class NeutralErrorCopyTest {

    private static final String NEUTRAL = "服务处理失败，请稍后重试。";

    @Test
    void adviceFallbackIsVersionNeutralAndLeaksNothing() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/workspace");
        MockHttpServletResponse response = new MockHttpServletResponse();
        new ApiErrorAdvice().unexpected(request, response,
                new IllegalStateException("jdbc:sqlite:C:\\secret\\zhiyu.db3"));
        assertEquals(500, response.getStatus());
        String body = response.getContentAsString();
        assertTrue(body.contains(NEUTRAL), body);
        assertFalse(body.contains("本机"), "兜底文案不得绑定本机部署形态：" + body);
        assertFalse(body.contains("secret"), "不得回显异常内部信息：" + body);
        assertFalse(body.contains("jdbc"), "不得回显连接串：" + body);
    }

    @Test
    void storeFallbackIsVersionNeutral() throws Exception {
        Path dir = Files.createTempDirectory("zhiyu-neutral-500");
        Store store = new Store(dir.resolve("zhiyu.db3"));
        assertNotNull(store.workspace()); // 前提：健康库读得通

        try (Stream<Path> walk = Files.walk(dir)) { // 数据目录整体蒸发 → connect 必挂
            walk.sorted(Comparator.reverseOrder()).forEach(p -> {
                try {
                    Files.deleteIfExists(p);
                } catch (Exception ignored) {
                }
            });
        }

        Problem problem = assertThrows(Problem.class, store::workspace);
        assertEquals(500, problem.status);
        assertEquals(NEUTRAL, problem.getMessage());
        assertFalse(problem.getMessage().contains("本机"));
    }
}
