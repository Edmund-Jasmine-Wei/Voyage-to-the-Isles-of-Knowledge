package com.zhiyu.store;

import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 离线写去重执行器 Store.dedupRun 的单元用例（openspec offline-mode 组 1.4）：
 * 空 opId 直通、命中回放、未命中入账、超帽存占位标记且重放绝不重算、
 * 同 opId 真并发只执行一次（BE-2）、跨 route 不劫持（BE-5）、超期行被清扫（BE-3）。
 * HTTP 面行为见 com.zhiyu.OfflineDedupRoutesTest。
 */
class OfflineDedupStoreTest {

    private static Store makeStore() throws Exception {
        Path dir = Files.createTempDirectory("zhiyu-dedup");
        return new Store(dir.resolve("zhiyu.db3"));
    }

    private static long ledgerRows(Store store) throws Exception {
        try (Connection conn = DriverManager.getConnection("jdbc:sqlite:" + store.getPath());
             Statement st = conn.createStatement();
             ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM op_ledger")) {
            rs.next();
            return rs.getLong(1);
        }
    }

    @Test
    void emptyOpIdPassesThroughWithoutTouchingLedger() throws Exception {
        Store store = makeStore();
        AtomicInteger runs = new AtomicInteger();
        for (int i = 0; i < 3; i++) {
            assertEquals("v" + (i + 1), store.dedupRun("", "test/route", () -> "v" + runs.incrementAndGet()));
        }
        assertEquals(3, runs.get(), "空 opId 必须每次都执行");
        assertEquals(0, ledgerRows(store), "空 opId 不得写台账");
        // 全 null 同样按未携带处理
        assertEquals("again", store.dedupRun(null, "test/route", () -> "again"));
        assertEquals(0, ledgerRows(store));
    }

    @Test
    void sameOpIdReplaysFirstResponseWithoutReExecution() {
        Store store = makeStoreThrows();
        AtomicInteger runs = new AtomicInteger();
        Map<String, Object> first = new LinkedHashMap<>();
        first.put("track", Map.of("tries", 1L, "ok", true, "day", "2026-12-20"));
        Object a = store.dedupRun("op-1", "POST /api/courses/{id}/review", () -> {
            runs.incrementAndGet();
            return first;
        });
        Object b = store.dedupRun("op-1", "POST /api/courses/{id}/review", () -> {
            throw new AssertionError("命中回放时不得再次执行动作");
        });
        // 按写出字节比对：回放路径数字可能 Integer/Long 异形，序列化后必须逐字节一致（客户端所见即此）。
        assertEquals(Json.dumps(a), Json.dumps(b), "两次响应必须一致");
        assertEquals(1, runs.get());
        assertEquals(1, ledgerRowsThrows(store));
    }

    @Test
    void differentOpIdsExecuteIndependently() {
        Store store = makeStoreThrows();
        AtomicInteger runs = new AtomicInteger();
        store.dedupRun("op-a", "r", runs::incrementAndGet);
        store.dedupRun("op-b", "r", runs::incrementAndGet);
        assertEquals(2, runs.get(), "不同 opId 是两次独立操作，不得互相吞掉");
    }

    @Test
    void failureIsNotLedgeredSoReplayCanRetry() {
        Store store = makeStoreThrows();
        AtomicInteger runs = new AtomicInteger();
        assertThrows(com.zhiyu.Problem.class, () -> store.dedupRun("op-x", "r", () -> {
            runs.incrementAndGet();
            throw new com.zhiyu.Problem("课程不存在。", 404);
        }));
        assertEquals(0, ledgerRowsThrows(store), "失败的请求不入账——同 opId 允许原样重放");
        // 修好后再放同 opId：应正常执行并入账
        store.dedupRun("op-x", "r", () -> {
            runs.incrementAndGet();
            return Map.of("ok", true);
        });
        assertEquals(2, runs.get(), "失败后同 opId 的第二次要真执行");
        assertEquals(1, ledgerRowsThrows(store));
    }

    /**
     * 超 512KB 响应（LEDGER_BODY_LIMIT，UTF-8 字节口径——对抗验收 BE-4）：台账存占位标记而非原文；
     * 重放命中占位行时【不重算】（重算即二次产生增量），返回 ok:true 的回执，两次 HTTP 语义都是 2xx 受理。
     */
    @Test
    void oversizedResponseStoresMarkerAndNeverReExecutes() {
        Store store = makeStoreThrows();
        AtomicInteger runs = new AtomicInteger();
        StringBuilder huge = new StringBuilder();
        for (int i = 0; i < 200000; i++) {
            huge.append('字'); // 200k 汉字 = 600KB UTF-8，越过 512KB 帽（char 口径只有 200k<512k，测不到新语义）
        }
        Map<String, Object> big = new LinkedHashMap<>();
        big.put("blob", huge.toString());
        Object first = store.dedupRun("op-big", "PATCH /api/courses/{id}", () -> {
            runs.incrementAndGet();
            return big;
        });
        assertSame(big, first, "首发必须原样返回业务响应");
        Object replay = store.dedupRun("op-big", "PATCH /api/courses/{id}", () -> {
            throw new AssertionError("占位标记命中时也绝不重算");
        });
        assertEquals(1, runs.get());
        assertEquals(Json.parse(Store.LEDGER_OVERSIZE_RESPONSE), replay,
                "超限重放必须回占位回执（2xx 受理语义，前端据 ok 出队）");
    }

