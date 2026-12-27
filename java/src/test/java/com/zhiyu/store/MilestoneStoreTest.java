package com.zhiyu.store;

import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 里程碑后端真值面（openspec milestone-streak 组 1.4）：三判定钩子的首次唯一性、
 * 险胜计入/休庭不计、R≥0.6 答对不算复活、示例课三键全免疫、静默回填与回填后的
 * 实时不重复，以及 ebb 公式与 public/tide.js 的对齐夹具。
 */
class MilestoneStoreTest {

    static final String TEXT_A = "机会成本是被放弃的最佳替代方案的价值。沉没成本是已经产生且无法收回的成本。";
    static final String QUOTE_A = "机会成本是被放弃的最佳替代方案的价值。";

    private static Map<String, Object> m(Object... kv) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            out.put((String) kv[i], kv[i + 1]);
        }
        return out;
    }

    private static Path dbPath() throws Exception {
        return Files.createTempDirectory("zhiyu-milestone").resolve("zhiyu.db3");
    }

    private static String createCourse(Store store, String name, Integer sample) {
        Map<String, Object> data = m("name", name, "cover", 1, "exam", "2026-12-30", "goal", 80, "minutes", 30);
        if (sample != null) {
            data.put("sample", sample);
        }
        return (String) store.createCourse(data).get("id");
    }

    /** 带资料与一个考点（闪卡）的课程，供碎片锚定与复习记账复用。 */
    private static String courseWithSourceAndPoint(Store store, String name, Integer sample) {
        String cid = createCourse(store, name, sample);
        store.addSource(cid, m(
                "source", m("id", "s1", "name", "笔记.md", "type", "notes",
                        "pages", List.of(m("label", "第 1 页", "text", TEXT_A))),
                "cards", List.of(m("title", "机会成本", "section", "第一章", "reason", "重点标注",
                        "body", QUOTE_A, "question", "什么是机会成本？", "answer", QUOTE_A,
                        "blank", "机会成本是____的最佳替代方案的价值。", "key", "被放弃", "choices", List.of(),
                        "quote", QUOTE_A, "sourceId", "s1", "page", 0, "priority", 3)),
                "sourceOnly", false));
        return cid;
    }

    private static String addFragment(Store store, String cid) {
        return (String) store.addFragment(m("courseId", cid, "sourceId", "s1", "page", 0,
                "quote", QUOTE_A)).get("id");
    }

    private static List<Object> rounds(String text) {
        return List.of(m("text", text));
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> milestones(Store store) {
        return (Map<String, Object>) store.workspace().get("milestones");
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> courses(Map<String, Object> ws) {
        return (List<Map<String, Object>>) ws.get("courses");
    }

    private static long ts(Map<String, Object> ms, String key) {
        Map<String, Object> v = (Map<String, Object>) ms.get(key);
        return v == null ? -1 : ((Number) v.get("ts")).longValue();
    }

    @Test
    @SuppressWarnings("unchecked")
    void courtWinAndThreadCloseRecordFirstTimeOnlyAndSurviveRollback() throws Exception {
        Store store = new Store(dbPath());
        // 空库也带形状：顶层键在场且为空对象（跨路契约）
        Map<String, Object> fresh = milestones(store);
        assertNotNull(fresh, "workspace 必须始终携带 milestones 字段");
        assertTrue(fresh.isEmpty());

        String cid = courseWithSourceAndPoint(store, "经济学", null);
        String fid = addFragment(store, cid);
        Map<String, Object> thread = store.createThread(m("title", "成本线索", "fragmentIds", List.of(fid)));
        String tid = (String) thread.get("id");

        // 有碎片有判决但无主张：闭环不成立；休庭待考不是胜诉
        store.addDebate(tid, rounds("双方陈述完毕"), "休庭待考");
        assertTrue(milestones(store).isEmpty(), "休庭待考不记胜诉，无主张不记闭环");

        // 补主张：闭环成立（先判决后补主张的反向路径由 updateThread 钩子接住）
        store.updateThread(tid, m("claim", "机会成本影响决策"));
        Map<String, Object> afterClaim = milestones(store);
        assertEquals(List.of(Store.MS_THREAD_CLOSE), new ArrayList<>(afterClaim.keySet()));
        Map<String, Object> close = (Map<String, Object>) afterClaim.get(Store.MS_THREAD_CLOSE);
        assertEquals(LocalDate.now().toString(), close.get("day"), "day 为 ts 换算的本地日");
        assertTrue(((Number) close.get("ts")).longValue() > 0);

        // 险胜计入胜诉
        store.addDebate(tid, rounds("咬碎贝齿赢下来"), "险胜");
        Map<String, Object> afterNarrow = milestones(store);
        assertEquals(List.of(Store.MS_THREAD_CLOSE, Store.MS_COURT_WIN), new ArrayList<>(afterNarrow.keySet()),
                "键序按契约叙事序");
        long winTs = ts(afterNarrow, Store.MS_COURT_WIN);
        assertTrue(winTs > 0);

        // 再次胜诉：不改写首达时刻（首次唯一性）
        store.addDebate(tid, rounds("又赢了一次"), "胜");
        Map<String, Object> afterSecond = milestones(store);
        assertEquals(winTs, ts(afterSecond, Store.MS_COURT_WIN), "后续胜诉不覆盖首次 at_ms");
        assertEquals(ts(afterNarrow, Store.MS_THREAD_CLOSE), ts(afterSecond, Store.MS_THREAD_CLOSE));

        // 回退主张不删里程碑（"历史发生过"语义，design 已接受）
        store.updateThread(tid, m("claim", ""));
        assertEquals(winTs, ts(milestones(store), Store.MS_COURT_WIN));
        assertTrue(milestones(store).containsKey(Store.MS_THREAD_CLOSE));
    }

    @Test
    void revivalRequiresRealSinkingNotMerelyDue() throws Exception {
        Store store = new Store(dbPath());
        String cid = courseWithSourceAndPoint(store, "记忆课", null);
        String pid = pointId(store, 0);

        store.recordReview(cid, m("pointId", pid, "ok", true, "day", "2026-05-01"));
        assertTrue(milestones(store).isEmpty(), "首次作答没有前置状态，谈不上复活");

        store.recordReview(cid, m("pointId", pid, "ok", true, "day", "2026-05-02"));
        assertTrue(milestones(store).isEmpty(), "R=e^(-0.5)≈0.6065≥0.6：仅到期的按时复习不算复活");

        store.recordReview(cid, m("pointId", pid, "ok", false, "answer", "忘了", "day", "2026-05-03"));
        assertTrue(milestones(store).isEmpty(), "答错永不记复活");

        // 答错把 day 推进到 05-03 后沉没 58 天再答对：真值判定只认 day 字段（对抗评审 BE-2），
        // S=2/2=1 → R=e^(-58)<0.6 → 真复活。日期的过去性保证任何时点跑测都不触 BE-3 的未来日钳制。
        store.recordReview(cid, m("pointId", pid, "ok", true, "day", "2026-06-30"));
        assertTrue(milestones(store).containsKey(Store.MS_REVIVAL),
                "答对前 R<0.6（真沉没）才记首次复活");
        // 再次沉后答对：键与首达时刻不动
        long revivalTs = ts(milestones(store), Store.MS_REVIVAL);
        store.recordReview(cid, m("pointId", pid, "ok", true, "day", "2026-07-15"));
        assertEquals(revivalTs, ts(milestones(store), Store.MS_REVIVAL));
    }

    private static String pointId(Store store, int courseIndex) {
        Map<String, Object> ws = store.workspace();
        List<?> points = (List<?>) courses(ws).get(courseIndex).get("points");
        return (String) ((Map<?, ?>) points.get(0)).get("id");
    }

    @Test
    void sampleCoursesAreImmuneToAllThreeKeys() throws Exception {
        Store store = new Store(dbPath());
        // sample=0 也算示例课（created_from_sample 非空即示例，与前端 c.sample != null 同口径）
        String cid = courseWithSourceAndPoint(store, "示例课", 0);
        String fid = addFragment(store, cid);
        Map<String, Object> thread = store.createThread(m("title", "示例线索", "claim", "示例主张",
                "fragmentIds", List.of(fid)));
        store.addDebate((String) thread.get("id"), rounds("赢了"), "胜");
        store.recordReview(cid, m("pointId", pointId(store, 0), "ok", true, "day", "2026-11-01"));
        store.recordReview(cid, m("pointId", pointId(store, 0), "ok", true, "day", "2026-12-27"));
        assertTrue(milestones(store).isEmpty(), "示例课的闭环/胜诉/复活一律不写里程碑");

        // 空表重开同样回填不出示例数据（D5 SQL join 剔 sample）
        Path path = store.getPath();
        new Store(path);
        assertTrue(milestones(new Store(path)).isEmpty(), "回填对示例课三键同样免疫");
    }

    @Test
    @SuppressWarnings("unchecked")
    void backfillRebuildsFirstEventsSilentlyAndRealtimeDoesNotDuplicate() throws Exception {
        Path path = dbPath();
        Store store = new Store(path);
        String cid = courseWithSourceAndPoint(store, "旧档课", null);
        String fid = addFragment(store, cid);
        Map<String, Object> thread = store.createThread(m("title", "老线索", "claim", "老主张",
                "fragmentIds", List.of(fid)));
        String tid = (String) thread.get("id");
        store.addDebate(tid, rounds("当年的险胜"), "险胜");
        store.recordReview(cid, m("pointId", pointId(store, 0), "ok", true, "day", "2026-04-01"));
        store.recordReview(cid, m("pointId", pointId(store, 0), "ok", true, "day", "2026-06-01"));
        long winTs = ts(milestones(store), Store.MS_COURT_WIN);
        long closeTs = ts(milestones(store), Store.MS_THREAD_CLOSE);

        // 判决留档时间即回填取数（threads/debates 里读得到）；实时钩子与 INSERT 各调一次 nowMs，
        // 允许毫秒级漂移——回填后必须逐字等于该 created，见下。
        List<Map<String, Object>> threads = (List<Map<String, Object>>) store.workspace().get("threads");
        List<Object> debates = (List<Object>) threads.stream().filter(t -> tid.equals(t.get("id")))
                .findFirst().orElseThrow().get("debates");
        long debateCreated = ((Number) ((Map<String, Object>) debates.get(0)).get("created")).longValue();
        assertTrue(Math.abs(winTs - debateCreated) < 5_000, "实时胜诉时刻≈判决时刻");
        assertTrue(Math.abs(closeTs - debateCreated) < 5_000);

        // 模拟"启用前的存量库"：抹掉里程碑表内容与启用重放哨兵（BE-7：哨兵在场时空表不再重扫，
        // 抹哨兵才是"首次启用"的真实语境）后重开 → init 静默回填
        try (Connection conn = DriverManager.getConnection("jdbc:sqlite:" + path);
             Statement st = conn.createStatement()) {
            st.execute("DELETE FROM milestones");
            st.execute("DELETE FROM meta WHERE key='milestones_backfill_done'");
        }
        Store reopened = new Store(path);
        Map<String, Object> ms = milestones(reopened);
        assertEquals(List.of(Store.MS_THREAD_CLOSE, Store.MS_COURT_WIN, Store.MS_REVIVAL),
                new ArrayList<>(ms.keySet()), "回填把三件历史首次全部如实补回");
        assertEquals(debateCreated, ts(ms, Store.MS_COURT_WIN), "回填 at_ms 取历史判决时刻而非今天");
        assertEquals(debateCreated, ts(ms, Store.MS_THREAD_CLOSE));
        assertEquals(LocalDate.now().toString(), ((Map<String, Object>) ms.get(Store.MS_REVIVAL)).get("day"),
                "复活由 attempts.created 换算，实时作答即今天");

        // 回填后实时判定继续挂载但绝不重复/改写（INSERT OR IGNORE 兜住一切时序）
        reopened.addDebate(tid, rounds("又赢一次"), "胜");
        reopened.recordReview(cid, m("pointId", pointId(reopened, 0), "ok", true, "day", "2026-07-15"));
        Map<String, Object> after = milestones(reopened);
        assertEquals(ts(ms, Store.MS_COURT_WIN), ts(after, Store.MS_COURT_WIN));
        assertEquals(ts(ms, Store.MS_THREAD_CLOSE), ts(after, Store.MS_THREAD_CLOSE));
        assertEquals(ts(ms, Store.MS_REVIVAL), ts(after, Store.MS_REVIVAL));
    }

    @Test
    @SuppressWarnings("unchecked")
    void backupCarriesMilestonesBeyondFiveDebateWindow() throws Exception {
        // 对抗评审 BE-1（must-fix）复现钉死：判决导出面每线程只带最近 5 份——首胜滑出窗口后
        // "删表重放"找不回它。里程碑必须逐字随备份走，还原后毫秒原值分毫不差。
        Path path = dbPath();
        Store store = new Store(path);
        String cid = courseWithSourceAndPoint(store, "档案课", null);
        String fid = addFragment(store, cid);
        String tid = (String) store.createThread(m("title", "老线索", "claim", "老主张",
                "fragmentIds", List.of(fid))).get("id");
        store.addDebate(tid, rounds("第一次赢"), "胜");
        long winTs = ts(milestones(store), Store.MS_COURT_WIN);
        long closeTs = ts(milestones(store), Store.MS_THREAD_CLOSE);
        assertTrue(winTs > 0 && closeTs > 0);
        // 把首胜挤出 5 条窗口：同线程再留 5 份"休庭待考"
        for (int i = 0; i < 5; i++) {
            store.addDebate(tid, rounds("第 " + (i + 1) + " 次没打赢"), "休庭待考");
        }
        Map<String, Object> backup = store.exportBackup();
        Map<String, Object> data = (Map<String, Object>) backup.get("data");
        assertTrue(data.containsKey("milestones"), "备份导出面逐字携带里程碑（跨路契约形状 {day,ts}）");
        Map<String, Object> exported = (Map<String, Object>) data.get("milestones");
        assertEquals(winTs, ((Number) ((Map<String, Object>) exported.get(Store.MS_COURT_WIN)).get("ts")).longValue());

        Store other = new Store(dbPath());
        Map<String, Object> restored = other.importBackup(backup);
        Map<String, Object> ms = (Map<String, Object>) restored.get("milestones");
        assertEquals(winTs, ts(ms, Store.MS_COURT_WIN),
                "首胜滑出判决窗口仍如实还原：原值优先，回填只补漏");
        assertEquals(closeTs, ts(ms, Store.MS_THREAD_CLOSE));
        assertTrue(other.exportBackup().toString().contains(Store.MS_COURT_WIN));
    }

    @Test
    void staleRestoreWithoutMilestonesFieldStillBackfillsWhatItCan() throws Exception {
        // 旧备份（无 milestones 字段）向后兼容：还原照常成功，窗口内历史由重放补出。
        Path path = dbPath();
        Store store = new Store(path);
        String cid = courseWithSourceAndPoint(store, "旧档课", null);
        String fid = addFragment(store, cid);
        String tid = (String) store.createThread(m("title", "旧线索", "claim", "旧主张",
                "fragmentIds", List.of(fid))).get("id");
        store.addDebate(tid, rounds("赢一把"), "胜");
        Map<String, Object> backup = store.exportBackup();
        ((Map<String, Object>) backup.get("data")).remove("milestones"); // 伪装成旧版备份
        Store other = new Store(dbPath());
        Map<String, Object> restored = other.importBackup(backup);
        @SuppressWarnings("unchecked")
        Map<String, Object> ms = (Map<String, Object>) restored.get("milestones");
        assertTrue(ms.containsKey(Store.MS_COURT_WIN) && ms.containsKey(Store.MS_THREAD_CLOSE),
                "无原值时重放兜底（判决在 5 条窗口内找得回）");
    }

    @Test
    void dateLikeAnswerCannotFabricateRevival() throws Exception {
        // 对抗评审 BE-2 钉死：答错时 last 存的是答案原话——法考里"填年份/日期"是常态，
        // 日期形答案曾被当成"上次练习日"把按时复习（R≥0.6）翻成 R≈0 误报复活。真值只认 day。
        Store store = new Store(dbPath());
        String cid = courseWithSourceAndPoint(store, "法制史课", null);
        String pid = pointId(store, 0);
        store.recordReview(cid, m("pointId", pid, "ok", true, "day", "2026-05-01"));
        store.recordReview(cid, m("pointId", pid, "ok", true, "day", "2026-05-02"));
        store.recordReview(cid, m("pointId", pid, "ok", true, "day", "2026-05-03"));
        // 答错但答案恰为日期形：miss=1 后 S=2^3/2=4，断档仅 1 天的按时答对 R=e^(-0.25)≈0.78≥0.6
        store.recordReview(cid, m("pointId", pid, "ok", false, "answer", "2020-05-01", "day", "2026-05-10"));
        store.recordReview(cid, m("pointId", pid, "ok", true, "day", "2026-05-11"));
        assertTrue(milestones(store).isEmpty(), "日期形答案不得把按时复习翻成复活（spec 红线）");
        // 真沉没（3 个多月断档）答对：照常记
        store.recordReview(cid, m("pointId", pid, "ok", true, "day", "2026-08-01"));
        assertTrue(milestones(store).containsKey(Store.MS_REVIVAL), "day 口径的真沉没复活不受影响");
    }

    @Test
    void futureDayPayloadIsClampedToServerToday() throws Exception {
        // 对抗评审 BE-3 钉死：day 只过 Check.day（历法合法）不验 ≤ 今天——未来日不得虚增 t
        // 自造"沉没"。真值判定钳制到服务端本地日：连答三天稳一点（S=8），谎报一年后作答，
        // 钳后 t=1 → R=e^(-1/8)≈0.88≥0.6，不构成复活。不钳则 t≈366 → R≈0 假键立现。
        // dayNum 是 tide.js 的 m*31+d 近似口径，月首几天跨月差会虚大——固定取同月内连日，
        // 月初 1-3 号不具备该窗口（月末 12-14 的月首差=4 → 稳点也会按公式真沉），跳过不误导。
        org.junit.jupiter.api.Assumptions.assumeTrue(LocalDate.now().getDayOfMonth() >= 4,
                "月初窗口内日序近似会吞掉谎报与被谎报的边界，本钉桩在非月初日运行");
        Store store = new Store(dbPath());
        String cid = courseWithSourceAndPoint(store, "时钟课", null);
        String pid = pointId(store, 0);
        LocalDate today = LocalDate.now();
        for (int back = 3; back >= 1; back--) {
            store.recordReview(cid, m("pointId", pid, "ok", true, "day", today.minusDays(back).toString()));
        }
        assertTrue(milestones(store).isEmpty(), "同月连答本身不该出复活键");
        store.recordReview(cid, m("pointId", pid, "ok", true, "day", today.plusYears(1).toString()));
        assertTrue(milestones(store).isEmpty(), "未来日钳制到服务端今：稳点谎报远期不算复活");
    }

    @Test
    void sampleTaintFollowsLiveFragmentsAndIsPinned() throws Exception {
        // 对抗评审 BE-4 采纳语义 (a) 钉死：污染按线程当前挂着的碎片动态判定——用户删掉示例碎片后
        // 该线程视为自己的线程，其后的胜诉照常落键（注释与 design"不改既有列语义"同源）。
        Store store = new Store(dbPath());
        String cid = courseWithSourceAndPoint(store, "示例课", 0);
        String fid = addFragment(store, cid);
        String tid = (String) store.createThread(m("title", "示例旅程线索", "fragmentIds", List.of(fid))).get("id");
        store.addDebate(tid, rounds("示例里打赢"), "胜");
        assertTrue(milestones(store).isEmpty(), "示例在场期间三键全免疫");
        assertTrue(store.deleteFragment(fid));
        store.addDebate(tid, rounds("拆干净后自己又打赢一次"), "险胜");
        Map<String, Object> ms = milestones(store);
        assertEquals(List.of(Store.MS_COURT_WIN), new ArrayList<>(ms.keySet()),
                "示例碎片拆除后线程按真实线程处理：只记拆后新发生的胜诉（无主张故闭环仍不出）");
    }

    @Test
    @SuppressWarnings("unchecked")
    void enablementReplayRunsOncePerDatabaseButRestoreAlwaysRebuilds() throws Exception {
        // 对抗评审 BE-7 钉死：启用重放每库只跑一次（meta 哨兵）——无里程碑的账户不再每次启动全量
        // 重扫；备份还原走显式重放，不受哨兵约束。
        Path path = dbPath();
        Store store = new Store(path);
        String cid = courseWithSourceAndPoint(store, "哨兵课", null);
        String fid = addFragment(store, cid);
        String tid = (String) store.createThread(m("title", "线索", "claim", "主张",
                "fragmentIds", List.of(fid))).get("id");
        store.addDebate(tid, rounds("胜诉"), "胜");
        long winTs = ts(milestones(store), Store.MS_COURT_WIN);
        Map<String, Object> backup = store.exportBackup();

        // 抹表但留哨兵 → 重开：不再重放（证明哨兵在场时"空表"不触发全量扫描）
        try (Connection conn = DriverManager.getConnection("jdbc:sqlite:" + path);
             Statement st = conn.createStatement()) {
            st.execute("DELETE FROM milestones");
        }
        Store reopened = new Store(path);
        assertTrue(milestones(reopened).isEmpty(), "哨兵在场：空表启动不再重扫（BE-7）");

        // 还原显式重放：导入原值优先落键，与哨兵无关
        reopened.importBackup(backup);
        assertEquals(winTs, ts(milestones(reopened), Store.MS_COURT_WIN), "还原路径不受哨兵约束");
    }

    @Test
    void ebbFormulaMatchesTideJsFixtures() {
        // S=2、t=26：R=e^-13（last 为答案原话时退到 day 字段，与 tide.js isDay 判别一致）
        assertEquals(Math.exp(-13.0), Store.msEbbR("这题我答错了", "2026-12-01", 1, 0, "2026-12-27"), 1e-12);
        // 月长近似的日序差：02-28→03-01 在 tide.js 里是 4 号差（m*31+d 口径），不是 1 也不是 2
        assertEquals(Math.exp(-4.0 / 3.75), Store.msEbbR("2026-02-28", "2026-01-01", 5, 3, "2026-03-01"), 1e-12);
        // clamp 边界：correct=10 按 5 计（2^5=32→30），miss=3 封底后 S=30/8=3.75，同日 t=0 → R=1
        assertEquals(1.0, Store.msEbbR("2026-12-01", "2026-12-01", 10, 10, "2026-12-01"), 1e-12);
        // S 封底 0.5：correct=0、miss=3 → S=max(0.5, 1/8)=0.5，t=1 → e^-2
        assertEquals(Math.exp(-2.0), Store.msEbbR("2026-12-01", null, 0, 3, "2026-12-02"), 1e-12);
        // 无任何可行日 → null（首答前没有潮汐）
        assertNull(Store.msEbbR(null, "", 0, 0, "2026-12-11"));
        assertNull(Store.msEbbR("2026-12-01", "2026-12-01", 1, 0, null));
        // 到期线口径：t=1、S=2 恰好 R≈0.6065 —— 不算沉（按时复习误报防线）
        Double boundary = Store.msEbbR("2026-12-01", null, 1, 0, "2026-12-02");
        assertNotNull(boundary);
        assertTrue(boundary >= 0.6, "e^(-0.5) 必须按 tide.js 同式落在 0.6 之上");
        // dayNum 复刻字面对齐
        assertEquals(2026 * 372 + 12 * 31 + 1, Store.msDayNum("2026-12-01"));
    }
}