    /**
     * 对抗验收 BE-2（must-fix）回归：同 opId 的两个请求真正并发（前端 boot 回拨/超时重发可造成）时，
     * 查-执行-入账整段持库锁串行——后到者必须命中台账回放，动作只执行一次、台账只有一行。
     */
    @Test
    void concurrentSameOpIdExecutesActionExactlyOnce() throws Exception {
        Store store = makeStoreThrows();
        AtomicInteger runs = new AtomicInteger();
        java.util.concurrent.CountDownLatch go = new java.util.concurrent.CountDownLatch(1);
        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        java.util.concurrent.Future<Object> a = pool.submit(() -> {
            go.await();
            return store.dedupRun("op-race", "POST /api/courses/{id}/review", () -> {
                runs.incrementAndGet();
                return Map.of("tries", 1L, "ok", true);
            });
        });
        java.util.concurrent.Future<Object> b = pool.submit(() -> {
            go.await();
            return store.dedupRun("op-race", "POST /api/courses/{id}/review", () -> {
                runs.incrementAndGet();
                return Map.of("tries", 2L, "ok", true); // 谁被当成"首次"不重要，但动作绝不能跑两遍
            });
        });
        go.countDown();
        Object ra = a.get(), rb = b.get();
        pool.shutdown();
        assertEquals(1, runs.get(), "同 opId 并发双发只允许一次真实执行（spec：MUST NOT 二次产生增量）");
        assertEquals(Json.dumps(ra), Json.dumps(rb), "并发双方拿到的响应必须一致");
        assertEquals(1, ledgerRowsThrows(store));
    }

    /**
     * 对抗验收 BE-5（note，顺手修）：台账按 op_id+route 双键比对——坏客户端跨端点复用同一 opId 时，
     * 后到的另一个端点照常执行（不被别的路由的缓存响应劫持成"假成功"）；同端点重放仍精确回放。
     */
    @Test
    void sameOpIdDifferentRoutesAreNotCrossReplayed() {
        Store store = makeStoreThrows();
        AtomicInteger runs = new AtomicInteger();
        assertEquals("created", store.dedupRun("op-multi", "POST /api/threads", () -> {
            runs.incrementAndGet();
            return "created";
        }));
        assertEquals("deleted", store.dedupRun("op-multi", "DELETE /api/fragments/1", () -> {
            runs.incrementAndGet();
            return "deleted";
        }), "不同 route 的同 opId 必须独立执行，不得回放错误端点的响应");
        assertEquals("created", store.dedupRun("op-multi", "POST /api/threads", () -> {
            throw new AssertionError("同 op_id+route 重放必须命中首次入账的响应");
        }), "回放取的是【入账那次 route】的响应");
        assertEquals(2, runs.get());
    }

    /**
     * 对抗验收 BE-3（should-fix）：入账事务顺带清超 90 天留存期的旧行；启动 init 同样兜底。
     * 表不再无限增长挤占用户配额（UserEnvs.usedBytes 把这些页计入 64MB 门）。
     */
    @Test
    void ledgerPrunesRowsOlderThanRetention() throws Exception {
        Store store = makeStoreThrows();
        long stale = System.currentTimeMillis() - 91L * 24 * 60 * 60 * 1000;
        try (Connection conn = DriverManager.getConnection("jdbc:sqlite:" + store.getPath());
             java.sql.PreparedStatement ps = conn.prepareStatement(
                     "INSERT INTO op_ledger(op_id,route,response,created) VALUES(?,?,?,?)")) {
            ps.setString(1, "op-ancient");
            ps.setString(2, "r/old");
            ps.setString(3, "{}");
            ps.setLong(4, stale);
            ps.executeUpdate();
        }
        assertEquals(1, ledgerRows(store));
        store.dedupRun("op-fresh", "r/new", () -> Map.of("ok", true));
        assertEquals(1, ledgerRowsThrows(store), "入账时超期台账行必须被清掉，新行保留");
        AtomicInteger runs = new AtomicInteger();
        store.dedupRun("op-ancient", "r/old", () -> {
            runs.incrementAndGet();
            return "again";
        });
        assertEquals(1, runs.get(), "被清理的超期 opId 视同台账从未见过：重放按新操作执行（无劫持、无双计前提不成立即正常走）");
    }

    // 小工具：让断言失败从 IOException 包装里透出来，保持测试体干净。
    private static Store makeStoreThrows() {
        try {
            return makeStore();
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    private static long ledgerRowsThrows(Store store) {
        try {
            return ledgerRows(store);
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }
}
