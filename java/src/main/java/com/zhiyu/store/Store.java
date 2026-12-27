package com.zhiyu.store;

import com.zhiyu.Problem;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.Supplier;
import java.util.regex.Pattern;

/**
 * Port of store.py's Store class: SQLite-backed persistence with the exact
 * column names, stored JSON text form, dict key order, sort order and Chinese
 * error messages of the python implementation, so both read the same file.
 */
public class Store {

    private final Path path;
    private final ReentrantLock lock = new ReentrantLock();

    public Store() {
        this(defaultDbPath());
    }

    public Store(Path path) {
        this.path = path;
        if (!path.toString().equals(":memory:")) {
            try {
                if (path.getParent() != null) {
                    Files.createDirectories(path.getParent());
                }
            } catch (IOException e) {
                throw new Problem("无法创建数据目录。", 500);
            }
        }
        init();
    }

    public Path getPath() {
        return path;
    }

    public static Path defaultDbPath() {
        String dir = System.getProperty("ZHIYU_DATA_DIR");
        if (dir == null) {
            dir = System.getenv("ZHIYU_DATA_DIR");
        }
        dir = dir == null ? "" : dir.trim();
        Path base = dir.isEmpty() ? Paths.get("data") : Paths.get(dir);
        return base.resolve("zhiyu.db3");
    }

    private Connection connect() throws SQLException {
        Connection conn = DriverManager.getConnection("jdbc:sqlite:" + path);
        try (Statement st = conn.createStatement()) {
            st.execute("PRAGMA foreign_keys = ON");
            st.execute("PRAGMA busy_timeout = 15000");
        }
        return conn;
    }

    private interface Tx {
        void run(Connection conn) throws SQLException;
    }

    private interface Query<T> {
        T run(Connection conn) throws SQLException;
    }

    private void tx(Tx action) {
        lock.lock();
        try (Connection conn = connect()) {
            conn.setAutoCommit(false);
            try {
                action.run(conn);
                conn.commit();
            } catch (SQLException | RuntimeException e) {
                try {
                    conn.rollback();
                } catch (SQLException ignored) {
                }
                throw e instanceof Problem p ? p : new Problem(e.getMessage(), 500);
            }
        } catch (SQLException e) {
            throw new Problem("本机服务处理失败，请稍后重试。", 500);
        } finally {
            lock.unlock();
        }
    }

    private <T> T read(Query<T> query) {
        try (Connection conn = connect()) {
            return query.run(conn);
        } catch (SQLException e) {
            throw new Problem("本机服务处理失败，请稍后重试。", 500);
        }
    }

    /**
     * Multi-statement reads run inside one deferred transaction so a background
     * writer cannot interleave changes between the SELECTs (WAL snapshot).
     */
    private <T> T readTx(Query<T> query) {
        try (Connection conn = connect()) {
            conn.setAutoCommit(false);
            try {
                T out = query.run(conn);
                conn.commit();
                return out;
            } catch (SQLException | RuntimeException e) {
                try {
                    conn.rollback();
                } catch (SQLException ignored) {
                }
                throw e instanceof Problem p ? p : new Problem(e.getMessage(), 500);
            }
        } catch (SQLException e) {
            throw new Problem("本机服务处理失败，请稍后重试。", 500);
        }
    }

    private static String metaValue(Connection conn, String key, String def) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement("SELECT value FROM meta WHERE key=?")) {
            ps.setString(1, key);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? rs.getString(1) : def;
            }
        }
    }

    private void init() {
        lock.lock();
        try (Connection conn = connect(); Statement st = conn.createStatement()) {
            st.execute("PRAGMA journal_mode = WAL");
            String schema = readSchema();
            for (String statement : schema.split(";")) {
                if (!statement.isBlank()) {
                    st.execute(statement);
                }
            }
            // 存量库补列：schema.sql 只负责建表，新增字段在这里幂等补齐。
            ensureColumn(conn, "threads", "claim", "ALTER TABLE threads ADD COLUMN claim TEXT NOT NULL DEFAULT ''");
            ensureColumn(conn, "threads", "open_json", "ALTER TABLE threads ADD COLUMN open_json TEXT NOT NULL DEFAULT '[]'");
            ensureColumn(conn, "thread_fragments", "role", "ALTER TABLE thread_fragments ADD COLUMN role TEXT NOT NULL DEFAULT ''");
            ensureColumn(conn, "thread_fragments", "why", "ALTER TABLE thread_fragments ADD COLUMN why TEXT NOT NULL DEFAULT ''");
            ensureColumn(conn, "fragments", "self_ok", "ALTER TABLE fragments ADD COLUMN self_ok INTEGER NOT NULL DEFAULT 0");
            ensureColumn(conn, "fragments", "self_next", "ALTER TABLE fragments ADD COLUMN self_next INTEGER NOT NULL DEFAULT 0");
            ensureColumn(conn, "debates", "boosts", "ALTER TABLE debates ADD COLUMN boosts INTEGER NOT NULL DEFAULT 0");
            ensureColumn(conn, "threads", "case_no", "ALTER TABLE threads ADD COLUMN case_no INTEGER NOT NULL DEFAULT 0");
            backfillCaseNos(conn);
            // 启动即清超期台账（对抗验收 BE-3）：常规清理挂在 dedupRun 入账事务里，这里兜存量与低频写账户。
            pruneLedger(conn, nowMs());
            // 里程碑启用回填（openspec milestone-streak design D5）：表为空且未记哨兵时对该库存量做一次
            // 静默重放，老账户上线首日档案即真实完整；回填只写表、不产事件，前端 toast 只跟现场事务挂钩，天然不弹。
            // 对抗评审 BE-7：空表不再是唯一判据——真无里程碑的账户每次启动/每次开壳只扫这一次
            // （backfillMilestones 收尾落 milestones_backfill_done 哨兵），此后启动 O(1)；
            // 备份还原（replaceWithV1/V2）仍显式重放，不受哨兵约束。
            try (Statement ms = conn.createStatement();
                 ResultSet seen = ms.executeQuery("SELECT 1 FROM milestones LIMIT 1")) {
                if (!seen.next()) {
                    boolean replayed;
                    try (PreparedStatement ps = conn.prepareStatement(
                            "SELECT 1 FROM meta WHERE key='milestones_backfill_done'");
                         ResultSet done = ps.executeQuery()) {
                        replayed = done.next();
                    }
                    if (!replayed) {
                        backfillMilestones(conn);
                    }
                }
            } catch (SQLException legacy) {
                // 回填失败绝不阻塞启动：三键自启用日起由实时判定继续补记（宁缺毋滥，不虚报）。
            }
        } catch (SQLException | IOException e) {
            throw new Problem("数据库初始化失败。", 500);
        } finally {
            lock.unlock();
        }
    }

    private static String readSchema() throws IOException {
        try (InputStream in = Store.class.getResourceAsStream("/schema.sql")) {
            if (in == null) {
                throw new IOException("schema.sql missing");
            }
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    /** 幂等加列：列已存在或旧库无法升级时都不阻断启动，页面按缺字段回退渲染。 */
    private static void ensureColumn(Connection conn, String table, String column, String ddl) {
        try (Statement st = conn.createStatement()) {
            boolean has = false;
            try (ResultSet rs = st.executeQuery("PRAGMA table_info(" + table + ")")) {
                while (rs.next()) {
                    has |= column.equalsIgnoreCase(rs.getString("name"));
                }
            }
            if (!has) {
                st.execute(ddl);
            }
        } catch (SQLException ignored) {
        }
    }

    /** 读列失败按默认值回退，兼容迁移未完成前的旧库。 */
    private static String text(ResultSet rs, String column, String def) throws SQLException {
        try {
            String value = rs.getString(column);
            return value == null ? def : value;
        } catch (SQLException e) {
            return def;
        }
    }

    /** 读数值列失败按默认值回退，兼容迁移未完成前的旧库。 */
    private static long number(ResultSet rs, String column, long def) throws SQLException {
        try {
            long value = rs.getLong(column);
            return rs.wasNull() ? def : value;
        } catch (SQLException e) {
            return def;
        }
    }

    static String newId(String prefix) {
        return prefix + UUID.randomUUID().toString().replace("-", "");
    }

    static long nowMs() {
        return System.currentTimeMillis();
    }

    private static String addDays(String day, long days) {
        return LocalDate.parse(day).plusDays(days).toString();
    }

    // -------------------------------------------------------------- op_ledger

    /**
     * 台账响应体帽（对抗验收 BE-4 修正）：按【UTF-8 字节】计量——原实现数 Java char，
     * 4096 个汉字≈12KB，帽等于没帽。取值 512KB：白名单端点真实最大响应是 threads 全量
     * 投影（成员 200×why500 的字段帽上限折算 ≈300KB），512KB 保证"重放返回与首次一致的
     * 成功响应"（spec MUST）在一切现实路径上成立；design D6 原文的 4KB 帽会让大碎片/
     * 大线索的超限响应走占位回执，偏离已记录到实施汇报（协调者同步 design 文案）。
     */
    private static final int LEDGER_BODY_LIMIT = 512 * 1024;

    /**
     * 台账留存期（对抗验收 BE-3）：每次入账顺带清超期行，Store.init 再兜一次存量。
     * outbox 前端帽 500 条 + 时间留存的组合让表恒有上界——原来无清理时 op_ledger 行数≈
     * 白名单写次数、4KB+ 响应随行堆积，计入 UserEnvs.usedBytes 配额却永不回落，长命账户会
     * 被自己删得干净的可见数据反锁在 403 门外。90 天远超队列现实存活期（重放靠
     * boot/回前台/online 触发），超期后同 opId 重放按"服务端从未见过"重新执行——语义安全，
     * 因为那条响应早就不是任何重试方要核对的对象了。
     */
    private static final long LEDGER_RETENTION_MS = 90L * 24 * 60 * 60 * 1000;

    /**
     * 响应体超限时的占位回执：台账里没有真响应，回放时【绝不重算】——重算会对
     * review 这类强时序写二次计入（tries/streak/attempts 翻倍），正是 D6 要防的事。
     * 因此命中占位行时返回本回执，语义为"该操作此前已被受理"，客户端按 2xx 出队、
     * 随后 refresh() 以服务端真值覆盖界面。帽升到 512KB（见 LEDGER_BODY_LIMIT）后，本分支
     * 只在响应异常膨胀（>512KB，白名单端点正常不可达）时触发，纯存储自卫兜底。
     */
    public static final String LEDGER_OVERSIZE_RESPONSE = "{\"offline_dedup\":\"oversize\",\"ok\":true}";

    /**
     * 离线写去重执行器（openspec offline-mode，design D6）：
     * <ul>
     * <li>{@code opId} 为空 → 不碰台账，直接执行——不带 X-Op-Id 的请求行为逐字节不变；</li>
     * <li>命中台账（op_id 且 route 同时相等）→ 原样回放缓存的 response，不改任何业务表；</li>
     * <li>未命中 → 执行动作，再把响应体写入台账（超 512KB 存占位标记，见
     * {@link #LEDGER_OVERSIZE_RESPONSE} 的注释）。</li>
     * </ul>
     * 动作抛 Problem（400/404/409…）时不写台账：失败的操作允许原 opId 重放重试。
     *
     * <p>并发边界（对抗验收 BE-2 must-fix 修复）：整段【查→执行→入账】持本库实例锁——
     * 原实现三步各自独立、查段无锁，"客户端 boot 回拨 sending / 超时重发"造成的同 opId
     * 并行请求会双双通过 SELECT 各自执行（spec 明令 MUST NOT 二次产生增量）。锁可重入，
     * action 内部的 tx() 与本方法同线程嵌套无恙；SQLite 本就是每库单写者，去重段持锁
     * 不额外降低吞吐。route 同键比对（BE-5）：坏客户端跨端点复用 opId 时不再让 A 端点的
     * 缓存响应劫走 B 端点的请求（B 照常执行，不误"成功"）。
     *
     * <p>已知且接受的残余窗口（BE-6，协调者需在 design.md D6 补记为"接受"）：动作事务提交
     * 与台账事务提交之间仍有毫秒级间隙，JVM 恰在此刻被杀/磁盘满时，重放查不到台账会二次
     * 执行。"先占坑后执行"会把故障方向翻成【丢写】——D5 明确判定丢写比双计更不可接受，
     * 故维持现序；彻底闭合需让每条动作把自身写并入台账事务，牵动全部白名单端点，超本件。
     */
    public Object dedupRun(String opId, String route, Supplier<Object> action) {
        if (opId == null || opId.isEmpty()) {
            return action.get();
        }
        lock.lock();
        try {
            String cached = read(conn -> {
                try (PreparedStatement ps = conn.prepareStatement(
                        "SELECT response FROM op_ledger WHERE op_id=? AND route=?")) {
                    ps.setString(1, opId);
                    ps.setString(2, route);
                    try (ResultSet rs = ps.executeQuery()) {
                        return rs.next() ? rs.getString(1) : null;
                    }
                }
            });
            if (cached != null) {
                return Json.parse(cached);
            }
            Object result = action.get();
            String body = Json.dumps(result);
            String stored = body.getBytes(StandardCharsets.UTF_8).length <= LEDGER_BODY_LIMIT ? body : LEDGER_OVERSIZE_RESPONSE;
            long created = nowMs();
            tx(conn -> {
                try (PreparedStatement ps = conn.prepareStatement(
                        "INSERT OR IGNORE INTO op_ledger(op_id,route,response,created) VALUES(?,?,?,?)")) {
                    ps.setString(1, opId);
                    ps.setString(2, route);
                    ps.setString(3, stored);
                    ps.setLong(4, created);
                    ps.executeUpdate();
                }
                pruneLedger(conn, created);
            });
            return result;
        } finally {
            lock.unlock();
        }
    }

    /** 清掉超过留存期的台账行（BE-3）：无索引全表扫，行数被留存期本身钉死，代价可忽略。 */
    private static void pruneLedger(Connection conn, long before) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement("DELETE FROM op_ledger WHERE created<?")) {
            ps.setLong(1, before - LEDGER_RETENTION_MS);
            ps.executeUpdate();
        }
    }

    // ------------------------------------------------------------------ meta

    public String getName() {
        return read(conn -> {
            try (PreparedStatement ps = conn.prepareStatement("SELECT value FROM meta WHERE key='name'");
                 ResultSet rs = ps.executeQuery()) {
                return rs.next() ? rs.getString(1) : "同学";
            }
        });
    }

    public String setName(Object value) {
        String name = Check.text(value, 128, "请填写称呼。");
        tx(conn -> {
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT OR REPLACE INTO meta(key,value) VALUES('name',?)")) {
                ps.setString(1, name);
                ps.executeUpdate();
            }
        });
        return name;
    }

    public boolean isInitialized() {
        return read(conn -> {
            try (PreparedStatement ps = conn.prepareStatement("SELECT value FROM meta WHERE key='initialized'");
                 ResultSet rs = ps.executeQuery()) {
                return rs.next() && "1".equals(rs.getString(1));
            }
        });
    }

    public boolean hasCourses() {
        return read(conn -> {
            try (Statement st = conn.createStatement(); ResultSet rs = st.executeQuery(
                    "SELECT 1 FROM courses LIMIT 1")) {
                return rs.next();
            }
        });
    }

    public boolean courseExists(String id) {
        return read(conn -> fetchCourse(conn, id) != null);
    }

    public List<String> listCourseIds() {
        return read(conn -> {
            List<String> out = new ArrayList<>();
            try (Statement st = conn.createStatement();
                 ResultSet rs = st.executeQuery("SELECT id FROM courses ORDER BY position, rowid")) {
                while (rs.next()) {
                    out.add(rs.getString(1));
                }
            }
            return out;
        });
    }

    // ------------------------------------------------------------- workspace


    public Map<String, Object> workspace() {
        return workspace(false);
    }

    /**
     * 首屏摘要形态：与 workspace() 共用同一套投影骨架（courseDict/pointDict），
     * 只把资料页裁成 label + 页数、把考点正文与讲解去掉，其余字段逐一对全量形态。
     * 备份、迁移、跨实现对等仍走 workspace() 全量形态，两者永不合并。
     */
    public Map<String, Object> workspaceSummary() {
        return workspace(true);
    }

    private Map<String, Object> workspace(boolean summary) {
        return readTx(conn -> {
            List<Map<String, Object>> courses = new ArrayList<>();
            try (Statement st = conn.createStatement();
                 ResultSet rs = st.executeQuery("SELECT * FROM courses ORDER BY position, rowid")) {
                while (rs.next()) {
                    courses.add(courseDict(conn, snapshot(rs), summary));
                }
            }
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("version", 2);
            out.put("name", metaValue(conn, "name", "同学"));
            out.put("initialized", "1".equals(metaValue(conn, "initialized", "")));
            out.put("courses", courses);
            List<Map<String, Object>> fragments = fragments(conn);
            if (!fragments.isEmpty()) {
                out.put("fragments", fragments);
            }
            List<Map<String, Object>> threads = threads(conn);
            if (!threads.isEmpty()) {
                out.put("threads", threads);
            }
            // 里程碑投影（openspec milestone-streak design D4，跨路契约钉死）：顶层键 milestones，
            // 键与 DB 逐字相同，值 {day,ts}；未达成的键不出现；全空时为空对象（不是缺字段）；
            // summary=1 形态同样携带（数据量极小，离线快照 mirrorGet 走 summary 天然带得走）。
            out.put("milestones", milestoneProjection(conn));
            return out;
        });
    }

    public Map<String, Object> courseWorkspace(String id) {
        return readTx(conn -> {
            Map<String, Object> row = fetchCourse(conn, id);
            Check.check(row != null, "课程不存在。");
            return courseDict(conn, row);
        });
    }

    private static Map<String, Object> fetchCourse(Connection conn, String id) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement("SELECT * FROM courses WHERE id=?")) {
            ps.setString(1, id);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? snapshot(rs) : null;
            }
        }
    }

    private static Map<String, Object> snapshot(ResultSet rs) throws SQLException {
        Map<String, Object> row = new LinkedHashMap<>();
        for (int i = 1; i <= rs.getMetaData().getColumnCount(); i++) {
            row.put(rs.getMetaData().getColumnName(i), rs.getObject(i));
        }
        return row;
    }

    private Map<String, Object> courseDict(Connection conn, Map<String, Object> row) throws SQLException {
        return courseDict(conn, row, false);
    }

    private Map<String, Object> courseDict(Connection conn, Map<String, Object> row, boolean summary)
            throws SQLException {
        String cid = (String) row.get("id");
        Map<String, Object> course = new LinkedHashMap<>();
        course.put("id", cid);
        course.put("name", row.get("name"));
        course.put("cover", Math.toIntExact(((Number) row.get("cover")).longValue()));
        course.put("exam", row.get("exam"));
        course.put("goal", Math.toIntExact(((Number) row.get("goal")).longValue()));
        course.put("minutes", Math.toIntExact(((Number) row.get("minutes")).longValue()));
        course.put("updated", row.get("updated"));
        if (row.get("created_from_sample") != null) {
            course.put("sample", Math.toIntExact(((Number) row.get("created_from_sample")).longValue()));
        }
        List<Map<String, Object>> sources = new ArrayList<>();
        try (PreparedStatement ps = conn.prepareStatement(
                "SELECT * FROM sources WHERE course_id=? ORDER BY position, rowid")) {
            ps.setString(1, cid);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    Map<String, Object> source = new LinkedHashMap<>();
                    source.put("id", rs.getString("id"));
                    source.put("name", rs.getString("name"));
                    source.put("type", rs.getString("type"));
                    List<Object> pages = Json.decoded(rs.getString("pages_json"), new ArrayList<>());
                    if (summary) {
                        source.put("pages", pageLabels(pages));
                        source.put("pageCount", pages.size());
                    } else {
                        source.put("pages", pages);
                    }
                    sources.add(source);
                }
            }
        }
        Map<String, List<Map<String, Object>>> questionsByPoint = new LinkedHashMap<>();
        try (PreparedStatement ps = conn.prepareStatement(
                "SELECT * FROM questions WHERE course_id=? ORDER BY position, rowid")) {
            ps.setString(1, cid);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    questionsByPoint.computeIfAbsent(rs.getString("point_id"), k -> new ArrayList<>())
                            .add(questionDict(rs));
                }
            }
        }
        Map<String, List<Map<String, Object>>> cardsByPoint = new LinkedHashMap<>();
        try (PreparedStatement ps = conn.prepareStatement(
                "SELECT f.* FROM flashcards f JOIN points p ON p.id=f.point_id "
                        + "WHERE p.course_id=? ORDER BY f.position, f.rowid")) {
            ps.setString(1, cid);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    cardsByPoint.computeIfAbsent(rs.getString("point_id"), k -> new ArrayList<>())
                            .add(flashcardDict(rs));
                }
            }
        }
        Map<String, List<Object>> relations = new LinkedHashMap<>();
        try (PreparedStatement ps = conn.prepareStatement(
                "SELECT r.point_id, r.prerequisite_id FROM point_relations r "
                        + "JOIN points p ON p.id=r.point_id WHERE p.course_id=?")) {
            ps.setString(1, cid);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    relations.computeIfAbsent(rs.getString(1), k -> new ArrayList<>()).add(rs.getString(2));
                }
            }
        }
        Map<String, Map<String, Object>> progress = new LinkedHashMap<>();
        try (PreparedStatement ps = conn.prepareStatement(
                "SELECT pp.* FROM point_progress pp JOIN points p ON p.id=pp.point_id WHERE p.course_id=?")) {
            ps.setString(1, cid);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    progress.put(rs.getString("point_id"), snapshot(rs));
                }
            }
        }
        List<Map<String, Object>> points = new ArrayList<>();
        try (PreparedStatement ps = conn.prepareStatement(
                "SELECT * FROM points WHERE course_id=? ORDER BY position, rowid")) {
            ps.setString(1, cid);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    points.add(pointDict(snapshot(rs),
                            questionsByPoint.getOrDefault(rs.getString("id"), List.of()),
                            cardsByPoint.getOrDefault(rs.getString("id"), List.of()),
                            relations.getOrDefault(rs.getString("id"), List.of()),
                            progress.get(rs.getString("id")), summary));
                }
            }
        }
        course.put("sources", sources);
        course.put("points", points);
        List<Map<String, Object>> history = new ArrayList<>();
        try (PreparedStatement ps = conn.prepareStatement(
                "SELECT a.point_id, a.day, a.ok FROM attempts a JOIN points p ON p.id=a.point_id "
                        + "WHERE p.course_id=? ORDER BY a.id")) {
            ps.setString(1, cid);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    Map<String, Object> h = new LinkedHashMap<>();
                    h.put("point", rs.getString(1));
                    h.put("day", rs.getString(2));
                    h.put("ok", rs.getLong(3) != 0);
                    history.add(h);
                }
            }
        }
        course.put("history", history);
        return course;
    }

    // ------------------------------------------------------------ fragments & threads

    private List<Map<String, Object>> fragments(Connection conn) throws SQLException {
        List<Map<String, Object>> out = new ArrayList<>();
        try (Statement st = conn.createStatement();
             ResultSet rs = st.executeQuery("SELECT * FROM fragments ORDER BY position, rowid")) {
            while (rs.next()) {
                out.add(fragmentDict(rs));
            }
        }
        return out;
    }

    private static Map<String, Object> fragmentDict(ResultSet rs) throws SQLException {
        Map<String, Object> fragment = new LinkedHashMap<>();
        fragment.put("id", rs.getString("id"));
        fragment.put("courseId", rs.getString("course_id"));
        fragment.put("sourceId", rs.getString("source_id"));
        fragment.put("page", rs.getInt("page"));
        fragment.put("quote", rs.getString("quote"));
        fragment.put("start", rs.getLong("start_offset"));
        fragment.put("end", rs.getLong("end_offset"));
        fragment.put("note", rs.getString("note"));
        fragment.put("tags", Json.decoded(rs.getString("tags_json"), new ArrayList<>()));
        fragment.put("selfOk", (int) number(rs, "self_ok", 0));
        fragment.put("selfNext", number(rs, "self_next", 0));
        fragment.put("created", rs.getLong("created"));
        return fragment;
    }

    private Map<String, Object> fragment(Connection conn, String id) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement("SELECT * FROM fragments WHERE id=?")) {
            ps.setString(1, id);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? fragmentDict(rs) : null;
            }
        }
    }

    private List<Map<String, Object>> threads(Connection conn) throws SQLException {
        List<Map<String, Object>> out = new ArrayList<>();
        try (Statement st = conn.createStatement();
             ResultSet rs = st.executeQuery("SELECT * FROM threads ORDER BY position, rowid")) {
            while (rs.next()) {
                out.add(threadDict(conn, rs));
            }
        }
        return out;
    }

    private Map<String, Object> threadDict(Connection conn, ResultSet rs) throws SQLException {
        Map<String, Object> thread = new LinkedHashMap<>();
        thread.put("id", rs.getString("id"));
        thread.put("title", rs.getString("title"));
        thread.put("note", rs.getString("note"));
        thread.put("claim", text(rs, "claim", ""));
        Object open = Json.decoded(text(rs, "open_json", "[]"), new ArrayList<>());
        List<Object> questions = new ArrayList<>();
        if (open instanceof List<?> list) {
            for (Object item : list) {
                if (item instanceof String s && !s.isBlank()) {
                    questions.add(s);
                }
            }
        }
        thread.put("open", questions);
        thread.put("caseNo", (int) Math.max(0, number(rs, "case_no", 0)));
        thread.put("created", rs.getLong("created"));
        thread.put("updated", rs.getLong("updated"));
        List<Object> fragmentIds = new ArrayList<>();
        List<Object> members = new ArrayList<>();
        String orderSql = " FROM thread_fragments WHERE thread_id=? ORDER BY position, rowid";
        try (PreparedStatement ps = conn.prepareStatement("SELECT fragment_id, role, why" + orderSql)) {
            ps.setString(1, rs.getString("id"));
            try (ResultSet links = ps.executeQuery()) {
                while (links.next()) {
                    fragmentIds.add(links.getString(1));
                    members.add(order("id", links.getString(1),
                            "role", text(links, "role", ""), "why", text(links, "why", "")));
                }
            }
        } catch (SQLException legacy) {
            // 迁移未完成前的旧库：按无角色/理由的旧形状读取
            fragmentIds.clear();
            members.clear();
            try (PreparedStatement ps = conn.prepareStatement("SELECT fragment_id" + orderSql)) {
                ps.setString(1, rs.getString("id"));
                try (ResultSet links = ps.executeQuery()) {
                    while (links.next()) {
                        fragmentIds.add(links.getString(1));
                        members.add(order("id", links.getString(1), "role", "", "why", ""));
                    }
                }
            }
        }
        thread.put("fragmentIds", fragmentIds);
        thread.put("members", members);
        thread.put("debates", debates(conn, rs.getString("id")));
        return thread;
    }

    private static final Set<String> DEBATE_OUTCOMES = Set.of("胜", "险胜", "休庭待考");

    private static List<Object> debates(Connection conn, String threadId) throws SQLException {
        List<Object> out = new ArrayList<>();
        try (PreparedStatement ps = conn.prepareStatement(
                "SELECT created, rounds_json, outcome, boosts FROM debates WHERE thread_id=? ORDER BY created DESC LIMIT 5")) {
            ps.setString(1, threadId);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    Object rounds = Json.decoded(rs.getString("rounds_json"), new ArrayList<>());
                    out.add(order("created", rs.getLong("created"), "rounds", rounds, "outcome", rs.getString("outcome"),
                            "boosts", Math.max(0, Math.min(99, number(rs, "boosts", 0)))));
                }
            }
        } catch (SQLException legacy) {
            // 旧库尚未建表时按无记录处理
        }
        return out;
    }

    private static List<Map<String, Object>> cleanRounds(Object value) {
        List<Map<String, Object>> rounds = new ArrayList<>();
        if (value == null) {
            return rounds;
        }
        for (Object raw : Check.array(value, 8, 0, "答辩记录最多 8 个回合。")) {
            Map<String, Object> round = new LinkedHashMap<>(Check.record(raw));
            Object text = round.get("text");
            if (text instanceof String str && str.length() > 180) {
                round.put("text", str.substring(0, 180));
            }
            rounds.add(round);
        }
        return rounds;
    }

    public Map<String, Object> addDebate(String threadId, Object roundsValue, Object outcomeValue) {
        return addDebate(threadId, roundsValue, outcomeValue, 0);
    }

    public Map<String, Object> addDebate(String threadId, Object roundsValue, Object outcomeValue, Object boostsValue) {
        List<Map<String, Object>> rounds = cleanRounds(roundsValue);
        String outcome = Check.text(outcomeValue, 16, "请给出答辩结果。");
        Check.check(DEBATE_OUTCOMES.contains(outcome), "答辩结果只能是胜、险胜或休庭待考。");
        Check.check(!rounds.isEmpty(), "答辩记录至少需要一个回合。");
        long boosts = boostsValue instanceof Number n ? Math.max(0, Math.min(99, n.longValue())) : 0;
        tx(conn -> {
            Check.check(thread(conn, threadId) != null, "线索不存在。");
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT INTO debates(id,thread_id,created,rounds_json,outcome,boosts) VALUES(?,?,?,?,?,?)")) {
                ps.setString(1, newId("d"));
                ps.setString(2, threadId);
                ps.setLong(3, nowMs());
                ps.setString(4, Json.dumps(rounds));
                ps.setString(5, outcome);
                ps.setLong(6, boosts);
                ps.executeUpdate();
            }
            try (PreparedStatement ps = conn.prepareStatement("UPDATE threads SET updated=? WHERE id=?")) {
                ps.setLong(1, nowMs());
                ps.setString(2, threadId);
                ps.executeUpdate();
            }
            // 里程碑钩子（design D2）：胜与险胜都算把利维坦打空（自己也碎过贝）；休庭待考不计。
            // 同事务复查闭环谓词——判决常是闭环的最后一块拼图。全部 INSERT OR IGNORE，重放免疫。
            if (MS_WIN_OUTCOMES.contains(outcome) && !threadSampleTainted(conn, threadId)) {
                insertMilestone(conn, MS_COURT_WIN, threadId, nowMs());
            }
            hookThreadClose(conn, threadId);
        });
        return read(conn -> thread(conn, threadId));
    }

    private Map<String, Object> thread(Connection conn, String id) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement("SELECT * FROM threads WHERE id=?")) {
            ps.setString(1, id);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? threadDict(conn, rs) : null;
            }
        }
    }

    private static String sourcePagesJson(Connection conn, String courseId, String sourceId) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement(
                "SELECT pages_json FROM sources WHERE course_id=? AND id=?")) {
            ps.setString(1, courseId);
            ps.setString(2, sourceId);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? rs.getString(1) : null;
            }
        }
    }

    /**
     * 对外只读取单份资料的 pages_json（原文按需加载用）。
     * 课程或资料不存在时抛 404 语义的 Problem，与 WebApiController.requireCourse 的文案一致。
     */
    public String sourcePagesJson(String courseId, String sourceId) {
        return readTx(conn -> {
            if (fetchCourse(conn, courseId) == null) {
                throw new Problem("课程不存在。", 404);
            }
            String pagesJson = sourcePagesJson(conn, courseId, sourceId);
            if (pagesJson == null) {
                throw new Problem("资料不存在。", 404);
            }
            return pagesJson;
        });
    }

    /**
     * 按需取单个考点的题目与闪卡（lazy-study-content）：键序与字段投影复用 courseDict 的
     * {@link #questionDict}/{@link #flashcardDict}，与 workspace() 全量形态逐字段逐字节一致——
     * 摘要形态裁掉这两列后，这是练习侧唯一的补齐通道。
     * 课程不存在、考点不存在或考点不属于该课程时抛 404 语义的 Problem（openspec 契约文案）。
     */
    public Map<String, Object> pointStudyJson(String courseId, String pointId) {
        return readTx(conn -> {
            if (fetchCourse(conn, courseId) == null) {
                throw new Problem("课程不存在。", 404);
            }
            String pointCourse;
            try (PreparedStatement ps = conn.prepareStatement("SELECT course_id FROM points WHERE id=?")) {
                ps.setString(1, pointId);
                try (ResultSet rs = ps.executeQuery()) {
                    if (!rs.next()) {
                        throw new Problem("考点不存在。", 404);
                    }
                    pointCourse = rs.getString(1);
                }
            }
            if (!courseId.equals(pointCourse)) {
                throw new Problem("考点不存在。", 404);
            }
            List<Object> questions = new ArrayList<>();
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT * FROM questions WHERE point_id=? ORDER BY position, rowid")) {
                ps.setString(1, pointId);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        questions.add(questionDict(rs));
                    }
                }
            }
            List<Object> flashcards = new ArrayList<>();
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT * FROM flashcards WHERE point_id=? ORDER BY position, rowid")) {
                ps.setString(1, pointId);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        flashcards.add(flashcardDict(rs));
                    }
                }
            }
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("questions", questions);
            out.put("flashcards", flashcards);
            return out;
        });
    }

    /** 摘要形态的页投影：每页只留 label，正文留给文本路由。 */
    private static List<Object> pageLabels(List<Object> pages) {
        List<Object> out = new ArrayList<>();
        for (Object raw : pages) {
            Map<String, Object> page = new LinkedHashMap<>();
            page.put("label", raw instanceof Map<?, ?> map ? map.get("label") : null);
            out.add(page);
        }
        return out;
    }

    private static List<Object> cleanTags(Object value) {
        List<Object> tags = new ArrayList<>();
        if (value == null) {
            return tags;
        }
        for (Object raw : Check.array(value, 12, 0, "标签最多 12 个。")) {
            String tag = Check.text(raw, 32, "标签过长。").trim();
            Check.check(!tag.isEmpty(), "标签不能为空。");
            if (!tags.contains(tag)) {
                tags.add(tag);
            }
        }
        return tags;
    }

    private static int[] fragmentRange(Map<String, Object> data, String pageText, String quote) {
        boolean hasStart = data.get("start") != null;
        boolean hasEnd = data.get("end") != null;
        Check.check(hasStart == hasEnd, "碎片位置不完整。");
        if (hasStart) {
            int start = (int) Check.num(data.get("start"), 0, pageText.length(), "碎片位置无效。");
            int end = (int) Check.num(data.get("end"), 0, pageText.length(), "碎片位置无效。");
            Check.check(start < end && end - start == quote.length(), "碎片位置与原文不一致。");
            Check.check(pageText.substring(start, end).equals(quote), "碎片摘录不是原文的一部分。");
            return new int[]{start, end};
        }
        int at = pageText.indexOf(quote);
        Check.check(at >= 0, "碎片摘录不是原文的一部分。");
        return new int[]{at, at + quote.length()};
    }

    private static void insertFragment(Connection conn, Map<String, Object> f, long position) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement(
                "INSERT INTO fragments(id,course_id,source_id,page,quote,start_offset,end_offset,note,tags_json,self_ok,self_next,created,position) "
                        + "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)")) {
            ps.setString(1, (String) f.get("id"));
            ps.setString(2, (String) f.get("courseId"));
            ps.setString(3, (String) f.get("sourceId"));
            ps.setLong(4, ((Number) f.get("page")).longValue());
            ps.setString(5, (String) f.get("quote"));
            ps.setLong(6, ((Number) f.get("start")).longValue());
            ps.setLong(7, ((Number) f.get("end")).longValue());
            ps.setString(8, (String) f.get("note"));
            ps.setString(9, Json.dumps(f.get("tags")));
            ps.setLong(10, f.get("selfOk") instanceof Number n ? n.longValue() : 0);
            ps.setLong(11, f.get("selfNext") instanceof Number n ? n.longValue() : 0);
            ps.setLong(12, ((Number) f.get("created")).longValue());
            ps.setLong(13, position);
            ps.executeUpdate();
        }
    }

    private static final Set<String> THREAD_ROLES = Set.of("定义", "例子", "结论", "支持", "限制", "反例");

    /** 成员元素兼容两种形状：纯碎片 id（旧）或 {id, role, why} 对象（新）。非法角色按未定处理。 */
    private static List<Map<String, Object>> memberList(Object value) {
        List<Map<String, Object>> members = new ArrayList<>();
        Set<String> seen = new java.util.HashSet<>();
        for (Object raw : Check.array(value == null ? List.of() : value, 200, 0,
                "一条线索最多放入 200 条碎片。")) {
            String id;
            String role = "";
            String why = "";
            if (raw instanceof Map<?, ?> row) {
                id = Check.id(row.get("id"));
                String rawRole = row.get("role") == null ? "" : String.valueOf(row.get("role"));
                role = THREAD_ROLES.contains(rawRole) ? rawRole : "";
                why = row.get("why") == null ? "" : Check.text(row.get("why"), 500, true, "连线理由过长。").trim();
            } else {
                id = Check.id(raw);
                Map<String, Object> bare = order("id", id, "role", role, "why", why);
                bare.put("bare", true);
                members.add(bare);
                Check.check(seen.add(id), "线索里有重复的碎片。");
                continue;
            }
            Check.check(seen.add(id), "线索里有重复的碎片。");
            members.add(order("id", id, "role", role, "why", why));
        }
        return members;
    }

    private static List<Object> memberIds(List<Map<String, Object>> members) {
        List<Object> ids = new ArrayList<>();
        for (Map<String, Object> member : members) {
            ids.add(member.get("id"));
        }
        return ids;
    }

    private static List<Object> openQuestions(Object value) {
        List<Object> out = new ArrayList<>();
        if (value == null) {
            return out;
        }
        for (Object raw : Check.array(value, 20, 0, "未解决问题最多 20 条。")) {
            String question = Check.text(raw, 300, "未解决问题不能为空。").trim();
            if (!question.isEmpty()) {
                out.add(question);
            }
        }
        return out;
    }

    /** 案号回填：存量 case_no<=0 的行按 created 升序接在现有最大号之后（只跑一次，幂等）。 */
    private static void backfillCaseNos(Connection conn) {
        try (Statement st = conn.createStatement()) {
            long next = 0;
            try (ResultSet rs = st.executeQuery("SELECT MAX(case_no) FROM threads")) {
                if (rs.next()) {
                    next = Math.max(0, rs.getLong(1));
                }
            }
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT id FROM threads WHERE case_no<=0 ORDER BY created, rowid")) {
                java.util.List<String> ids = new java.util.ArrayList<>();
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        ids.add(rs.getString(1));
                    }
                }
                if (!ids.isEmpty()) {
                    try (PreparedStatement up = conn.prepareStatement("UPDATE threads SET case_no=? WHERE id=?")) {
                        for (String id : ids) {
                            up.setLong(1, ++next);
                            up.setString(2, id);
                            up.executeUpdate();
                        }
                    }
                }
            }
        } catch (SQLException legacy) {
            // 旧库异常不阻塞启动：案号回退层兜底
        }
    }

    private static long nextCaseNo(Connection conn) throws SQLException {
        try (Statement st = conn.createStatement(); ResultSet rs = st.executeQuery("SELECT MAX(case_no) FROM threads")) {
            return rs.next() ? Math.max(0, rs.getLong(1)) + 1 : 1;
        }
    }

    private static void insertThread(Connection conn, Map<String, Object> t, long position) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement(
                "INSERT INTO threads(id,title,note,claim,open_json,created,updated,position,case_no) VALUES(?,?,?,?,?,?,?,?,?)")) {
            Object imported = t.get("caseNo");
            long caseNo = imported instanceof Number n && n.longValue() > 0 ? n.longValue() : nextCaseNo(conn);
            Object claim = t.get("claim");
            ps.setString(1, (String) t.get("id"));
            ps.setString(2, (String) t.get("title"));
            ps.setString(3, (String) t.get("note"));
            ps.setString(4, claim == null ? "" : (String) claim);
            ps.setString(5, Json.dumps(t.getOrDefault("open", List.of())));
            ps.setLong(6, ((Number) t.get("created")).longValue());
            ps.setLong(7, ((Number) t.get("updated")).longValue());
            ps.setLong(8, position);
            ps.setLong(9, caseNo);
            ps.executeUpdate();
        }
        int i = 0;
        Object source = t.get("members") != null ? t.get("members") : t.get("fragmentIds");
        for (Map<String, Object> member : memberList(source)) {
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT OR IGNORE INTO thread_fragments(thread_id,fragment_id,role,why,position) VALUES(?,?,?,?,?)")) {
                ps.setString(1, (String) t.get("id"));
                ps.setString(2, (String) member.get("id"));
                ps.setString(3, (String) member.get("role"));
                ps.setString(4, (String) member.get("why"));
                ps.setLong(5, i++);
                ps.executeUpdate();
            }
        }
        if (t.get("debates") instanceof List<?> records) {
            for (Object raw : records) {
                Map<String, Object> record = Check.record(raw);
                String outcome = String.valueOf(record.getOrDefault("outcome", ""));
                if (!DEBATE_OUTCOMES.contains(outcome)) {
                    continue;
                }
                long recordBoosts = record.get("boosts") instanceof Number n ? Math.max(0, Math.min(99, n.longValue())) : 0;
                try (PreparedStatement ps = conn.prepareStatement(
                        "INSERT INTO debates(id,thread_id,created,rounds_json,outcome,boosts) VALUES(?,?,?,?,?,?)")) {
                    ps.setString(1, newId("d"));
                    ps.setString(2, (String) t.get("id"));
                    ps.setLong(3, record.get("created") instanceof Number n ? n.longValue() : 0);
                    ps.setString(4, Json.dumps(cleanRounds(record.get("rounds"))));
                    ps.setString(5, outcome);
                    ps.setLong(6, recordBoosts);
                    ps.executeUpdate();
                }
            }
        }
    }

    public Map<String, Object> addFragment(Map<String, Object> data) {
        Check.record(data);
        String courseId = Check.id(data.get("courseId"));
        String sourceId = Check.id(data.get("sourceId"));
        int page = (int) Check.num(data.get("page"), 0, Integer.MAX_VALUE, "页码无效。");
        String quote = Check.text(data.get("quote"), 8000, "请先选择要收藏的文字。");
        Check.check(!quote.trim().isEmpty(), "请先选择要收藏的文字。");
        String note = Check.text(data.getOrDefault("note", ""), 4000, true, "碎片笔记过长。");
        List<Object> tags = cleanTags(data.get("tags"));
        long created = data.get("created") != null ? Check.num(data.get("created")) : nowMs();
        String id = newId("f");
        tx(conn -> {
            Check.check(fetchCourse(conn, courseId) != null, "课程不存在。");
            String pagesJson = sourcePagesJson(conn, courseId, sourceId);
            Check.check(pagesJson != null, "资料不存在。");
            List<Map<String, Object>> pages = Json.decoded(pagesJson, new ArrayList<>());
            Check.check(page < pages.size(), "页码无效。");
            String pageText = String.valueOf(pages.get(page).get("text"));
            int[] range = fragmentRange(data, pageText, quote);
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT 1 FROM fragments WHERE course_id=? AND source_id=? AND page=? "
                            + "AND start_offset=? AND end_offset=?")) {
                ps.setString(1, courseId);
                ps.setString(2, sourceId);
                ps.setLong(3, page);
                ps.setLong(4, range[0]);
                ps.setLong(5, range[1]);
                try (ResultSet rs = ps.executeQuery()) {
                    Check.check(!rs.next(), "这段文字已经收藏过了。");
                }
            }
            long position;
            try (Statement st = conn.createStatement();
                 ResultSet rs = st.executeQuery("SELECT COALESCE(MAX(position)+1,0) FROM fragments")) {
                rs.next();
                position = rs.getLong(1);
            }
            insertFragment(conn, order("id", id, "courseId", courseId, "sourceId", sourceId,
                    "page", page, "quote", quote, "start", range[0], "end", range[1],
                    "note", note, "tags", tags, "created", created), position);
            touchCourse(conn, courseId);
        });
        return read(conn -> fragment(conn, id));
    }

    public Map<String, Object> updateFragment(String id, Map<String, Object> data) {
        Check.record(data);
        String note = data.containsKey("note")
                ? Check.text(data.get("note"), 4000, true, "碎片笔记过长。") : null;
        List<Object> tags = data.containsKey("tags") ? cleanTags(data.get("tags")) : null;
        tx(conn -> {
            Map<String, Object> existing = fragment(conn, id);
            Check.check(existing != null, "碎片不存在。");
            if (note == null && tags == null) {
                return;
            }
            List<String> sets = new ArrayList<>();
            List<Object> values = new ArrayList<>();
            if (note != null) {
                sets.add("note=?");
                values.add(note);
            }
            if (tags != null) {
                sets.add("tags_json=?");
                values.add(Json.dumps(tags));
            }
            try (PreparedStatement ps = conn.prepareStatement(
                    "UPDATE fragments SET " + String.join(",", sets) + " WHERE id=?")) {
                for (int i = 0; i < values.size(); i++) {
                    ps.setObject(i + 1, values.get(i));
                }
                ps.setString(values.size() + 1, id);
                ps.executeUpdate();
            }
            touchCourse(conn, (String) existing.get("courseId"));
        });
        return read(conn -> {
            Map<String, Object> fragment = fragment(conn, id);
            Check.check(fragment != null, "碎片不存在。");
            return fragment;
        });
    }

    public boolean deleteFragment(String id) {
        boolean[] deleted = {false};
        tx(conn -> {
            Map<String, Object> existing = fragment(conn, id);
            if (existing == null) {
                return;
            }
            try (PreparedStatement ps = conn.prepareStatement("DELETE FROM fragments WHERE id=?")) {
                ps.setString(1, id);
                ps.executeUpdate();
            }
            touchCourse(conn, (String) existing.get("courseId"));
            deleted[0] = true;
        });
        return deleted[0];
    }

    /** 碎片自测自评：记住了 +3 天再来，还需练 +1 天再来。规则只有这两条，且对用户可见。 */
    public Map<String, Object> selftestFragment(String id, boolean ok) {
        tx(conn -> {
            Map<String, Object> existing = fragment(conn, id);
            if (existing == null) {
                throw new Problem("碎片不存在。", 404);
            }
            long next = nowMs() + (ok ? 3 : 1) * 86_400_000L;
            try (PreparedStatement ps = conn.prepareStatement(
                    "UPDATE fragments SET self_ok=?, self_next=? WHERE id=?")) {
                ps.setInt(1, ok ? 1 : 2);
                ps.setLong(2, next);
                ps.setString(3, id);
                ps.executeUpdate();
            }
            touchCourse(conn, (String) existing.get("courseId"));
        });
        return read(conn -> fragment(conn, id));
    }

    /** 捞起：把考点的下次复习排到指定日（幂等）。潮汐页"排进今日"与后续手工排期共用。 */
    public void schedulePoint(String pointId, String day) {
        Check.check(day != null && day.matches("\\d{4}-\\d{2}-\\d{2}"), "排期日期格式应为 YYYY-MM-DD。");
        tx(conn -> {
            String courseId;
            try (PreparedStatement ps = conn.prepareStatement("SELECT course_id FROM points WHERE id=?")) {
                ps.setString(1, pointId);
                try (ResultSet rs = ps.executeQuery()) {
                    if (!rs.next()) {
                        throw new Problem("考点不存在。", 404);
                    }
                    courseId = rs.getString(1);
                }
            }
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT INTO point_progress(point_id,tries,correct,miss,streak,day,next) VALUES(?,0,0,0,0,'',?) "
                            + "ON CONFLICT(point_id) DO UPDATE SET next=excluded.next")) {
                ps.setString(1, pointId);
                ps.setString(2, day);
                ps.executeUpdate();
            }
            touchCourse(conn, courseId);
        });
    }

    public Map<String, Object> createThread(Map<String, Object> data) {
        Check.record(data);
        String title = Check.text(data.get("title"), 200, "请填写线索标题。");
        String note = Check.text(data.getOrDefault("note", ""), 4000, true, "线索说明过长。");
        String claim = Check.text(data.getOrDefault("claim", ""), 500, true, "主张过长。");
        List<Object> open = openQuestions(data.get("open"));
        List<Map<String, Object>> members = memberList(data.get("fragmentIds"));
        List<String> ids = new ArrayList<>();
        for (Map<String, Object> member : members) {
            ids.add((String) member.get("id"));
        }
        long now = nowMs();
        String id = newId("t");
        tx(conn -> {
            for (String fragmentId : ids) {
                Check.check(fragment(conn, fragmentId) != null, "线索引用了不存在的碎片。");
            }
            long position;
            try (Statement st = conn.createStatement();
                 ResultSet rs = st.executeQuery("SELECT COALESCE(MAX(position)+1,0) FROM threads")) {
                rs.next();
                position = rs.getLong(1);
            }
            insertThread(conn, order("id", id, "title", title, "note", note, "claim", claim, "open", open,
                    "created", now, "updated", now, "members", members), position);
            // 里程碑钩子（design D2）：新建线程也复查闭环（createThread 本身不带判决书，通常空转，
            // 但判定统一挂事务、不为某条路径开后门）。
            hookThreadClose(conn, id);
        });
        return read(conn -> thread(conn, id));
    }

    public Map<String, Object> updateThread(String id, Map<String, Object> data) {
        Check.record(data);
        String title = data.containsKey("title")
                ? Check.text(data.get("title"), 200, "请填写线索标题。") : null;
        String note = data.containsKey("note")
                ? Check.text(data.get("note"), 4000, true, "线索说明过长。") : null;
        String claim = data.containsKey("claim")
                ? Check.text(data.get("claim"), 500, true, "主张过长。") : null;
        List<Object> open = data.containsKey("open") ? openQuestions(data.get("open")) : null;
        List<Map<String, Object>> members = data.containsKey("fragmentIds")
                ? memberList(data.get("fragmentIds")) : null;
        // 离线补传乐观护栏（openspec offline-mode）：请求可带 base.updated=客户端所据版本；
        // 不带则完全旧语义。带了且与库中当前值不一致 → 409 中文，且不改一行数据。
        Object baseRaw = data.get("base");
        Long baseUpdated = null;
        if (baseRaw != null) {
            Check.check(baseRaw instanceof Map, "base 需为对象。");
            Object expected = ((Map<?, ?>) baseRaw).get("updated");
            Check.check(expected instanceof Number, "base.updated 无效。");
            baseUpdated = ((Number) expected).longValue();
        }
        final Long fBaseUpdated = baseUpdated;
        tx(conn -> {
            Map<String, Object> existing = thread(conn, id);
            Check.check(existing != null, "线索不存在。");
            if (fBaseUpdated != null && ((Number) existing.get("updated")).longValue() != fBaseUpdated) {
                throw new Problem("线索已在别处被修改，请刷新后重试。", 409);
            }
            if (members != null) {
                // 纯 id 元素（旧客户端/仅重排）沿用原有角色与理由，排序不会抹掉论证字段
                Map<String, Map<String, Object>> prior = new java.util.HashMap<>();
                for (Object raw : (List<?>) existing.get("members")) {
                    Map<String, Object> member = Check.record(raw);
                    prior.put((String) member.get("id"), member);
                }
                for (Map<String, Object> member : members) {
                    Map<String, Object> old = prior.get((String) member.get("id"));
                    if (old != null && Boolean.TRUE.equals(member.get("bare"))) {
                        member.put("role", old.get("role"));
                        member.put("why", old.get("why"));
                    }
                }
                for (Map<String, Object> member : members) {
                    Check.check(fragment(conn, (String) member.get("id")) != null, "线索引用了不存在的碎片。");
                }
            }
            if (title != null || note != null || claim != null || open != null) {
                StringBuilder sql = new StringBuilder("UPDATE threads SET ");
                List<Object> values = new ArrayList<>();
                if (title != null) {
                    sql.append("title=?,");
                    values.add(title);
                }
                if (note != null) {
                    sql.append("note=?,");
                    values.add(note);
                }
                if (claim != null) {
                    sql.append("claim=?,");
                    values.add(claim);
                }
                if (open != null) {
                    sql.append("open_json=?,");
                    values.add(Json.dumps(open));
                }
                sql.append("updated=? WHERE id=?");
                values.add(nowMs());
                values.add(id);
                try (PreparedStatement ps = conn.prepareStatement(sql.toString())) {
                    for (int i = 0; i < values.size(); i++) {
                        ps.setObject(i + 1, values.get(i));
                    }
                    ps.executeUpdate();
                }
            }
            if (members != null) {
                try (PreparedStatement ps = conn.prepareStatement(
                        "DELETE FROM thread_fragments WHERE thread_id=?")) {
                    ps.setString(1, id);
                    ps.executeUpdate();
                }
                int i = 0;
                for (Map<String, Object> member : members) {
                    try (PreparedStatement ps = conn.prepareStatement(
                            "INSERT OR IGNORE INTO thread_fragments(thread_id,fragment_id,role,why,position) VALUES(?,?,?,?,?)")) {
                        ps.setString(1, id);
                        ps.setString(2, (String) member.get("id"));
                        ps.setString(3, (String) member.get("role"));
                        ps.setString(4, (String) member.get("why"));
                        ps.setLong(5, i++);
                        ps.executeUpdate();
                    }
                }
                try (PreparedStatement ps = conn.prepareStatement(
                        "UPDATE threads SET updated=? WHERE id=?")) {
                    ps.setLong(1, nowMs());
                    ps.setString(2, id);
                    ps.executeUpdate();
                }
            }
            // 里程碑钩子（design D2）：覆盖"先判决后补主张/后补碎片"的反向闭环路径。
            hookThreadClose(conn, id);
        });
        return read(conn -> thread(conn, id));
    }

    public boolean threadExists(String id) {
        return read(conn -> {
            try (PreparedStatement ps = conn.prepareStatement("SELECT 1 FROM threads WHERE id=?")) {
                ps.setString(1, id);
                try (ResultSet rs = ps.executeQuery()) {
                    return rs.next();
                }
            }
        });
    }

    public boolean deleteThread(String id) {
        boolean[] deleted = {false};
        tx(conn -> {
            try (PreparedStatement ps = conn.prepareStatement("DELETE FROM threads WHERE id=?")) {
                ps.setString(1, id);
                deleted[0] = ps.executeUpdate() > 0;
            }
        });
        return deleted[0];
    }

    /**
     * 题目行投影（openspec lazy-study-content）：courseDict 的全量形态与 study 按需端点共用
     * 同一份代码，两条通道取到的题目必须逐字段一致，故不允许各写一份。
     * 字段名与顺序即对外契约，勿动。
     */
    private static Map<String, Object> questionDict(ResultSet rs) throws SQLException {
        Map<String, Object> q = new LinkedHashMap<>();
        q.put("id", rs.getString("id"));
        q.put("type", rs.getString("type"));
        q.put("stem", rs.getString("stem"));
        q.put("options", Json.decoded(rs.getString("options_json"), new ArrayList<>()));
        q.put("answer", "multi".equals(rs.getString("type"))
                ? Json.decoded(rs.getString("answer"), new ArrayList<>())
                : rs.getString("answer"));
        q.put("keyPoints", Json.decoded(rs.getString("key_points_json"), new ArrayList<>()));
        q.put("explanation", rs.getString("explanation"));
        q.put("difficulty", Math.toIntExact(rs.getLong("difficulty")));
        q.put("origin", rs.getString("origin"));
        q.put("sourceId", rs.getString("source_id"));
        q.put("page", Math.toIntExact(rs.getLong("page")));
        q.put("quote", rs.getString("quote"));
        return q;
    }

    /** 闪卡行投影：同上，全量形态与 study 端点的唯一出处。 */
    private static Map<String, Object> flashcardDict(ResultSet rs) throws SQLException {
        Map<String, Object> f = new LinkedHashMap<>();
        f.put("id", rs.getString("id"));
        f.put("front", rs.getString("front"));
        f.put("back", rs.getString("back"));
        f.put("origin", rs.getString("origin"));
        f.put("sourceId", rs.getString("source_id"));
        f.put("page", Math.toIntExact(rs.getLong("page")));
        f.put("quote", rs.getString("quote"));
        return f;
    }

    /**
     * 摘要形态（summary=true）跳过 body、explanation 与整包 questions/flashcards
     * （lazy-study-content 二期），其余字段（含 quote、track 与由题卡推导的
     * question/answer/blank/key/choices）与全量形态逐一对齐。
     * 注意：摘要缺列不影响备份/迁移/对等——那些路径永远走 workspace() 全量形态。
     */
    @SuppressWarnings("unchecked")
    private static Map<String, Object> pointDict(Map<String, Object> row, List<Map<String, Object>> questions,
                                                 List<Map<String, Object>> flashcards, List<Object> prerequisites,
                                                 Map<String, Object> progress, boolean summary) {
        Map<String, Object> point = new LinkedHashMap<>();
        point.put("id", row.get("id"));
        point.put("section", row.get("section"));
        point.put("title", row.get("title"));
        if (!summary) {
            point.put("body", row.get("body"));
            point.put("explanation", row.get("explanation"));
        }
        point.put("examples", Json.decoded((String) row.get("examples_json"), new ArrayList<>()));
        point.put("misconceptions", Json.decoded((String) row.get("misconceptions_json"), new ArrayList<>()));
        point.put("importance", row.get("importance"));
        point.put("priority", row.get("priority"));
        point.put("reason", row.get("reason"));
        point.put("origin", row.get("origin"));
        point.put("sourceId", row.get("source_id"));
        point.put("page", row.get("page"));
        point.put("quote", row.get("quote"));
        point.put("prerequisites", new ArrayList<>(prerequisites));
        if (!summary) {
            // 摘要形态整包裁掉题目与闪卡，练习装载改走 /points/{pid}/study 按需取
            point.put("questions", new ArrayList<>(questions));
            point.put("flashcards", new ArrayList<>(flashcards));
        }

        Map<String, Object> card = flashcards.isEmpty() ? null : flashcards.get(0);
        Map<String, Object> question = null;
        for (Map<String, Object> q : questions) {
            String t = (String) q.get("type");
            if (t.equals("single") || t.equals("fill") || t.equals("judge")) {
                question = q;
                break;
            }
        }
        if (question == null && !questions.isEmpty()) {
            question = questions.get(0);
        }
        String qAnswer = "";
        if (question != null) {
            Object answer = question.get("answer");
            qAnswer = answer instanceof String s ? s : String.join("、", (List<String>) answer);
        }
        point.put("question", card != null ? card.get("front")
                : (question != null ? question.get("stem") : row.get("title")));
        point.put("answer", card != null ? card.get("back")
                : (qAnswer.isEmpty() ? row.get("body") : qAnswer));
        if (question != null) {
            point.put("blank", question.get("stem"));
            point.put("key", qAnswer);
            String type = (String) question.get("type");
            point.put("choices", type.equals("single") || type.equals("judge")
                    ? question.get("options") : new ArrayList<>());
        } else {
            point.put("blank", row.get("title") + "：____");
            point.put("key", row.get("title"));
            point.put("choices", new ArrayList<>());
        }
        if (progress != null) {
            Map<String, Object> track = new LinkedHashMap<>();
            track.put("tries", progress.get("tries"));
            track.put("correct", progress.get("correct"));
            track.put("miss", progress.get("miss"));
            track.put("streak", progress.get("streak"));
            track.put("ok", progress.get("ok") != null && (((Number) progress.get("ok")).longValue()) != 0);
            track.put("day", progress.get("day"));
            track.put("next", progress.get("next"));
            if (progress.get("last") != null) {
                track.put("last", progress.get("last"));
            }
            if (progress.get("mode") != null) {
                track.put("mode", progress.get("mode"));
            }
            point.put("track", track);
        }
        return point;
    }

    // ---------------------------------------------------------------- courses

    private Map<String, Object> cleanNewCourse(Map<String, Object> data) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("name", Check.text(data.get("name"), 512, "请填写课程名称。"));
        out.put("cover", (int) Check.num(data.getOrDefault("cover", 3), 0, 3, "封面无效。"));
        Object examRaw = data.getOrDefault("exam", "");
        Check.check(examRaw instanceof String, "请检查考试日期。");
        String exam = ((String) examRaw).trim();
        if (!exam.isEmpty()) {
            Check.day(exam);
        }
        out.put("exam", exam);
        int goal = (int) Check.num(data.getOrDefault("goal", 80), 0, Long.MAX_VALUE, "目标成绩无效。");
        Check.check(goal == 60 || goal == 80 || goal == 90, "目标成绩无效。");
        out.put("goal", goal);
        out.put("minutes", (int) Check.num(data.getOrDefault("minutes", 30), 1, 1440, "每天可用时间无效。"));
        if (data.get("sample") != null) {
            out.put("sample", (int) Check.num(data.get("sample"), 0, Check.SAMPLE_COUNT - 1, "示例课程无效。"));
        }
        out.put("updated", data.get("updated") != null ? Check.num(data.get("updated")) : nowMs());
        return out;
    }

    public Map<String, Object> createCourse(Map<String, Object> data) {
        Check.record(data);
        Map<String, Object> fields = cleanNewCourse(data);
        String cid = data.get("id") != null ? Check.id(data.get("id")) : newId("c");
        boolean seeded = data.containsKey("sources") || data.containsKey("points");
        Map<String, Object> course = null;
        if (seeded) {
            Map<String, Object> raw = new LinkedHashMap<>();
            raw.put("id", cid);
            raw.put("name", fields.get("name"));
            raw.put("cover", fields.get("cover"));
            raw.put("exam", fields.get("exam"));
            raw.put("goal", fields.get("goal"));
            raw.put("minutes", fields.get("minutes"));
            raw.put("updated", fields.get("updated"));
            raw.put("sources", data.getOrDefault("sources", List.of()));
            raw.put("points", data.getOrDefault("points", List.of()));
            raw.put("history", data.getOrDefault("history", List.of()));
            if (fields.get("sample") != null) {
                raw.put("sample", fields.get("sample"));
            }
            course = validateV1Course(raw, new java.util.HashSet<>());
        }
        final Map<String, Object> seededCourse = course;
        tx(conn -> {
            Check.check(fetchCourse(conn, cid) == null, "课程编号已存在。");
            long pos;
            try (Statement st = conn.createStatement();
                 ResultSet rs = st.executeQuery("SELECT COALESCE(MIN(position),0)-1 FROM courses")) {
                rs.next();
                pos = rs.getLong(1);
            }
            if (seededCourse != null) {
                insertV1Course(conn, seededCourse, pos, new java.util.HashSet<>());
            } else {
                try (PreparedStatement ps = conn.prepareStatement(
                        "INSERT INTO courses(id,name,cover,exam,goal,minutes,updated,created_from_sample,position) "
                                + "VALUES(?,?,?,?,?,?,?,?,?)")) {
                    ps.setString(1, cid);
                    ps.setString(2, (String) fields.get("name"));
                    ps.setLong(3, (Integer) fields.get("cover"));
                    ps.setString(4, (String) fields.get("exam"));
                    ps.setLong(5, (Integer) fields.get("goal"));
                    ps.setLong(6, (Integer) fields.get("minutes"));
                    ps.setLong(7, (Long) fields.get("updated"));
                    if (fields.get("sample") != null) {
                        ps.setLong(8, (Integer) fields.get("sample"));
                    } else {
                        ps.setNull(8, java.sql.Types.INTEGER);
                    }
                    ps.setLong(9, pos);
                    ps.executeUpdate();
                }
            }
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT OR REPLACE INTO meta(key,value) VALUES('initialized','1')")) {
                ps.executeUpdate();
            }
        });
        return courseWorkspace(cid);
    }

    public Map<String, Object> updateCourse(String courseId, Map<String, Object> data) {
        Check.record(data);
        tx(conn -> {
            Map<String, Object> row = fetchCourse(conn, courseId);
            Check.check(row != null, "课程不存在。");
            Map<String, Object> fields = new LinkedHashMap<>();
            if (data.containsKey("name")) {
                fields.put("name", Check.text(data.get("name"), 512, "请填写课程名称。"));
            }
            if (data.containsKey("cover")) {
                fields.put("cover", (int) Check.num(data.get("cover"), 0, 3, "封面无效。"));
            }
            if (data.containsKey("exam")) {
                Object examRaw = data.get("exam") == null ? "" : data.get("exam");
                Check.check(examRaw instanceof String, "请检查考试日期。");
                String exam = ((String) examRaw).trim();
                if (!exam.isEmpty()) {
                    Check.day(exam);
                }
                fields.put("exam", exam);
            }
            if (data.containsKey("goal")) {
                int goal = (int) Check.num(data.get("goal"), 0, Long.MAX_VALUE, "目标成绩无效。");
                Check.check(goal == 60 || goal == 80 || goal == 90, "目标成绩无效。");
                fields.put("goal", goal);
            }
            if (data.containsKey("minutes")) {
                fields.put("minutes", (int) Check.num(data.get("minutes"), 1, 1440, "每天可用时间无效。"));
            }
            if (!fields.isEmpty()) {
                List<Object> args = new ArrayList<>();
                StringBuilder sql = new StringBuilder("UPDATE courses SET ");
                boolean first = true;
                for (Map.Entry<String, Object> e : fields.entrySet()) {
                    if (!first) {
                        sql.append(", ");
                    }
                    sql.append(e.getKey()).append("=?");
                    args.add(e.getValue());
                    first = false;
                }
                sql.append(", updated=? WHERE id=?");
                args.add(nowMs());
                args.add(courseId);
                try (PreparedStatement ps = conn.prepareStatement(sql.toString())) {
                    for (int i = 0; i < args.size(); i++) {
                        ps.setObject(i + 1, args.get(i));
                    }
                    ps.executeUpdate();
                }
            }
        });
        return courseWorkspace(courseId);
    }

    public boolean deleteCourse(String courseId) {
        boolean[] deleted = {false};
        tx(conn -> {
            if (fetchCourse(conn, courseId) == null) {
                return;
            }
            deleteCourseCitations(conn, courseId);
            try (PreparedStatement ps = conn.prepareStatement("DELETE FROM courses WHERE id=?")) {
                ps.setString(1, courseId);
                ps.executeUpdate();
            }
            deleted[0] = true;
        });
        return deleted[0];
    }

    private void deleteCourseCitations(Connection conn, String courseId) throws SQLException {
        for (String table : new String[]{"points", "questions"}) {
            List<String> ids = new ArrayList<>();
            String sql = "SELECT id FROM " + table + " WHERE course_id=?";
            try (PreparedStatement ps = conn.prepareStatement(sql)) {
                ps.setString(1, courseId);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        ids.add(rs.getString(1));
                    }
                }
            }
            deleteCitations(conn, table.equals("points") ? "point" : "question", ids);
        }
        List<String> flashIds = new ArrayList<>();
        try (PreparedStatement ps = conn.prepareStatement(
                "SELECT f.id FROM flashcards f JOIN points p ON p.id=f.point_id WHERE p.course_id=?")) {
            ps.setString(1, courseId);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    flashIds.add(rs.getString(1));
                }
            }
        }
        deleteCitations(conn, "flashcard", flashIds);
    }

    private void deleteCitations(Connection conn, String entityType, List<String> ids) throws SQLException {
        for (int i = 0; i < ids.size(); i += 500) {
            List<String> chunk = ids.subList(i, Math.min(i + 500, ids.size()));
            StringBuilder sql = new StringBuilder(
                    "DELETE FROM citations WHERE entity_type=? AND entity_id IN (");
            for (int j = 0; j < chunk.size(); j++) {
                sql.append(j == 0 ? "?" : ",?");
            }
            sql.append(")");
            try (PreparedStatement ps = conn.prepareStatement(sql.toString())) {
                ps.setString(1, entityType);
                for (int j = 0; j < chunk.size(); j++) {
                    ps.setString(j + 2, chunk.get(j));
                }
                ps.executeUpdate();
            }
        }
    }

    // ------------------------------------------------------- sources & points

    public Map<String, Object> addSource(String courseId, Map<String, Object> payload) {
        Check.record(payload);
        Map<String, Object> sourceRaw = Check.record(payload.get("source"));
        String sid = Check.id(sourceRaw.get("id"));
        String name = Check.text(sourceRaw.get("name"), 1024, "请填写资料名称。");
        String type = Check.named(sourceRaw.get("type"), Check.SOURCE_TYPES);
        List<Map<String, Object>> pages = new ArrayList<>();
        for (Object pgRaw : Check.array(sourceRaw.get("pages"), 10000, 1, "资料内容为空。")) {
            Map<String, Object> pg = Check.record(pgRaw);
            pages.add(order("label", Check.text(pg.get("label"), 512),
                    "text", Check.text(pg.get("text"), 2_000_000, true)));
        }
        Map<String, Object> cleanSource = order("id", sid, "name", name, "type", type, "pages", pages);

        // Preserve the original cards contract. Only an explicit, empty-card
        // source upload may defer generation until after the material is saved.
        boolean sourceOnly = Boolean.TRUE.equals(payload.get("sourceOnly"));
        List<Map<String, Object>> cards;
        if (sourceOnly) {
            Check.array(payload.get("cards"), 0, 0, "仅保存资料时不能同时提交考点。");
            cards = List.of();
        } else {
            cards = studyContentFromCards(payload.get("cards"), sid, pages.size());
        }
        String content = sourceOnly ? sourceContent(pages) : "";
        if (sourceOnly) {
            Check.check(content.indexOf('\0') < 0 && content.codePoints().anyMatch(Character::isLetterOrDigit),
                    "未读到有效文字，请改用可复制的文档或粘贴文字。");
        }
        for (Map<String, Object> c : cards) {
            int page = (Integer) c.get("page");
            Check.check(pages.get(page).get("text").toString().contains((String) c.get("quote")),
                    "考点摘录不是原文的一部分。");
        }
        List<String> added = new ArrayList<>();
        tx(conn -> {
            Check.check(fetchCourse(conn, courseId) != null, "课程不存在。");
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT 1 FROM sources WHERE course_id=? AND id=?")) {
                ps.setString(1, courseId);
                ps.setString(2, sid);
                try (ResultSet rs = ps.executeQuery()) {
                    Check.check(!rs.next(), "资料编号已存在。");
                }
            }
            Set<String> existingBodies = new java.util.HashSet<>();
            if (sourceOnly) {
                // Compare page text inside the write transaction, ignoring names,
                // page labels and layout whitespace. Retain original pages below.
                try (PreparedStatement ps = conn.prepareStatement(
                        "SELECT pages_json FROM sources WHERE course_id=?")) {
                    ps.setString(1, courseId);
                    try (ResultSet rs = ps.executeQuery()) {
                        while (rs.next()) {
                            List<Map<String, Object>> prior = Json.decoded(rs.getString(1), List.of());
                            Check.check(!content.equals(sourceContent(prior)), "这份资料已在课程中。");
                        }
                    }
                }
            } else {
                try (PreparedStatement ps = conn.prepareStatement("SELECT body FROM points WHERE course_id=?")) {
                    ps.setString(1, courseId);
                    try (ResultSet rs = ps.executeQuery()) {
                        while (rs.next()) {
                            existingBodies.add(rs.getString(1));
                        }
                    }
                }
            }
            long spos = countRows(conn, "SELECT COUNT(*) FROM sources WHERE course_id=?", courseId);
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT INTO sources(course_id,id,name,type,pages_json,position) VALUES(?,?,?,?,?,?)")) {
                ps.setString(1, courseId);
                ps.setString(2, sid);
                ps.setString(3, name);
                ps.setString(4, type);
                ps.setString(5, Json.dumps(pages));
                ps.setLong(6, spos);
                ps.executeUpdate();
            }
            long ppos = scalarLong(conn, "SELECT COALESCE(MAX(position)+1,0) FROM points WHERE course_id=?",
                    courseId);
            for (Map<String, Object> c : cards) {
                if (existingBodies.contains(c.get("body"))) {
                    continue;
                }
                existingBodies.add((String) c.get("body"));
                String pid = newId("p");
                insertLocalPoint(conn, courseId, pid, c, ppos);
                ppos += 1;
                added.add(pid);
            }
            touchCourse(conn, courseId);
        });
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("source", cleanSource);
        out.put("added", added.size());
        out.put("pointIds", new ArrayList<>(added));
        return out;
    }

    private static String sourceContent(List<Map<String, Object>> pages) {
        StringBuilder text = new StringBuilder();
        for (Map<String, Object> page : pages) {
            text.append(page.get("text")).append('\n');
        }
        return text.toString().replaceAll("(?U)[\\s\\x{FEFF}\\x{200B}\\x{2060}]+", " ").strip();
    }

    private void insertLocalPoint(Connection conn, String courseId, String pid, Map<String, Object> card,
                                  long position) throws SQLException {
        String fid = newId("f");
        String qid = newId("q");
        try (PreparedStatement ps = conn.prepareStatement(
                "INSERT INTO points(id,course_id,section,title,body,explanation,examples_json,misconceptions_json,"
                        + "importance,priority,reason,origin,source_id,page,quote,position) "
                        + "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")) {
            ps.setString(1, pid);
            ps.setString(2, courseId);
            ps.setString(3, (String) card.get("section"));
            ps.setString(4, (String) card.get("title"));
            ps.setString(5, (String) card.get("body"));
            ps.setString(6, "");
            ps.setString(7, "[]");
            ps.setString(8, "[]");
            ps.setLong(9, (Integer) card.get("priority"));
            ps.setLong(10, (Integer) card.get("priority"));
            ps.setString(11, (String) card.get("reason"));
            ps.setString(12, "local");
            ps.setString(13, (String) card.get("sourceId"));
            ps.setLong(14, (Integer) card.get("page"));
            ps.setString(15, (String) card.get("quote"));
            ps.setLong(16, position);
            ps.executeUpdate();
        }
        insertFlashcard(conn, fid, pid, (String) card.get("question"), (String) card.get("answer"),
                "local", (String) card.get("sourceId"), (Integer) card.get("page"), (String) card.get("quote"), 0);
        String qType = !((List<?>) card.get("choices")).isEmpty() ? "single" : "fill";
        insertQuestion(conn, qid, courseId, pid, qType, (String) card.get("blank"),
                Json.dumps(card.get("choices")), (String) card.get("key"), "[]", "", 2, "local",
                (String) card.get("sourceId"), (Integer) card.get("page"), (String) card.get("quote"), 0);
        cite(conn, "point", pid, (String) card.get("sourceId"), (Integer) card.get("page"),
                (String) card.get("quote"));
        cite(conn, "flashcard", fid, (String) card.get("sourceId"), (Integer) card.get("page"),
                (String) card.get("quote"));
        cite(conn, "question", qid, (String) card.get("sourceId"), (Integer) card.get("page"),
                (String) card.get("quote"));
    }

    private void insertFlashcard(Connection conn, String id, String pointId, String front, String back,
                                 String origin, String sourceId, long page, String quote, long position)
            throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement(
                "INSERT INTO flashcards(id,point_id,front,back,origin,source_id,page,quote,position) "
                        + "VALUES(?,?,?,?,?,?,?,?,?)")) {
            ps.setString(1, id);
            ps.setString(2, pointId);
            ps.setString(3, front);
            ps.setString(4, back);
            ps.setString(5, origin);
            ps.setString(6, sourceId);
            ps.setLong(7, page);
            ps.setString(8, quote);
            ps.setLong(9, position);
            ps.executeUpdate();
        }
    }

    private void insertQuestion(Connection conn, String id, String courseId, String pointId, String type,
                                String stem, String optionsJson, Object answer, String keyPointsJson,
                                String explanation, int difficulty, String origin, String sourceId, long page,
                                String quote, long position) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement(
                "INSERT INTO questions(id,course_id,point_id,type,stem,options_json,answer,key_points_json,"
                        + "explanation,difficulty,origin,source_id,page,quote,position) "
                        + "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")) {
            ps.setString(1, id);
            ps.setString(2, courseId);
            ps.setString(3, pointId);
            ps.setString(4, type);
            ps.setString(5, stem);
            ps.setString(6, optionsJson);
            ps.setString(7, answer instanceof String s ? s : Json.dumps(answer));
            ps.setString(8, keyPointsJson);
            ps.setString(9, explanation);
            ps.setLong(10, difficulty);
            ps.setString(11, origin);
            ps.setString(12, sourceId);
            ps.setLong(13, page);
            ps.setString(14, quote);
            ps.setLong(15, position);
            ps.executeUpdate();
        }
    }

    private void cite(Connection conn, String entityType, String entityId, String sourceId, long page,
                      String quote) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement(
                "INSERT INTO citations(entity_type,entity_id,source_id,page,quote) VALUES(?,?,?,?,?)")) {
            ps.setString(1, entityType);
            ps.setString(2, entityId);
            ps.setString(3, sourceId);
            ps.setLong(4, page);
            ps.setString(5, quote);
            ps.executeUpdate();
        }
    }

    public Map<String, Object> updatePoint(String pointId, Map<String, Object> data) {
        Check.record(data);
        String[] allowed = {"title", "body", "question", "answer", "blank", "key", "choices"};
        boolean any = false;
        for (String key : allowed) {
            if (data.containsKey(key)) {
                any = true;
                break;
            }
        }
        Check.check(any, "没有可保存的修改。");
        String[] courseId = new String[1];
        tx(conn -> {
            Map<String, Object> row;
            try (PreparedStatement ps = conn.prepareStatement("SELECT * FROM points WHERE id=?")) {
                ps.setString(1, pointId);
                try (ResultSet rs = ps.executeQuery()) {
                    Check.check(rs.next(), "考点不存在。");
                    row = snapshot(rs);
                }
            }
            courseId[0] = (String) row.get("course_id");
            String title = data.containsKey("title") ? Check.text(data.get("title"), 3000)
                    : (String) row.get("title");
            String body = data.containsKey("body") ? Check.text(data.get("body"), 3000) : (String) row.get("body");
            Map<String, Object> flashcard = firstRow(conn,
                    "SELECT * FROM flashcards WHERE point_id=? ORDER BY position, rowid LIMIT 1", pointId);
            Map<String, Object> question = firstRow(conn,
                    "SELECT * FROM questions WHERE point_id=? ORDER BY position, rowid LIMIT 1", pointId);
            String front = data.containsKey("question") ? Check.text(data.get("question"), 3000)
                    : (flashcard != null ? (String) flashcard.get("front") : "");
            String back = data.containsKey("answer") ? Check.text(data.get("answer"), 3000)
                    : (flashcard != null ? (String) flashcard.get("back") : "");
            String stem = data.containsKey("blank") ? Check.text(data.get("blank"), 3000)
                    : (question != null ? (String) question.get("stem") : "");
            String key = data.containsKey("key") ? Check.text(data.get("key"), 3000)
                    : (question != null ? (String) question.get("answer") : "");
            List<Object> choices = new ArrayList<>();
            if (data.containsKey("choices")) {
                for (Object o : Check.array(data.get("choices"), 32)) {
                    choices.add(Check.text(o, 3000));
                }
            } else if (question != null) {
                choices = Json.decoded((String) question.get("options_json"), new ArrayList<>());
            }
            if (!choices.isEmpty() && (choices.size() < 2 || choices.size() > 8
                    || Set.copyOf(choices).size() != choices.size() || !choices.contains(key))) {
                throw new Problem("请填写 2 到 8 个不同选项，其中一项与正确答案一致。");
            }
            try (PreparedStatement ps = conn.prepareStatement("UPDATE points SET title=?, body=? WHERE id=?")) {
                ps.setString(1, title);
                ps.setString(2, body);
                ps.setString(3, pointId);
                ps.executeUpdate();
            }
            if (flashcard != null) {
                try (PreparedStatement ps = conn.prepareStatement(
                        "UPDATE flashcards SET front=?, back=? WHERE id=?")) {
                    ps.setString(1, front);
                    ps.setString(2, back);
                    ps.setString(3, (String) flashcard.get("id"));
                    ps.executeUpdate();
                }
            } else if (!front.isEmpty() && !back.isEmpty()) {
                long pos = scalarLong(conn,
                        "SELECT COALESCE(MAX(position)+1,0) FROM flashcards WHERE point_id=?", pointId);
                insertFlashcard(conn, newId("f"), pointId, front, back, (String) row.get("origin"),
                        (String) row.get("source_id"), ((Number) row.get("page")).longValue(),
                        (String) row.get("quote"), pos);
            }
            String qType = choices.isEmpty() ? "fill" : "single";
            String optionsJson = Json.dumps(choices);
            if (question != null) {
                try (PreparedStatement ps = conn.prepareStatement(
                        "UPDATE questions SET type=?, stem=?, options_json=?, answer=? WHERE id=?")) {
                    ps.setString(1, qType);
                    ps.setString(2, stem);
                    ps.setString(3, optionsJson);
                    ps.setString(4, key);
                    ps.setString(5, (String) question.get("id"));
                    ps.executeUpdate();
                }
            } else if (!stem.isEmpty() && !key.isEmpty()) {
                long pos = scalarLong(conn,
                        "SELECT COALESCE(MAX(position)+1,0) FROM questions WHERE point_id=?", pointId);
                insertQuestion(conn, newId("q"), courseId[0], pointId, qType, stem, optionsJson, key, "[]",
                        "", 2, (String) row.get("origin"), (String) row.get("source_id"),
                        ((Number) row.get("page")).longValue(), (String) row.get("quote"), pos);
            }
            touchCourse(conn, courseId[0]);
            List<String> qIds = new ArrayList<>();
            try (PreparedStatement ps = conn.prepareStatement("SELECT id FROM questions WHERE point_id=?")) {
                ps.setString(1, pointId);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        qIds.add(rs.getString(1));
                    }
                }
            }
            deleteCitations(conn, "question", qIds);
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT id FROM questions WHERE point_id=? ORDER BY position, rowid LIMIT 1")) {
                ps.setString(1, pointId);
                try (ResultSet rs = ps.executeQuery()) {
                    if (rs.next()) {
                        cite(conn, "question", rs.getString(1), (String) row.get("source_id"),
                                ((Number) row.get("page")).longValue(), (String) row.get("quote"));
                    }
                }
            }
        });
        return findPoint(courseId[0], pointId);
    }

    private Map<String, Object> findPoint(String courseId, String pointId) {
        for (Map<String, Object> p : (List<Map<String, Object>>) courseWorkspace(courseId).get("points")) {
            if (p.get("id").equals(pointId)) {
                return p;
            }
        }
        return null;
    }

    // ----------------------------------------------------------------- review

    public Map<String, Object> recordReview(String courseId, Map<String, Object> data) {
        Check.record(data);
        Object pointRaw = data.get("pointId");
        Check.check(pointRaw instanceof String s && !s.isEmpty(), "缺少考点编号。");
        String pointId = (String) pointRaw;
        Object qRaw = data.get("questionId");
        String questionId = null;
        if (qRaw != null && !"".equals(qRaw)) {
            Check.check(qRaw instanceof String s && s.length() <= 96, "题目编号无效。");
            questionId = (String) qRaw;
        }
        boolean ok = Check.flag(data.get("ok"));
        String answer = Check.text(data.getOrDefault("answer", ""), 4096, true);
        Object modeRaw = data.get("mode") == null ? "" : data.get("mode");
        String mode = "";
        if (!"".equals(modeRaw)) {
            mode = Check.named(modeRaw, Check.PRACTICE_MODES);
        }
        String day = data.get("day") != null ? Check.day(data.get("day")) : LocalDate.now().toString();
        final String fQuestionId = questionId;
        final String fMode = mode;
        Map<String, Object> trackOut = new LinkedHashMap<>();
        tx(conn -> {
            Map<String, Object> prow;
            try (PreparedStatement ps = conn.prepareStatement("SELECT id, course_id FROM points WHERE id=?")) {
                ps.setString(1, pointId);
                try (ResultSet rs = ps.executeQuery()) {
                    Check.check(rs.next() && courseId.equals(rs.getString("course_id")), "考点不存在。");
                    prow = snapshot(rs);
                }
            }
            if (fQuestionId != null) {
                try (PreparedStatement ps = conn.prepareStatement(
                        "SELECT 1 FROM questions WHERE id=? AND point_id=?")) {
                    ps.setString(1, fQuestionId);
                    ps.setString(2, pointId);
                    try (ResultSet rs = ps.executeQuery()) {
                        Check.check(rs.next(), "题目不存在。");
                    }
                }
            }
            Map<String, Object> trow = firstRow(conn,
                    "SELECT * FROM point_progress WHERE point_id=?", pointId);
            // 里程碑钩子（design D2/D3）：本次答对、且答对【之前】保持率 R<0.6（真沉没，非仅到期）才算复活。
            // R 必须按未落库的旧行算——写库后 correct/day 已更新，口径就漂了。示例课不判。
            if (ok) {
                hookRevival(conn, courseId, pointId, trow, day);
            }
            long tries = (trow != null ? ((Number) trow.get("tries")).longValue() : 0) + 1;
            long correct = (trow != null ? ((Number) trow.get("correct")).longValue() : 0) + (ok ? 1 : 0);
            long miss = (trow != null ? ((Number) trow.get("miss")).longValue() : 0) + (ok ? 0 : 1);
            long streak = ((trow != null ? ((Number) trow.get("streak")).longValue() : 0) + 1);
            if (!ok) {
                streak = 0;
            }
            String nextDay = ok ? addDays(day, new long[]{1, 3, 7, 14}[(int) Math.min(3, streak - 1)]) : day;
            String last = trow != null ? (String) trow.get("last") : null;
            String lastMode = trow != null ? (String) trow.get("mode") : null;
            if (!ok) {
                last = answer.length() > 180 ? answer.substring(0, 180) : answer;
                lastMode = fMode.isEmpty() ? null : fMode;
            }
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT OR REPLACE INTO point_progress(point_id,tries,correct,miss,streak,ok,day,next,last,mode) "
                            + "VALUES(?,?,?,?,?,?,?,?,?,?)")) {
                ps.setString(1, pointId);
                ps.setLong(2, tries);
                ps.setLong(3, correct);
                ps.setLong(4, miss);
                ps.setLong(5, streak);
                ps.setLong(6, ok ? 1 : 0);
                ps.setString(7, day);
                ps.setString(8, nextDay);
                ps.setString(9, last);
                ps.setString(10, lastMode);
                ps.executeUpdate();
            }
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT INTO attempts(point_id,question_id,ok,answer,mode,day,created) VALUES(?,?,?,?,?,?,?)")) {
                ps.setString(1, pointId);
                ps.setString(2, fQuestionId);
                ps.setLong(3, ok ? 1 : 0);
                ps.setString(4, answer);
                ps.setString(5, fMode);
                ps.setString(6, day);
                ps.setLong(7, nowMs());
                ps.executeUpdate();
            }
            touchCourse(conn, courseId);
            trackOut.put("tries", tries);
            trackOut.put("correct", correct);
            trackOut.put("miss", miss);
            trackOut.put("streak", streak);
            trackOut.put("ok", ok);
            trackOut.put("day", day);
            trackOut.put("next", nextDay);
            if (last != null) {
                trackOut.put("last", last);
            }
            if (lastMode != null) {
                trackOut.put("mode", lastMode);
            }
        });
        return order("track", trackOut);
    }

    private void touchCourse(Connection conn, String courseId) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement("UPDATE courses SET updated=? WHERE id=?")) {
            ps.setLong(1, nowMs());
            ps.setString(2, courseId);
            ps.executeUpdate();
        }
    }

    private static Map<String, Object> order(Object... kv) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            out.put((String) kv[i], kv[i + 1]);
        }
        return out;
    }

    private static long countRows(Connection conn, String sql, String arg) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setString(1, arg);
            try (ResultSet rs = ps.executeQuery()) {
                rs.next();
                return rs.getLong(1);
            }
        }
    }

    private static long scalarLong(Connection conn, String sql, String arg) throws SQLException {
        return countRows(conn, sql, arg);
    }

    private static Map<String, Object> firstRow(Connection conn, String sql, String arg) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setString(1, arg);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? snapshot(rs) : null;
            }
        }
    }

    // ------------------------------------------------- v1 / v2 validation

    private static Map<String, Object> studyContent(Object value) {
        Map<String, Object> raw = Check.record(value);
        Map<String, Object> point = new LinkedHashMap<>();
        for (String field : Check.V1_FIELDS) {
            point.put(field, Check.text(raw.get(field)));
        }
        point.put("priority", (int) Check.num(raw.get("priority"), 1, 3));
        List<Object> options = new ArrayList<>();
        for (Object o : Check.array(raw.get("choices"), 32)) {
            options.add(Check.text(o));
        }
        Check.check(options.isEmpty() || (options.size() > 1 && Set.copyOf(options).size() == options.size()
                && options.contains(point.get("key"))), "选择题的选项与正确答案不匹配。");
        point.put("choices", options);
        return point;
    }

    private static Map<String, Object> progressData(Object value) {
        Map<String, Object> data = Check.record(value);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("tries", Check.num(data.get("tries"), 1, Long.MAX_VALUE));
        result.put("correct", Check.num(data.get("correct")));
        result.put("miss", Check.num(data.get("miss")));
        result.put("streak", Check.num(data.get("streak")));
        result.put("ok", Check.flag(data.get("ok")));
        result.put("day", Check.day(data.get("day")));
        result.put("next", Check.day(data.get("next")));
        Check.check((long) result.get("correct") + (long) result.get("miss") == (long) result.get("tries")
                && (long) result.get("streak") <= (long) result.get("correct"));
        if (data.get("last") != null) {
            result.put("last", Check.text(data.get("last"), 4096, true));
        }
        if (data.get("mode") != null) {
            result.put("mode", Check.named(data.get("mode"), Check.PRACTICE_MODES));
        }
        return result;
    }

    private static List<Map<String, Object>> validateSources(Object value) {
        List<Map<String, Object>> sources = new ArrayList<>();
        for (Object sRaw : Check.array(value, 5000)) {
            Map<String, Object> s = Check.record(sRaw);
            Map<String, Object> source = new LinkedHashMap<>();
            source.put("id", Check.id(s.get("id")));
            source.put("name", Check.text(s.get("name"), 1024));
            source.put("type", Check.named(s.get("type"), Check.SOURCE_TYPES));
            List<Map<String, Object>> pages = new ArrayList<>();
            for (Object pgRaw : Check.array(s.get("pages"), 10000, 1)) {
                Map<String, Object> pg = Check.record(pgRaw);
                pages.add(order("label", Check.text(pg.get("label"), 512),
                        "text", Check.text(pg.get("text"), 2_000_000, true)));
            }
            source.put("pages", pages);
            sources.add(source);
        }
        return sources;
    }

    private static Map<String, Object> validateV1Course(Object value, Set<String> courseIds) {
        Map<String, Object> c = Check.record(value);
        Set<String> sourceIds = new java.util.HashSet<>();
        Set<String> pointIds = new java.util.HashSet<>();
        Map<String, Object> course = new LinkedHashMap<>();
        course.put("id", Check.id(c.get("id"), courseIds));
        course.put("name", Check.text(c.get("name"), 512));
        course.put("cover", (int) Check.num(c.get("cover"), 0, 3));
        course.put("exam", c.get("exam") != null && !"".equals(c.get("exam")) ? Check.day(c.get("exam")) : "");
        course.put("goal", (int) Check.num(c.get("goal")));
        Check.check((Integer) course.get("goal") == 60 || (Integer) course.get("goal") == 80
                || (Integer) course.get("goal") == 90);
        course.put("minutes", (int) Check.num(c.get("minutes"), 1, 1440));
        course.put("updated", Check.num(c.get("updated")));
        if (c.get("sample") != null) {
            course.put("sample", (int) Check.num(c.get("sample"), 0, Check.SAMPLE_COUNT - 1));
        }
        List<Map<String, Object>> sources = validateSources(c.get("sources"));
        for (Map<String, Object> s : sources) {
            Check.id(s.get("id"), sourceIds);
        }
        Map<String, Map<String, Object>> byId = new LinkedHashMap<>();
        for (Map<String, Object> s : sources) {
            byId.put((String) s.get("id"), s);
        }
        List<Map<String, Object>> points = new ArrayList<>();
        for (Object pRaw : Check.array(c.get("points"), 10000)) {
            Map<String, Object> raw = Check.record(pRaw);
            Map<String, Object> point = studyContent(raw);
            point.put("id", Check.id(raw.get("id"), pointIds));
            Map<String, Object> source = byId.get(raw.get("sourceId"));
            Check.check(source != null, "考点缺少对应的资料。");
            point.put("sourceId", source.get("id"));
            List<?> pages = (List<?>) source.get("pages");
            point.put("page", (int) Check.num(raw.get("page"), 0, pages.size() - 1));
            if (raw.get("track") != null) {
                point.put("track", progressData(raw.get("track")));
            }
            points.add(point);
        }
        List<Map<String, Object>> history = new ArrayList<>();
        for (Object hRaw : Check.array(c.get("history"), 1_000_000)) {
            Map<String, Object> item = Check.record(hRaw);
            Check.check(item.get("point") instanceof String pid && pointIds.contains(pid),
                    "练习记录中存在无效的考点编号。");
            history.add(order("point", item.get("point"), "day", Check.day(item.get("day")),
                    "ok", Check.flag(item.get("ok"))));
        }
        course.put("sources", sources);
        course.put("points", points);
        course.put("history", history);
        return course;
    }

    public static Map<String, Object> validateWorkspaceV1(Object value) {
        Map<String, Object> data = Check.record(value);
        Check.check(((Number) data.getOrDefault("version", -1)).intValue() == 1, "个人备份版本不兼容。");
        Set<String> courseIds = new java.util.HashSet<>();
        List<Map<String, Object>> courses = new ArrayList<>();
        for (Object c : Check.array(data.get("courses"), 2000)) {
            courses.add(validateV1Course(c, courseIds));
        }
        return order("version", 1, "name", Check.text(data.get("name"), 128), "courses", courses);
    }

    private static Map<String, Object> validateV2Point(Map<String, Object> p, Map<String, Map<String, Object>> byId,
                                                       Set<String> pointIds) {
        Map<String, Object> source = byId.get(p.get("sourceId"));
        Check.check(source != null, "考点缺少对应的资料。");
        List<?> pages = (List<?>) source.get("pages");
        int page = (int) Check.num(p.get("page"), 0, pages.size() - 1);
        String origin = Check.named(p.get("origin"), Check.ORIGINS);
        Map<String, Object> point = new LinkedHashMap<>();
        point.put("id", p.get("id"));
        point.put("section", Check.text(p.getOrDefault("section", ""), 512, true));
        point.put("title", Check.text(p.get("title")));
        point.put("body", Check.text(p.getOrDefault("body", ""), Check.MAX_TEXT, true));
        point.put("explanation", Check.text(p.getOrDefault("explanation", ""), Check.MAX_TEXT, true));
        List<Object> examples = new ArrayList<>();
        for (Object x : Check.array(p.getOrDefault("examples", List.of()), 50)) {
            examples.add(Check.text(x, 4000));
        }
        point.put("examples", examples);
        List<Object> misconceptions = new ArrayList<>();
        for (Object x : Check.array(p.getOrDefault("misconceptions", List.of()), 50)) {
            misconceptions.add(Check.text(x, 4000));
        }
        point.put("misconceptions", misconceptions);
        point.put("importance", (int) Check.num(p.getOrDefault("importance", 3), 1, 5));
        point.put("priority", (int) Check.num(p.getOrDefault("priority", 2), 1, 3));
        point.put("reason", Check.text(p.getOrDefault("reason", ""), Check.MAX_TEXT, true));
        point.put("origin", origin);
        point.put("sourceId", source.get("id"));
        point.put("page", page);
        point.put("quote", Check.text(p.getOrDefault("quote", ""), Check.MAX_TEXT, true));
        List<Object> prerequisites = new ArrayList<>();
        for (Object pre : Check.array(p.getOrDefault("prerequisites", List.of()), 100)) {
            Check.check(pre instanceof String s && pointIds.contains(s) && !s.equals(p.get("id")),
                    "知识点引用了不存在的前置考点。");
            if (!prerequisites.contains(pre)) {
                prerequisites.add(pre);
            }
        }
        point.put("prerequisites", prerequisites);
        List<Map<String, Object>> questions = new ArrayList<>();
        for (Object qRaw : Check.array(p.getOrDefault("questions", List.of()), 200)) {
            Map<String, Object> q = Check.record(qRaw);
            String qType = Check.named(q.get("type"), Check.QUESTION_TYPES);
            Map<String, Object> qSource = byId.get(q.get("sourceId"));
            Check.check(qSource != null, "题目缺少对应的资料。");
            List<Object> options = new ArrayList<>();
            for (Object o : Check.array(q.getOrDefault("options", List.of()), 32)) {
                options.add(Check.text(o, 4000));
            }
            Object answer;
            if (qType.equals("multi")) {
                List<Object> list = new ArrayList<>();
                for (Object a : Check.array(q.get("answer"), 32, 1)) {
                    list.add(Check.text(a, 4000));
                }
                answer = list;
            } else {
                answer = Check.text(q.get("answer"), Check.MAX_TEXT);
            }
            Check.check(options.isEmpty() || (options.size() > 1 && Set.copyOf(options).size() == options.size()),
                    "选择题的选项与正确答案不匹配。");
            if (qType.equals("single") || qType.equals("judge")) {
                Check.check(options.contains(answer), "选择题的选项与正确答案不匹配。");
            }
            if (qType.equals("multi")) {
                List<Object> list = (List<Object>) answer;
                Check.check(list.stream().allMatch(options::contains)
                        && Set.copyOf(list).size() == list.size(), "选择题的选项与正确答案不匹配。");
            }
            List<Object> keyPoints = new ArrayList<>();
            for (Object k : Check.array(q.getOrDefault("keyPoints", List.of()), 50)) {
                keyPoints.add(Check.text(k, 4000));
            }
            List<?> qPages = (List<?>) qSource.get("pages");
            questions.add(order("id", Check.id(q.get("id")), "type", qType,
                    "stem", Check.text(q.get("stem")), "options", options, "answer", answer,
                    "keyPoints", keyPoints,
                    "explanation", Check.text(q.getOrDefault("explanation", ""), Check.MAX_TEXT, true),
                    "difficulty", (int) Check.num(q.getOrDefault("difficulty", 2), 1, 3),
                    "origin", Check.named(q.getOrDefault("origin", origin), Check.ORIGINS),
                    "sourceId", qSource.get("id"),
                    "page", (int) Check.num(q.getOrDefault("page", 0), 0, qPages.size() - 1),
                    "quote", Check.text(q.getOrDefault("quote", ""), Check.MAX_TEXT, true)));
        }
        point.put("questions", questions);
        List<Map<String, Object>> flashcards = new ArrayList<>();
        for (Object fRaw : Check.array(p.getOrDefault("flashcards", List.of()), 200)) {
            Map<String, Object> f = Check.record(fRaw);
            Map<String, Object> fSource = byId.get(f.get("sourceId"));
            Check.check(fSource != null, "闪卡缺少对应的资料。");
            List<?> fPages = (List<?>) fSource.get("pages");
            flashcards.add(order("id", Check.id(f.get("id")),
                    "front", Check.text(f.get("front")), "back", Check.text(f.get("back")),
                    "origin", Check.named(f.getOrDefault("origin", origin), Check.ORIGINS),
                    "sourceId", fSource.get("id"),
                    "page", (int) Check.num(f.getOrDefault("page", 0), 0, fPages.size() - 1),
                    "quote", Check.text(f.getOrDefault("quote", ""), Check.MAX_TEXT, true)));
        }
        point.put("flashcards", flashcards);
        if (p.get("track") != null) {
            point.put("track", progressData(p.get("track")));
        }
        return point;
    }

    public static Map<String, Object> validateWorkspaceV2(Object value) {
        Map<String, Object> data = Check.record(value);
        Check.check(((Number) data.getOrDefault("version", -1)).intValue() == 2, "个人备份版本不兼容。");
        String name = Check.text(data.get("name"), 128);
        Set<String> courseIds = new java.util.HashSet<>();
        Set<String> allPoints = new java.util.HashSet<>();
        Set<String> allQuestions = new java.util.HashSet<>();
        Set<String> allFlashcards = new java.util.HashSet<>();
        List<Map<String, Object>> courses = new ArrayList<>();
        Map<String, Map<String, Map<String, Object>>> sourcesByCourse = new LinkedHashMap<>();
        for (Object cRaw : Check.array(data.get("courses"), 2000)) {
            Map<String, Object> c = Check.record(cRaw);
            Map<String, Object> course = new LinkedHashMap<>();
            course.put("id", Check.id(c.get("id"), courseIds));
            course.put("name", Check.text(c.get("name"), 512));
            course.put("cover", (int) Check.num(c.get("cover"), 0, 3));
            course.put("exam", c.get("exam") != null && !"".equals(c.get("exam")) ? Check.day(c.get("exam")) : "");
            course.put("goal", (int) Check.num(c.get("goal")));
            Check.check((Integer) course.get("goal") == 60 || (Integer) course.get("goal") == 80
                    || (Integer) course.get("goal") == 90);
            course.put("minutes", (int) Check.num(c.get("minutes"), 1, 1440));
            course.put("updated", Check.num(c.get("updated")));
            if (c.get("sample") != null) {
                course.put("sample", (int) Check.num(c.get("sample"), 0, Check.SAMPLE_COUNT - 1));
            }
            List<Map<String, Object>> sources = validateSources(c.get("sources"));
            Set<String> sourceIds = new java.util.HashSet<>();
            for (Map<String, Object> s : sources) {
                Check.id(s.get("id"), sourceIds);
            }
            Map<String, Map<String, Object>> byId = new LinkedHashMap<>();
            for (Map<String, Object> s : sources) {
                byId.put((String) s.get("id"), s);
            }
            sourcesByCourse.put((String) course.get("id"), byId);
            List<Object> rawPoints = Check.array(c.get("points"), 10000);
            Set<String> pointIds = new java.util.HashSet<>();
            for (Object p : rawPoints) {
                String pid = Check.id(Check.record(p).get("id"));
                Check.check(allPoints.add(pid), "文件包含无效或重复的编号。");
                pointIds.add(pid);
            }
            List<Map<String, Object>> points = new ArrayList<>();
            for (Object pRaw : rawPoints) {
                Map<String, Object> point = validateV2Point(Check.record(pRaw), byId, pointIds);
                for (Map<String, Object> q : (List<Map<String, Object>>) point.get("questions")) {
                    Check.id(q.get("id"), allQuestions);
                }
                for (Map<String, Object> f : (List<Map<String, Object>>) point.get("flashcards")) {
                    Check.id(f.get("id"), allFlashcards);
                }
                points.add(point);
            }
            List<Map<String, Object>> history = new ArrayList<>();
            for (Object hRaw : Check.array(c.get("history"), 1_000_000)) {
                Map<String, Object> item = Check.record(hRaw);
                Check.check(item.get("point") instanceof String pid && pointIds.contains(pid),
                        "练习记录中存在无效的考点编号。");
                history.add(order("point", item.get("point"), "day", Check.day(item.get("day")),
                        "ok", Check.flag(item.get("ok"))));
            }
            course.put("sources", sources);
            course.put("points", points);
            course.put("history", history);
            courses.add(course);
        }
        Set<String> fragmentIds = new java.util.HashSet<>();
        List<Map<String, Object>> fragments = new ArrayList<>();
        if (data.get("fragments") != null) {
            for (Object fRaw : Check.array(data.get("fragments"), 10000)) {
                fragments.add(validateV2Fragment(Check.record(fRaw), sourcesByCourse, fragmentIds));
            }
        }
        Set<String> threadIds = new java.util.HashSet<>();
        List<Map<String, Object>> threads = new ArrayList<>();
        if (data.get("threads") != null) {
            for (Object tRaw : Check.array(data.get("threads"), 2000)) {
                threads.add(validateV2Thread(Check.record(tRaw), fragmentIds, threadIds));
            }
        }
        // 对抗评审 BE-1：里程碑随备份逐字回迁的导入面。三键白名单外键忽略（前向兼容），
        // 值只认 ts>0 的毫秒原值（day 是 ts 的派生投影，导入端由 msLocalDay 重导出）；
        // 坏条目宁缺毋滥跳过——还原后回填照常补漏，绝不让派生数据卡死整份档案的还原。
        Map<String, Object> milestones = new LinkedHashMap<>();
        if (data.get("milestones") != null) {
            Map<String, Object> ms = Check.record(data.get("milestones"));
            for (String key : List.of(MS_THREAD_CLOSE, MS_COURT_WIN, MS_REVIVAL)) {
                if (ms.get(key) == null) {
                    continue;
                }
                Map<String, Object> entry = Check.record(ms.get(key));
                if (entry.get("ts") instanceof Number n && n.longValue() > 0) {
                    milestones.put(key, order("ts", n.longValue()));
                }
            }
        }
        if (fragments.isEmpty() && threads.isEmpty()) {
            if (milestones.isEmpty()) {
                return order("version", 2, "name", name, "courses", courses);
            }
            return order("version", 2, "name", name, "courses", courses, "milestones", milestones);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("version", 2);
        out.put("name", name);
        out.put("courses", courses);
        if (!fragments.isEmpty()) {
            out.put("fragments", fragments);
        }
        if (!threads.isEmpty()) {
            out.put("threads", threads);
        }
        if (!milestones.isEmpty()) {
            out.put("milestones", milestones);
        }
        return out;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> validateV2Fragment(Map<String, Object> f,
                                                          Map<String, Map<String, Map<String, Object>>> sourcesByCourse,
                                                          Set<String> fragmentIds) {
        String id = Check.id(f.get("id"), fragmentIds);
        String courseId = Check.id(f.get("courseId"));
        Map<String, Map<String, Object>> bySource = sourcesByCourse.get(courseId);
        Check.check(bySource != null, "碎片缺少对应的课程。");
        String sourceId = Check.id(f.get("sourceId"));
        Map<String, Object> source = bySource.get(sourceId);
        Check.check(source != null, "碎片缺少对应的资料。");
        List<Map<String, Object>> pages = (List<Map<String, Object>>) source.get("pages");
        int page = (int) Check.num(f.get("page"), 0, pages.size() - 1);
        String quote = Check.text(f.get("quote"), 8000, false, "碎片摘录不能为空。");
        Check.check(!quote.trim().isEmpty(), "碎片摘录不能为空。");
        int[] range = fragmentRange(f, String.valueOf(pages.get(page).get("text")), quote);
        String note = Check.text(f.getOrDefault("note", ""), 4000, true, "碎片笔记过长。");
        List<Object> tags = cleanTags(f.get("tags"));
        long created = f.get("created") == null ? 0 : Check.num(f.get("created"));
        return order("id", id, "courseId", courseId, "sourceId", sourceId, "page", page,
                "quote", quote, "start", range[0], "end", range[1],
                "note", note, "tags", tags, "created", created,
                "selfOk", (int) (f.get("selfOk") instanceof Number n ? n.longValue() : 0),
                "selfNext", f.get("selfNext") instanceof Number n ? n.longValue() : 0);
    }

    private static Map<String, Object> validateV2Thread(Map<String, Object> t, Set<String> fragmentIds,
                                                        Set<String> threadIds) {
        String id = Check.id(t.get("id"), threadIds);
        String title = Check.text(t.get("title"), 200, "线索标题不能为空。");
        String note = Check.text(t.getOrDefault("note", ""), 4000, true, "线索说明过长。");
        long created = t.get("created") == null ? 0 : Check.num(t.get("created"));
        long updated = t.get("updated") == null ? created : Check.num(t.get("updated"));
        String claim = Check.text(t.getOrDefault("claim", ""), 500, true, "主张过长。");
        List<Object> open = openQuestions(t.get("open"));
        Object memberSource = t.get("members") != null ? t.get("members") : t.getOrDefault("fragmentIds", List.of());
        List<Map<String, Object>> members = memberList(memberSource);
        for (Map<String, Object> member : members) {
            Check.check(fragmentIds.contains((String) member.get("id")), "线索引用了不存在的碎片。");
        }
        return order("id", id, "title", title, "note", note, "claim", claim, "open", open,
                "created", created, "updated", updated, "members", members,
                "fragmentIds", memberIds(members), "debates",
                t.get("debates") instanceof List<?> ? t.get("debates") : List.of());
    }

    private static List<Map<String, Object>> studyContentFromCards(Object value, String sourceId,
                                                                   int pageCount) {
        Check.check(value instanceof List<?> list && !list.isEmpty() && list.size() <= 200,
                "没有提取到新的考点。");
        List<Map<String, Object>> normalized = new ArrayList<>();
        for (Object cRaw : (List<?>) value) {
            Map<String, Object> card = Check.record(cRaw);
            Map<String, Object> c = studyContent(card);
            Check.check(sourceId.equals(card.get("sourceId")), "考点出处与资料不一致。");
            c.put("sourceId", sourceId);
            c.put("page", (int) Check.num(card.get("page"), 0, pageCount - 1));
            normalized.add(c);
        }
        return normalized;
    }

    // ------------------------------------------------- import / migrate / backup

    private void clearAll(Connection conn) throws SQLException {
        try (Statement st = conn.createStatement()) {
            st.execute("DELETE FROM debates");
            st.execute("DELETE FROM thread_fragments");
            st.execute("DELETE FROM threads");
            st.execute("DELETE FROM fragments");
            st.execute("DELETE FROM citations");
            st.execute("DELETE FROM courses");
            st.execute("DELETE FROM meta");
            // 里程碑随全量置换一起清空：它是数据派生的"真值"，置换后紧跟 backfillMilestones
            // 从刚导入的 threads/debates/attempts 重放重建（个人备份还原=自己的历史，理应在场）。
            st.execute("DELETE FROM milestones");
        }
    }

    private void saveProgress(Connection conn, String pointId, Map<String, Object> track) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement(
                "INSERT OR REPLACE INTO point_progress(point_id,tries,correct,miss,streak,ok,day,next,last,mode) "
                        + "VALUES(?,?,?,?,?,?,?,?,?,?)")) {
            ps.setString(1, pointId);
            ps.setLong(2, (Long) track.get("tries"));
            ps.setLong(3, (Long) track.get("correct"));
            ps.setLong(4, (Long) track.get("miss"));
            ps.setLong(5, (Long) track.get("streak"));
            ps.setObject(6, track.get("ok") == null ? null : (Boolean.TRUE.equals(track.get("ok")) ? 1 : 0));
            ps.setString(7, track.getOrDefault("day", "").toString());
            ps.setString(8, track.getOrDefault("next", "").toString());
            ps.setString(9, track.get("last") == null ? null : (String) track.get("last"));
            ps.setString(10, track.get("mode") == null ? null : (String) track.get("mode"));
            ps.executeUpdate();
        }
    }

    private void insertV1Course(Connection conn, Map<String, Object> course, long position,
                                Set<String> usedPointIds) throws SQLException {
        String cid = (String) course.get("id");
        try (PreparedStatement ps = conn.prepareStatement(
                "INSERT INTO courses(id,name,cover,exam,goal,minutes,updated,created_from_sample,position) "
                        + "VALUES(?,?,?,?,?,?,?,?,?)")) {
            ps.setString(1, cid);
            ps.setString(2, (String) course.get("name"));
            ps.setLong(3, (Integer) course.get("cover"));
            ps.setString(4, (String) course.get("exam"));
            ps.setLong(5, (Integer) course.get("goal"));
            ps.setLong(6, (Integer) course.get("minutes"));
            ps.setLong(7, (Long) course.get("updated"));
            if (course.get("sample") != null) {
                ps.setLong(8, (Integer) course.get("sample"));
            } else {
                ps.setNull(8, java.sql.Types.INTEGER);
            }
            ps.setLong(9, position);
            ps.executeUpdate();
        }
        int i = 0;
        for (Map<String, Object> s : (List<Map<String, Object>>) course.get("sources")) {
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT INTO sources(course_id,id,name,type,pages_json,position) VALUES(?,?,?,?,?,?)")) {
                ps.setString(1, cid);
                ps.setString(2, (String) s.get("id"));
                ps.setString(3, (String) s.get("name"));
                ps.setString(4, (String) s.get("type"));
                ps.setString(5, Json.dumps(s.get("pages")));
                ps.setLong(6, i);
                ps.executeUpdate();
            }
            i++;
        }
        Map<String, String> mapping = new LinkedHashMap<>();
        int p = 0;
        for (Map<String, Object> point : (List<Map<String, Object>>) course.get("points")) {
            String original = (String) point.get("id");
            String pid = !usedPointIds.contains(original) ? original : newId("p");
            usedPointIds.add(pid);
            mapping.put(original, pid);
            insertLocalPoint(conn, cid, pid, point, p);
            if (point.get("track") != null) {
                saveProgress(conn, pid, (Map<String, Object>) point.get("track"));
            }
            p++;
        }
        for (Map<String, Object> h : (List<Map<String, Object>>) course.get("history")) {
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT INTO attempts(point_id,question_id,ok,answer,mode,day,created) VALUES(?,NULL,?,?,?,?,?)")) {
                ps.setString(1, mapping.getOrDefault(h.get("point"), (String) h.get("point")));
                ps.setLong(2, Boolean.TRUE.equals(h.get("ok")) ? 1 : 0);
                ps.setString(3, "");
                ps.setString(4, "");
                ps.setString(5, (String) h.get("day"));
                ps.setLong(6, 0);
                ps.executeUpdate();
            }
        }
    }

    public Map<String, Object> migrateV1(Map<String, Object> data) {
        Check.check(!hasCourses(), "服务端已有课程，无需再迁移。");
        return replaceWithV1(data);
    }

    private Map<String, Object> replaceWithV1(Map<String, Object> data) {
        Map<String, Object> validated = validateWorkspaceV1(data);
        tx(conn -> {
            clearAll(conn);
            try (PreparedStatement ps = conn.prepareStatement("INSERT OR REPLACE INTO meta(key,value) VALUES(?,?)")) {
                ps.setString(1, "name");
                ps.setString(2, (String) validated.get("name"));
                ps.executeUpdate();
                ps.setString(1, "initialized");
                ps.setString(2, "1");
                ps.executeUpdate();
            }
            Set<String> used = new java.util.HashSet<>();
            long position = 0;
            for (Map<String, Object> course : (List<Map<String, Object>>) validated.get("courses")) {
                insertV1Course(conn, course, position++, used);
            }
            // v1 无 threads/debates：只会回填出复活——导入的历史确有其事，静默记真值不弹事件。
            backfillMilestones(conn);
        });
        return workspace();
    }

    private Map<String, Object> replaceWithV2(Map<String, Object> data) {
        Map<String, Object> validated = validateWorkspaceV2(data);
        tx(conn -> {
            clearAll(conn);
            try (PreparedStatement ps = conn.prepareStatement("INSERT OR REPLACE INTO meta(key,value) VALUES(?,?)")) {
                ps.setString(1, "name");
                ps.setString(2, (String) validated.get("name"));
                ps.executeUpdate();
                ps.setString(1, "initialized");
                ps.setString(2, "1");
                ps.executeUpdate();
            }
            long position = 0;
            for (Map<String, Object> course : (List<Map<String, Object>>) validated.get("courses")) {
                insertV2Course(conn, course, position++);
            }
            long fragmentPosition = 0;
            for (Object fRaw : (List<?>) validated.getOrDefault("fragments", List.of())) {
                insertFragment(conn, (Map<String, Object>) fRaw, fragmentPosition++);
            }
            long threadPosition = 0;
            for (Object tRaw : (List<?>) validated.getOrDefault("threads", List.of())) {
                insertThread(conn, (Map<String, Object>) tRaw, threadPosition++);
            }
            // 对抗评审 BE-1（must-fix）：备份自带的里程碑原值先落键——真首达时刻以文件为准，
            // 优先于重放推算（判决导出面每线程只有最近 5 份，重放窗口不足以找回所有首胜）。
            // ref_id 不进备份形状（投影只有 {day,ts}），还原后留空不碍契约。
            if (validated.get("milestones") instanceof Map<?, ?> mm) {
                for (Map.Entry<?, ?> e : mm.entrySet()) {
                    if (e.getValue() instanceof Map<?, ?> value && value.get("ts") instanceof Number n
                            && n.longValue() > 0) {
                        insertMilestone(conn, String.valueOf(e.getKey()), null, n.longValue());
                    }
                }
            }
            // 备份还原后重放历史（design D5 同源逻辑）：还原的就是本人档案，
            // 三键理应从导入数据如实重建；INSERT OR IGNORE 天然幂等——上面已落的原值不会被改写，
            // 重放只为旧备份（无 milestones 字段）与漏键补史。
            backfillMilestones(conn);
        });
        return workspace();
    }

    private void insertV2Course(Connection conn, Map<String, Object> course, long position) throws SQLException {
        String cid = (String) course.get("id");
        try (PreparedStatement ps = conn.prepareStatement(
                "INSERT INTO courses(id,name,cover,exam,goal,minutes,updated,created_from_sample,position) "
                        + "VALUES(?,?,?,?,?,?,?,?,?)")) {
            ps.setString(1, cid);
            ps.setString(2, (String) course.get("name"));
            ps.setLong(3, (Integer) course.get("cover"));
            ps.setString(4, (String) course.get("exam"));
            ps.setLong(5, (Integer) course.get("goal"));
            ps.setLong(6, (Integer) course.get("minutes"));
            ps.setLong(7, (Long) course.get("updated"));
            if (course.get("sample") != null) {
                ps.setLong(8, (Integer) course.get("sample"));
            } else {
                ps.setNull(8, java.sql.Types.INTEGER);
            }
            ps.setLong(9, position);
            ps.executeUpdate();
        }
        int i = 0;
        for (Map<String, Object> s : (List<Map<String, Object>>) course.get("sources")) {
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT INTO sources(course_id,id,name,type,pages_json,position) VALUES(?,?,?,?,?,?)")) {
                ps.setString(1, cid);
                ps.setString(2, (String) s.get("id"));
                ps.setString(3, (String) s.get("name"));
                ps.setString(4, (String) s.get("type"));
                ps.setString(5, Json.dumps(s.get("pages")));
                ps.setLong(6, i);
                ps.executeUpdate();
            }
            i++;
        }
        int pIndex = 0;
        for (Map<String, Object> p : (List<Map<String, Object>>) course.get("points")) {
            String pid = (String) p.get("id");
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT INTO points(id,course_id,section,title,body,explanation,examples_json,"
                            + "misconceptions_json,importance,priority,reason,origin,source_id,page,quote,position) "
                            + "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")) {
                ps.setString(1, pid);
                ps.setString(2, cid);
                ps.setString(3, (String) p.get("section"));
                ps.setString(4, (String) p.get("title"));
                ps.setString(5, (String) p.get("body"));
                ps.setString(6, (String) p.get("explanation"));
                ps.setString(7, Json.dumps(p.get("examples")));
                ps.setString(8, Json.dumps(p.get("misconceptions")));
                ps.setLong(9, (Integer) p.get("importance"));
                ps.setLong(10, (Integer) p.get("priority"));
                ps.setString(11, (String) p.get("reason"));
                ps.setString(12, (String) p.get("origin"));
                ps.setString(13, (String) p.get("sourceId"));
                ps.setLong(14, (Integer) p.get("page"));
                ps.setString(15, (String) p.get("quote"));
                ps.setLong(16, pIndex);
                ps.executeUpdate();
            }
            int j = 0;
            for (Map<String, Object> q : (List<Map<String, Object>>) p.get("questions")) {
                Object answer = q.get("answer");
                insertQuestion(conn, (String) q.get("id"), cid, pid, (String) q.get("type"),
                        (String) q.get("stem"), Json.dumps(q.get("options")),
                        answer instanceof String s ? s : Json.dumps(answer),
                        Json.dumps(q.get("keyPoints")), (String) q.get("explanation"),
                        (Integer) q.get("difficulty"), (String) q.get("origin"), (String) q.get("sourceId"),
                        ((Integer) q.get("page")).longValue(), (String) q.get("quote"), j);
                if (!"".equals(q.get("sourceId")) && !((String) q.getOrDefault("quote", "")).isEmpty()) {
                    cite(conn, "question", (String) q.get("id"), (String) q.get("sourceId"),
                            ((Integer) q.get("page")).longValue(), (String) q.get("quote"));
                }
                j++;
            }
            j = 0;
            for (Map<String, Object> f : (List<Map<String, Object>>) p.get("flashcards")) {
                insertFlashcard(conn, (String) f.get("id"), pid, (String) f.get("front"), (String) f.get("back"),
                        (String) f.get("origin"), (String) f.get("sourceId"),
                        ((Integer) f.get("page")).longValue(), (String) f.get("quote"), j);
                if (!"".equals(f.get("sourceId")) && !((String) f.getOrDefault("quote", "")).isEmpty()) {
                    cite(conn, "flashcard", (String) f.get("id"), (String) f.get("sourceId"),
                            ((Integer) f.get("page")).longValue(), (String) f.get("quote"));
                }
                j++;
            }
            if (!"".equals(p.get("sourceId")) && !((String) p.getOrDefault("quote", "")).isEmpty()) {
                cite(conn, "point", pid, (String) p.get("sourceId"), ((Integer) p.get("page")).longValue(),
                        (String) p.get("quote"));
            }
            if (p.get("track") != null) {
                saveProgress(conn, pid, (Map<String, Object>) p.get("track"));
            }
            pIndex++;
        }
        for (Map<String, Object> p : (List<Map<String, Object>>) course.get("points")) {
            for (Object pre : (List<Object>) p.get("prerequisites")) {
                try (PreparedStatement ps = conn.prepareStatement(
                        "INSERT OR IGNORE INTO point_relations(point_id,prerequisite_id) VALUES(?,?)")) {
                    ps.setString(1, (String) p.get("id"));
                    ps.setString(2, (String) pre);
                    ps.executeUpdate();
                }
            }
        }
        for (Map<String, Object> h : (List<Map<String, Object>>) course.get("history")) {
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT INTO attempts(point_id,question_id,ok,answer,mode,day,created) VALUES(?,NULL,?,?,?,?,?)")) {
                ps.setString(1, (String) h.get("point"));
                ps.setLong(2, Boolean.TRUE.equals(h.get("ok")) ? 1 : 0);
                ps.setString(3, "");
                ps.setString(4, "");
                ps.setString(5, (String) h.get("day"));
                ps.setLong(6, 0);
                ps.executeUpdate();
            }
        }
    }

    private Map<String, Object> importCoursePackage(Map<String, Object> data) {
        Check.record(data);
        String name = Check.text(data.get("name"), 36, "请填写不超过 36 个字的课程名。");
        int cover = (int) Check.num(data.getOrDefault("cover", 3), 0, 3);
        List<Map<String, Object>> points = new ArrayList<>();
        for (Object item : Check.array(data.get("points"), 10000, 1)) {
            points.add(studyContent(item));
        }
        String cid = newId("c");
        String sourceId = "s" + newId("");
        List<Map<String, Object>> pages = new ArrayList<>();
        for (int i = 0; i < points.size(); i++) {
            pages.add(order("label", "摘录 " + (i + 1), "text", points.get(i).get("quote")));
        }
        Map<String, Object> source = order("id", sourceId, "type", "notes", "name", "共享课程摘录", "pages", pages);
        List<Map<String, Object>> seedPoints = new ArrayList<>();
        for (int i = 0; i < points.size(); i++) {
            Map<String, Object> p = new LinkedHashMap<>(points.get(i));
            p.put("id", newId("p"));
            p.put("sourceId", sourceId);
            p.put("page", i);
            seedPoints.add(p);
        }
        Map<String, Object> course = new LinkedHashMap<>();
        course.put("id", cid);
        course.put("name", name);
        course.put("cover", cover);
        course.put("exam", "");
        course.put("goal", 80);
        course.put("minutes", 30);
        course.put("updated", nowMs());
        course.put("sources", List.of(source));
        course.put("points", seedPoints);
        course.put("history", List.of());
        Map<String, Object> validated = validateV1Course(course, new java.util.HashSet<>());
        tx(conn -> {
            long pos;
            try (Statement st = conn.createStatement();
                 ResultSet rs = st.executeQuery("SELECT COALESCE(MIN(position),0)-1 FROM courses")) {
                rs.next();
                pos = rs.getLong(1);
            }
            insertV1Course(conn, validated, pos, new java.util.HashSet<>());
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT OR REPLACE INTO meta(key,value) VALUES('initialized','1')")) {
                ps.executeUpdate();
            }
        });
        return workspace();
    }

    public Map<String, Object> exportBackup() {
        Map<String, Object> ws = workspace();
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("version", 2);
        data.put("name", ws.get("name"));
        data.put("courses", ws.get("courses"));
        if (ws.containsKey("fragments")) {
            data.put("fragments", ws.get("fragments"));
        }
        if (ws.containsKey("threads")) {
            data.put("threads", ws.get("threads"));
        }
        // 对抗评审 BE-1（must-fix）：里程碑必须随备份逐字导出。workspace 投影对每线程只带最近
        // 5 份判决，首胜滑出窗口后"删表重放"再也算不回它——换手机还原即档案虚缺，直接违背
        // "换手机不虚报"。真值以导出时的投影为准随文件走（投影本就含三键全量，无窗口限制）；
        // 导入端（validateWorkspaceV2 + replaceWithV2）先落导入原值，回填只补漏。
        // 旧导入端忽略未知键：向后兼容。
        data.put("milestones", ws.getOrDefault("milestones", new LinkedHashMap<String, Object>()));
        return order("kind", "zhiyu-backup", "version", 2, "data", data);
    }

    public Map<String, Object> importBackup(Map<String, Object> payload) {
        Map<String, Object> data = Check.record(payload);
        Object kind = data.get("kind");
        Object version = data.get("version");
        Check.check(("zhiyu-backup".equals(kind) || "zhiyu-course".equals(kind))
                        && version instanceof Number v && (v.intValue() == 1 || v.intValue() == 2),
                "请使用知屿行舟导出的个人备份或课程包。");
        Object inner = data.get("data");
        if ("zhiyu-course".equals(kind)) {
            Check.check(((Number) version).intValue() == 1, "请使用知屿行舟导出的个人备份或课程包。");
            return importCoursePackage(Check.record(inner));
        }
        if (((Number) version).intValue() == 1) {
            return replaceWithV1(Check.record(inner));
        }
        return replaceWithV2(Check.record(inner));
    }

    // -------------------------------------------------------- jobs / steps / cache

    public Map<String, Object> createJob(String courseId, String model) {
        String jobId = newId("j");
        long now = nowMs();
        tx(conn -> {
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT INTO generation_jobs(id,course_id,mode,status,model,error,created,updated) "
                            + "VALUES(?,?,?,?,?,?,?,?)")) {
                ps.setString(1, jobId);
                ps.setString(2, courseId);
                ps.setString(3, "ai");
                ps.setString(4, "pending");
                ps.setString(5, model);
                ps.setString(6, "");
                ps.setLong(7, now);
                ps.setLong(8, now);
                ps.executeUpdate();
            }
        });
        return getJob(jobId);
    }

    public Map<String, Object> getJob(String jobId) {
        return read(conn -> firstRow(conn, "SELECT * FROM generation_jobs WHERE id=?", jobId));
    }

    public Map<String, Object> latestJob(String courseId) {
        return read(conn -> {
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT * FROM generation_jobs WHERE course_id=? ORDER BY created DESC, rowid DESC LIMIT 1")) {
                ps.setString(1, courseId);
                try (ResultSet rs = ps.executeQuery()) {
                    return rs.next() ? snapshot(rs) : null;
                }
            }
        });
    }

    public Map<String, Object> activeJob(String courseId) {
        return read(conn -> {
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT * FROM generation_jobs WHERE course_id=? AND status IN ('pending','running') "
                            + "ORDER BY created DESC, rowid DESC LIMIT 1")) {
                ps.setString(1, courseId);
                try (ResultSet rs = ps.executeQuery()) {
                    return rs.next() ? snapshot(rs) : null;
                }
            }
        });
    }

    public void updateJob(String jobId, Map<String, Object> fields) {
        Map<String, Object> allowed = new LinkedHashMap<>();
        for (String key : List.of("status", "error", "model")) {
            if (fields.containsKey(key)) {
                allowed.put(key, fields.get(key));
            }
        }
        if (allowed.isEmpty()) {
            return;
        }
        tx(conn -> {
            StringBuilder sql = new StringBuilder("UPDATE generation_jobs SET updated=?");
            List<Object> args = new ArrayList<>();
            args.add(nowMs());
            for (Map.Entry<String, Object> e : allowed.entrySet()) {
                sql.append(", ").append(e.getKey()).append("=?");
                args.add(e.getValue());
            }
            sql.append(" WHERE id=?");
            args.add(jobId);
            try (PreparedStatement ps = conn.prepareStatement(sql.toString())) {
                for (int i = 0; i < args.size(); i++) {
                    ps.setObject(i + 1, args.get(i));
                }
                ps.executeUpdate();
            }
        });
    }

    public Map<String, Object> addStep(String jobId, String stepKey, String kind, Long position, String cacheKey) {
        Map<String, Object> existing = getStep(jobId, stepKey);
        if (existing != null) {
            return existing;
        }
        String stepId = newId("t");
        tx(conn -> {
            long pos = position == null ? -1 : position;
            if (pos < 0) {
                try (PreparedStatement ps = conn.prepareStatement(
                        "SELECT COALESCE(MAX(position)+1,0) FROM generation_steps WHERE job_id=?")) {
                    ps.setString(1, jobId);
                    try (ResultSet rs = ps.executeQuery()) {
                        rs.next();
                        pos = rs.getLong(1);
                    }
                }
            }
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT INTO generation_steps(id,job_id,step_key,kind,status,attempts,error,cache_key,result_json,"
                            + "position) VALUES(?,?,?,?,?,?,?,?,?,?)")) {
                ps.setString(1, stepId);
                ps.setString(2, jobId);
                ps.setString(3, stepKey);
                ps.setString(4, kind);
                ps.setString(5, "pending");
                ps.setLong(6, 0);
                ps.setString(7, "");
                ps.setString(8, cacheKey == null ? "" : cacheKey);
                ps.setString(9, "{}");
                ps.setLong(10, pos);
                ps.executeUpdate();
            }
        });
        return getStep(jobId, stepKey);
    }

    public Map<String, Object> getStep(String jobId, String stepKey) {
        return read(conn -> {
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT * FROM generation_steps WHERE job_id=? AND step_key=?")) {
                ps.setString(1, jobId);
                ps.setString(2, stepKey);
                try (ResultSet rs = ps.executeQuery()) {
                    return rs.next() ? snapshot(rs) : null;
                }
            }
        });
    }

    public List<Map<String, Object>> listSteps(String jobId) {
        return read(conn -> {
            List<Map<String, Object>> out = new ArrayList<>();
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT * FROM generation_steps WHERE job_id=? ORDER BY position, rowid")) {
                ps.setString(1, jobId);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        out.add(snapshot(rs));
                    }
                }
            }
            return out;
        });
    }

    public void updateStep(String stepId, Map<String, Object> fields) {
        Map<String, Object> allowed = new LinkedHashMap<>();
        for (String key : List.of("status", "attempts", "error", "cache_key", "result_json")) {
            if (fields.containsKey(key)) {
                allowed.put(key, fields.get(key));
            }
        }
        if (allowed.containsKey("result_json") && !(allowed.get("result_json") instanceof String)) {
            allowed.put("result_json", Json.dumps(allowed.get("result_json")));
        }
        if (allowed.isEmpty()) {
            return;
        }
        tx(conn -> {
            StringBuilder sql = new StringBuilder("UPDATE generation_steps SET ");
            List<Object> args = new ArrayList<>();
            boolean first = true;
            for (Map.Entry<String, Object> e : allowed.entrySet()) {
                if (!first) {
                    sql.append(", ");
                }
                sql.append(e.getKey()).append("=?");
                args.add(e.getValue());
                first = false;
            }
            sql.append(" WHERE id=?");
            args.add(stepId);
            try (PreparedStatement ps = conn.prepareStatement(sql.toString())) {
                for (int i = 0; i < args.size(); i++) {
                    ps.setObject(i + 1, args.get(i));
                }
                ps.executeUpdate();
            }
        });
    }

    public Map<String, Object> nextPendingStep(String jobId) {
        return read(conn -> {
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT * FROM generation_steps WHERE job_id=? AND status='pending' "
                            + "ORDER BY position, rowid LIMIT 1")) {
                ps.setString(1, jobId);
                try (ResultSet rs = ps.executeQuery()) {
                    return rs.next() ? snapshot(rs) : null;
                }
            }
        });
    }

    public List<String> resetInterrupted() {
        List<String> pending = new ArrayList<>();
        lock.lock();
        try (Connection conn = connect()) {
            conn.setAutoCommit(false);
            try (Statement st = conn.createStatement()) {
                st.executeUpdate("UPDATE generation_steps SET status='pending' WHERE status='running'");
                st.executeUpdate("UPDATE generation_jobs SET status='pending', updated=" + nowMs()
                        + " WHERE status='running'");
            }
            try (Statement st = conn.createStatement();
                 ResultSet rs = st.executeQuery(
                         "SELECT id FROM generation_jobs WHERE status='pending' ORDER BY created, rowid")) {
                while (rs.next()) {
                    pending.add(rs.getString(1));
                }
            }
            conn.commit();
        } catch (SQLException e) {
            throw new Problem("本机服务处理失败，请稍后重试。", 500);
        } finally {
            lock.unlock();
        }
        return pending;
    }

    /** Parked-by-resume jobs become pending again once a model is configured. */
    public List<String> revivePaused() {
        List<String> ids = new ArrayList<>();
        lock.lock();
        try (Connection conn = connect()) {
            conn.setAutoCommit(false);
            try (Statement st = conn.createStatement();
                 ResultSet rs = st.executeQuery(
                         "SELECT id FROM generation_jobs WHERE status='paused' ORDER BY created, rowid")) {
                while (rs.next()) {
                    ids.add(rs.getString(1));
                }
            }
            try (Statement st = conn.createStatement()) {
                st.executeUpdate("UPDATE generation_jobs SET status='pending', error='', updated=" + nowMs()
                        + " WHERE status='paused'");
            }
            conn.commit();
        } catch (SQLException e) {
            throw new Problem("本机服务处理失败，请稍后重试。", 500);
        } finally {
            lock.unlock();
        }
        return ids;
    }

    /** Fold the WAL back into the main db file so copying it is safe again. */
    /**
     * 逻辑占用（字节）= (page_count − freelist_count) × page_size：真正承载数据的页，
     * 不含删除后留在盘上等复用的空闲页。每用户存储配额（user-storage-quota）用它做主口径：
     * SQLite 不开 auto_vacuum，删除不会让文件变小，物理口径下“删光数据也超限”等于把用户
     * 永久锁在写门外，而逻辑口径在删除后立即回落。量不到（PRAGMA 异常）返回 -1，由调用方
     * 回退到物理大小——配额宁可少拦，不可误拦。
     */
    public long logicalBytes() {
        if (path.toString().equals(":memory:")) {
            return -1;
        }
        lock.lock();
        try (Connection conn = connect(); Statement st = conn.createStatement()) {
            long pageSize = pragmaLong(st, "PRAGMA page_size");
            long pages = pragmaLong(st, "PRAGMA page_count");
            long free = pragmaLong(st, "PRAGMA freelist_count");
            if (pageSize <= 0 || pages < 0 || free < 0) {
                return -1;
            }
            return Math.max(0, pages - free) * pageSize;
        } catch (SQLException e) {
            return -1;
        } finally {
            lock.unlock();
        }
    }

    private static long pragmaLong(Statement st, String pragma) throws SQLException {
        try (ResultSet rs = st.executeQuery(pragma)) {
            return rs.next() ? rs.getLong(1) : -1;
        }
    }

    public void checkpoint() {
        if (path.toString().equals(":memory:")) {
            return;
        }
        lock.lock();
        try (Connection conn = connect(); Statement st = conn.createStatement()) {
            st.execute("PRAGMA wal_checkpoint(TRUNCATE)");
        } catch (SQLException ignored) {
        } finally {
            lock.unlock();
        }
    }

    /**
     * Consistent snapshot via VACUUM INTO (safe while the service runs), kept in
     * data/backups. Only the newest {@code keep} snapshots survive.
     */
    public Path snapshot(int keep) {
        if (path.toString().equals(":memory:")) {
            return null;
        }
        Path dir = path.toAbsolutePath().getParent().resolve("backups");
        String stamp = java.time.LocalDateTime.now()
                .format(java.time.format.DateTimeFormatter.ofPattern("yyyyMMdd-HHmmssSSS"));
        Path dest = dir.resolve("zhiyu-" + stamp + ".db3");
        lock.lock();
        try {
            Files.createDirectories(dir);
            try (Connection conn = connect(); Statement st = conn.createStatement()) {
                st.execute("VACUUM INTO '" + dest.toString().replace("'", "''") + "'");
            }
            try (var list = Files.list(dir)) {
                List<Path> old = list.filter(f -> f.getFileName().toString().startsWith("zhiyu-")
                                && f.getFileName().toString().endsWith(".db3"))
                        .sorted(java.util.Comparator.comparing(f -> f.getFileName().toString())).toList();
                for (int i = 0; i < old.size() - keep; i++) {
                    Files.deleteIfExists(old.get(i));
                }
            }
            return dest;
        } catch (SQLException | IOException e) {
            return null;
        } finally {
            lock.unlock();
        }
    }

    /** Spring destroy hook: fold WAL to disk so a plain file copy after exit is complete. */
    public void close() {
        checkpoint();
    }

    public Object cacheGet(String cacheKey) {
        return read(conn -> {
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT result_json FROM cache_entries WHERE cache_key=?")) {
                ps.setString(1, cacheKey);
                try (ResultSet rs = ps.executeQuery()) {
                    if (!rs.next()) {
                        return null;
                    }
                    return Json.decoded(rs.getString(1), new LinkedHashMap<String, Object>());
                }
            }
        });
    }

    public void cachePut(String cacheKey, String model, String promptVersion, String contentHash, Object result) {
        tx(conn -> {
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT OR REPLACE INTO cache_entries(cache_key,model,prompt_version,content_hash,result_json,"
                            + "created) VALUES(?,?,?,?,?,?)")) {
                ps.setString(1, cacheKey);
                ps.setString(2, model);
                ps.setString(3, promptVersion);
                ps.setString(4, contentHash);
                ps.setString(5, Json.dumps(result));
                ps.setLong(6, nowMs());
                ps.executeUpdate();
            }
        });
    }

    // ------------------------------------------------------------- AI versions

    private List<Map<String, Object>> aiPayload(Connection conn, String courseId) throws SQLException {
        List<Map<String, Object>> payload = new ArrayList<>();
        List<Map<String, Object>> rows = new ArrayList<>();
        try (PreparedStatement ps = conn.prepareStatement(
                "SELECT * FROM points WHERE course_id=? AND origin='ai' ORDER BY position, rowid")) {
            ps.setString(1, courseId);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    rows.add(snapshot(rs));
                }
            }
        }
        for (Map<String, Object> row : rows) {
            String pid = (String) row.get("id");
            List<Object> prerequisites = new ArrayList<>();
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT prerequisite_id FROM point_relations WHERE point_id=?")) {
                ps.setString(1, pid);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        prerequisites.add(rs.getString(1));
                    }
                }
            }
            List<Map<String, Object>> questions = new ArrayList<>();
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT * FROM questions WHERE point_id=? ORDER BY position, rowid")) {
                ps.setString(1, pid);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        questions.add(order(
                                "type", rs.getString("type"),
                                "stem", rs.getString("stem"),
                                "options", Json.decoded(rs.getString("options_json"), new ArrayList<>()),
                                "answer", "multi".equals(rs.getString("type"))
                                        ? Json.decoded(rs.getString("answer"), new ArrayList<>())
                                        : rs.getString("answer"),
                                "keyPoints", Json.decoded(rs.getString("key_points_json"), new ArrayList<>()),
                                "explanation", rs.getString("explanation"),
                                "difficulty", Math.toIntExact(rs.getLong("difficulty")),
                                "sourceId", rs.getString("source_id"),
                                "page", Math.toIntExact(rs.getLong("page")),
                                "quote", rs.getString("quote")));
                    }
                }
            }
            List<Map<String, Object>> flashcards = new ArrayList<>();
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT * FROM flashcards WHERE point_id=? ORDER BY position, rowid")) {
                ps.setString(1, pid);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        flashcards.add(order(
                                "front", rs.getString("front"),
                                "back", rs.getString("back"),
                                "sourceId", rs.getString("source_id"),
                                "page", Math.toIntExact(rs.getLong("page")),
                                "quote", rs.getString("quote")));
                    }
                }
            }
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("key", pid);
            item.put("section", row.get("section"));
            item.put("title", row.get("title"));
            item.put("body", row.get("body"));
            item.put("explanation", row.get("explanation"));
            item.put("examples", Json.decoded((String) row.get("examples_json"), new ArrayList<>()));
            item.put("misconceptions", Json.decoded((String) row.get("misconceptions_json"), new ArrayList<>()));
            item.put("importance", row.get("importance"));
            item.put("priority", row.get("priority"));
            item.put("reason", row.get("reason"));
            item.put("sourceId", row.get("source_id"));
            item.put("page", row.get("page"));
            item.put("quote", row.get("quote"));
            item.put("prerequisites", prerequisites);
            item.put("questions", questions);
            item.put("flashcards", flashcards);
            payload.add(item);
        }
        return payload;
    }

    private void deleteAiPoints(Connection conn, String courseId) throws SQLException {
        List<String> ids = new ArrayList<>();
        try (PreparedStatement ps = conn.prepareStatement(
                "SELECT id FROM points WHERE course_id=? AND origin='ai'")) {
            ps.setString(1, courseId);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    ids.add(rs.getString(1));
                }
            }
        }
        for (String pid : ids) {
            deleteCitations(conn, "point", List.of(pid));
            List<String> qIds = idsOf(conn, "SELECT id FROM questions WHERE point_id=?", pid);
            deleteCitations(conn, "question", qIds);
            List<String> fIds = idsOf(conn, "SELECT id FROM flashcards WHERE point_id=?", pid);
            deleteCitations(conn, "flashcard", fIds);
            try (PreparedStatement ps = conn.prepareStatement("DELETE FROM points WHERE id=?")) {
                ps.setString(1, pid);
                ps.executeUpdate();
            }
        }
    }

    private static List<String> idsOf(Connection conn, String sql, String arg) throws SQLException {
        List<String> out = new ArrayList<>();
        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setString(1, arg);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    out.add(rs.getString(1));
                }
            }
        }
        return out;
    }

    @SuppressWarnings("unchecked")
    private void writeAiPoints(Connection conn, String courseId, List<Map<String, Object>> payload, String model)
            throws SQLException {
        long base = scalarLong(conn, "SELECT COALESCE(MAX(position)+1,0) FROM points WHERE course_id=?", courseId);
        Map<String, String> idMap = new LinkedHashMap<>();
        int i = 0;
        for (Map<String, Object> p : payload) {
            String pid = newId("p");
            idMap.put((String) p.get("key"), pid);
            String sourceId = p.get("sourceId") == null ? "" : (String) p.get("sourceId");
            long page = p.get("page") == null ? 0 : ((Number) p.get("page")).longValue();
            String quote = p.get("quote") == null ? "" : (String) p.get("quote");
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT INTO points(id,course_id,section,title,body,explanation,examples_json,"
                            + "misconceptions_json,importance,priority,reason,origin,source_id,page,quote,position) "
                            + "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")) {
                ps.setString(1, pid);
                ps.setString(2, courseId);
                ps.setString(3, p.getOrDefault("section", "").toString());
                ps.setString(4, (String) p.get("title"));
                ps.setString(5, p.getOrDefault("body", "").toString());
                ps.setString(6, p.getOrDefault("explanation", "").toString());
                ps.setString(7, Json.dumps(p.getOrDefault("examples", List.of())));
                ps.setString(8, Json.dumps(p.getOrDefault("misconceptions", List.of())));
                ps.setLong(9, ((Number) p.getOrDefault("importance", 3)).longValue());
                ps.setLong(10, ((Number) p.getOrDefault("priority", 2)).longValue());
                ps.setString(11, p.getOrDefault("reason", "").toString());
                ps.setString(12, "ai");
                ps.setString(13, sourceId);
                ps.setLong(14, page);
                ps.setString(15, quote);
                ps.setLong(16, base + i);
                ps.executeUpdate();
            }
            List<Map<String, Object>> citations = (List<Map<String, Object>>) p.get("citations");
            if (citations == null && !sourceId.isEmpty() && !quote.isEmpty()) {
                citations = List.of(order("sourceId", sourceId, "page", page, "quote", quote));
            }
            if (citations != null) {
                for (Map<String, Object> citation : citations) {
                    cite(conn, "point", pid, (String) citation.get("sourceId"),
                            ((Number) citation.getOrDefault("page", 0)).longValue(),
                            (String) citation.get("quote"));
                }
            }
            int j = 0;
            for (Map<String, Object> q : (List<Map<String, Object>>) p.getOrDefault("questions", List.of())) {
                String qid = newId("q");
                Object answer = q.get("answer");
                insertQuestion(conn, qid, courseId, pid, (String) q.get("type"), (String) q.get("stem"),
                        Json.dumps(q.getOrDefault("options", List.of())),
                        answer instanceof String s ? s : Json.dumps(answer),
                        Json.dumps(q.getOrDefault("keyPoints", List.of())),
                        q.getOrDefault("explanation", "").toString(),
                        ((Number) q.getOrDefault("difficulty", 2)).intValue(), "ai",
                        q.getOrDefault("sourceId", "").toString(),
                        ((Number) q.getOrDefault("page", 0)).longValue(),
                        q.getOrDefault("quote", "").toString(), j);
                if (!"".equals(q.getOrDefault("sourceId", "")) && !"".equals(q.getOrDefault("quote", ""))) {
                    cite(conn, "question", qid, (String) q.get("sourceId"),
                            ((Number) q.getOrDefault("page", 0)).longValue(), (String) q.get("quote"));
                }
                j++;
            }
            j = 0;
            for (Map<String, Object> f : (List<Map<String, Object>>) p.getOrDefault("flashcards", List.of())) {
                String fid = newId("f");
                insertFlashcard(conn, fid, pid, (String) f.get("front"), (String) f.get("back"), "ai",
                        f.getOrDefault("sourceId", "").toString(),
                        ((Number) f.getOrDefault("page", 0)).longValue(),
                        f.getOrDefault("quote", "").toString(), j);
                if (!"".equals(f.getOrDefault("sourceId", "")) && !"".equals(f.getOrDefault("quote", ""))) {
                    cite(conn, "flashcard", fid, (String) f.get("sourceId"),
                            ((Number) f.getOrDefault("page", 0)).longValue(), (String) f.get("quote"));
                }
                j++;
            }
            i++;
        }
        for (Map<String, Object> p : payload) {
            String pid = idMap.get(p.get("key"));
            for (Object pre : (List<Object>) p.getOrDefault("prerequisites", List.of())) {
                String target = idMap.get(String.valueOf(pre));
                if (target != null && !target.equals(pid)) {
                    try (PreparedStatement ps = conn.prepareStatement(
                            "INSERT OR IGNORE INTO point_relations(point_id,prerequisite_id) VALUES(?,?)")) {
                        ps.setString(1, pid);
                        ps.setString(2, target);
                        ps.executeUpdate();
                    }
                }
            }
        }
        touchCourse(conn, courseId);
    }

    public void replaceAiPoints(String courseId, List<Map<String, Object>> payload, String model) {
        tx(conn -> {
            Check.check(fetchCourse(conn, courseId) != null, "课程不存在。");
            List<Map<String, Object>> previous = aiPayload(conn, courseId);
            if (!previous.isEmpty()) {
                try (PreparedStatement ps = conn.prepareStatement(
                        "INSERT INTO generation_versions(course_id,model,created,data_json) VALUES(?,?,?,?)")) {
                    ps.setString(1, courseId);
                    ps.setString(2, model);
                    ps.setLong(3, nowMs());
                    ps.setString(4, Json.dumps(previous));
                    ps.executeUpdate();
                }
            }
            deleteAiPoints(conn, courseId);
            writeAiPoints(conn, courseId, payload, model);
        });
    }

    public boolean hasAiVersion(String courseId) {
        return read(conn -> {
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT 1 FROM generation_versions WHERE course_id=? LIMIT 1")) {
                ps.setString(1, courseId);
                try (ResultSet rs = ps.executeQuery()) {
                    return rs.next();
                }
            }
        });
    }

    public Map<String, Object> restoreAiVersion(String courseId) {
        tx(conn -> {
            Check.check(fetchCourse(conn, courseId) != null, "课程不存在。");
            Map<String, Object> row;
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT * FROM generation_versions WHERE course_id=? ORDER BY id DESC LIMIT 1")) {
                ps.setString(1, courseId);
                try (ResultSet rs = ps.executeQuery()) {
                    Check.check(rs.next(), "没有可回退的旧版本。");
                    row = snapshot(rs);
                }
            }
            List<Map<String, Object>> payload = Json.decoded((String) row.get("data_json"),
                    (List<Map<String, Object>>) new ArrayList<Map<String, Object>>());
            deleteAiPoints(conn, courseId);
            writeAiPoints(conn, courseId, payload, (String) row.get("model"));
            try (PreparedStatement ps = conn.prepareStatement("DELETE FROM generation_versions WHERE id=?")) {
                ps.setLong(1, ((Number) row.get("id")).longValue());
                ps.executeUpdate();
            }
        });
        return courseWorkspace(courseId);
    }

    // ------------------------------------------------- milestones（openspec milestone-streak）

    /** 三真值键（跨路契约钉死字面，DB 键与投影键逐字相同）。 */
    static final String MS_THREAD_CLOSE = "first-thread-close";
    static final String MS_COURT_WIN = "first-court-win";
    static final String MS_REVIVAL = "first-revival";

    /** 胜诉枚举：胜与险胜都算把利维坦打空（险胜只是自己也碎过贝）；休庭待考不算。 */
    private static final Set<String> MS_WIN_OUTCOMES = Set.of("胜", "险胜");

    /** 日形判别（复刻 tide.js isDay）：只查 \d{4}-\d{2}-\d{2} 字面，与 JS 正则一致不做历法校验。 */
    private static final Pattern MS_DAY = Pattern.compile("\\d{4}-\\d{2}-\\d{2}");

    /**
     * 复活回填的行预算（design D5 降级兜底）：个人库 attempts 量级小，重放一次的成本可控；
     * 超预算时放弃复活回填（胜诉/闭环照常），后续实时判定从启用日起继续记——回填宁缺毋滥，
     * 宁可不补历史，也不拖慢启动或写入没有把握的日期。
     */
    private static final long MS_REVIVAL_BACKFILL_BUDGET = 20_000;

    /** 写里程碑：INSERT OR IGNORE——重复事件、并发、op_ledger 超期二次执行都永不改写首达时刻。 */
    private static void insertMilestone(Connection conn, String key, String refId, long atMs) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement(
                "INSERT OR IGNORE INTO milestones(key,ref_id,at_ms) VALUES(?,?,?)")) {
            ps.setString(1, key);
            ps.setString(2, refId);
            ps.setLong(3, atMs);
            ps.executeUpdate();
        }
    }

    /**
     * 线程"示例污染"：任一成员碎片出自示例课即整条线程不记里程碑——示例课上的闭环/胜诉不是
     * "你自己的第一次"，宁缺毋滥。无碎片的线程没有课程关联，视为真实。
     *
     * <p>对抗评审 BE-4 采纳的语义（钉死，MilestoneStoreTest 固化）：污染判定按线程【当前挂着的
     * 碎片】动态求值——用户删掉示例碎片/整门示例课后，该线程即视为用户自己的线程，其后的闭环/
     * 胜诉照常落键。这是有意的取舍：threads 表为既有表，加持久污染位要动迁移与备份形状（design
     * Non-Goal"不改既有列语义"）；而"示例旅程"之后仍在原线程上打赢的每一仗本就是用户自己的真
     * 行为，只免疫示例在场期间的事件。方向上仍是宁缺毋滥——示例在场期间绝不记，宁可漏记拆干净
     * 之前的旧事件，也不虚报正在用示例的账户。
     */
    private static boolean threadSampleTainted(Connection conn, String threadId) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement(
                "SELECT 1 FROM thread_fragments tf JOIN fragments f ON f.id=tf.fragment_id "
                        + "JOIN courses c ON c.id=f.course_id "
                        + "WHERE tf.thread_id=? AND c.created_from_sample IS NOT NULL LIMIT 1")) {
            ps.setString(1, threadId);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next();
            }
        }
    }

    /** 闭环谓词（design D2）：主张非空 ∧ 碎片成员≥1 ∧ 判决书留档≥1。 */
    private static boolean threadClosed(Connection conn, String threadId) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement(
                "SELECT (SELECT TRIM(claim) FROM threads WHERE id=?) AS claim,"
                        + "(SELECT COUNT(*) FROM thread_fragments WHERE thread_id=?) AS frags,"
                        + "(SELECT COUNT(*) FROM debates WHERE thread_id=?) AS debates")) {
            ps.setString(1, threadId);
            ps.setString(2, threadId);
            ps.setString(3, threadId);
            try (ResultSet rs = ps.executeQuery()) {
                rs.next();
                String claim = rs.getString("claim");
                return claim != null && !claim.isEmpty()
                        && rs.getLong("frags") >= 1 && rs.getLong("debates") >= 1;
            }
        }
    }

    /** 首次闭环判定（实时事务共用）：谓词成立且线程未被示例污染才落键；INSERT OR IGNORE 幂等。 */
    private static void hookThreadClose(Connection conn, String threadId) throws SQLException {
        if (threadClosed(conn, threadId) && !threadSampleTainted(conn, threadId)) {
            insertMilestone(conn, MS_THREAD_CLOSE, threadId, nowMs());
        }
    }

    /**
     * tide.js dayNum() 的原样复刻。注意这是 m*31+d 的近似口径（月末到月初的月长差会多算空号），
     * 不是真实天数——前端潮汐图就是按它画保持率的，里程碑判定必须与前端逐位一致，
     * 所以此处刻意不用 LocalDate 精确差分（口径一致优先于算术精确）。
     */
    static long msDayNum(String key) {
        return Long.parseLong(key, 0, 4, 10) * 372
                + Long.parseLong(key, 5, 7, 10) * 31
                + Long.parseLong(key, 8, 10, 10);
    }

    /**
     * 复刻 public/tide.js ebb() 的保持率 R（design D2"与 tide.js 同式，Java 侧等价实现并单测对齐"）：
     * last 可能是答错时存下的答案原话而非日期 → isDay 式判别，不是日期就退到 day 字段；
     * S = max(0.5, min(30, 2^min(correct,5)) / 2^min(miss,3))，R = e^(−t/S)（t=dayNum 近似日序差）。
     * 取不到任何可行日时返回 null——与前端 ebb 的 null 分支一致：没有既往练习就没有潮汐，谈不上复活。
     * 注意：本函数保留 last 优先是纯为与 tide.js 逐位对齐（单测夹具直接喂 last）；里程碑真值判定的
     * 两个调用方（hookRevival / backfillMilestones 重放）一律 last 传 null，只认 day 口径——
     * 日期形答案不得翻案（对抗评审 BE-2）。
     */
    static Double msEbbR(String last, String day, long correct, long miss, String today) {
        String lastDay = last != null && MS_DAY.matcher(last).matches() ? last
                : day != null && MS_DAY.matcher(day).matches() ? day : null;
        if (lastDay == null || today == null || !MS_DAY.matcher(today).matches()) {
            return null;
        }
        double t = Math.max(0, msDayNum(today) - msDayNum(lastDay));
        double s = Math.max(0.5, Math.min(30, Math.pow(2, Math.min(correct, 5))) / Math.pow(2, Math.min(miss, 3)));
        return Math.exp(-t / s);
    }

    /**
     * 首次复活判定（design D2/D3）：本次答对、且答对【之前】保持率 R<0.6（真沉没）才记——
     * 仅到期（R≥0.6）的按时复习不算复活，杜绝"点一下捞→答对=复活"的注水自造。
     * trow 必须是未落库的旧进度行（写库后 correct/day 已更新，口径就漂了）；
     * trow=null 表示首答，无前置状态可言；示例课考点不判。
     */
    private static void hookRevival(Connection conn, String courseId, String pointId,
                                    Map<String, Object> trow, String day) throws SQLException {
        if (trow == null) {
            return;
        }
        try (PreparedStatement ps = conn.prepareStatement(
                "SELECT 1 FROM courses WHERE id=? AND created_from_sample IS NOT NULL")) {
            ps.setString(1, courseId);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    return;
                }
            }
        }
        // 对抗评审 BE-2：真值判定只认 day 字段——last 是【答错时存下的答案原话】，法考场景里
        // "填年份/日期"是常态，日期形答案会把按时复习（R≥0.6）误翻成 R≈0 自造复活。recordReview
        // 从不把真日期写进 last，故 day 字段才是"上次练习日"的唯一可信来源。tide.js 展示口径
        // （last 优先的 ebb）不动——那是潮汐图的既有语义，与本真值判定解耦。
        // 对抗评审 BE-3：客户端 day 只过 Check.day（历法合法），不验 ≤ 今天——未来日会虚增 t
        // 制造假沉没。真值判定按"至到今天"钳制到服务端本地日。云端容器 TZ 未钉时该钳制可能把
        // 凌晨事件记为未复活（方向=漏记不虚报，宁缺毋滥；后续真正沉没答对照常补记）。
        String effDay = day;
        String srv = msLocalDay(nowMs());
        if (effDay != null && effDay.compareTo(srv) > 0) {
            effDay = srv;
        }
        Double r = msEbbR(null, (String) trow.get("day"),
                ((Number) trow.get("correct")).longValue(), ((Number) trow.get("miss")).longValue(), effDay);
        if (r != null && r < 0.6) {
            insertMilestone(conn, MS_REVIVAL, pointId, nowMs());
        }
    }

    /** ts → 本地日 YYYY-MM-DD。前端 dateKey() 同为本地日零填充，LocalDate.toString 形状逐字一致。 */
    private static String msLocalDay(long ts) {
        return Instant.ofEpochMilli(ts).atZone(ZoneId.systemDefault()).toLocalDate().toString();
    }

    /** 投影值形状：{day:"YYYY-MM-DD", ts:毫秒long}。 */
    private static Map<String, Object> msDict(long ts) {
        Map<String, Object> value = new LinkedHashMap<>();
        value.put("day", msLocalDay(ts));
        value.put("ts", ts);
        return value;
    }

    /**
     * 里程碑投影（跨路契约）：顶层键 milestones；键与 DB 逐字相同、值 {day,ts}；
     * 未达成的键不出现；全空输出空对象 {}（summary=1 同样携带）。
     * 键序按叙事序 闭环→胜诉→复活 固定，保证同内容重复投影字节稳定（文本路由 ETag 靠这一点）。
     */
    private static Map<String, Object> milestoneProjection(Connection conn) throws SQLException {
        Map<String, Map<String, Object>> rows = new LinkedHashMap<>();
        try (Statement st = conn.createStatement();
             ResultSet rs = st.executeQuery("SELECT key, at_ms FROM milestones")) {
            while (rs.next()) {
                rows.put(rs.getString(1), msDict(rs.getLong(2)));
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        for (String key : List.of(MS_THREAD_CLOSE, MS_COURT_WIN, MS_REVIVAL)) {
            Map<String, Object> value = rows.get(key);
            if (value != null) {
                out.put(key, value);
            }
        }
        return out;
    }

    /**
     * 存量静默回填（design D5）：仅在 milestones 空表时被调用（Store.init 启用时 / 全量置换还原后）。
     * 三键全部 INSERT OR IGNORE——之后实时判定继续挂载，天然不重复、不改写首达时刻；只写表不产事件。
     *
     * <p>首达时刻的取法（注释即决策记录）：
     * <ul>
     * <li>first-court-win——取最早一笔胜/险胜判决的 debates.created（这就是事件真时刻；老导入
     *     带来的 created=0 记录退取该线程 threads.created 兜底，仍不可靠的（≤0）直接不记）。</li>
     * <li>first-thread-close——三条件"首次同时成立"的精确时刻无法还原（主张设立时间、碎片入题
     *     时间都没有留档）。取"最早闭环线程的首份判决时刻"：产品主线里判决是闭环的最后一块拼图，
     *     该值即成立时刻；仅"先判决后补主张"的少数线程会略早于真闭环日。threads.updated 不可靠
     *     （之后任何无关编辑都会推后它，会把日期报晚），故不取。</li>
     * <li>first-revival——逐考点按 day 升序（同日按插入序）重放 attempts，复刻 msEbbR 找首个
     *     "前沉（R<0.6）答对"，跨考点取最早一笔。判定与实时钩子同式：只认 attempt 的 day 字段
     *     （last=答案原话不得参与真值判定，对抗评审 BE-2 同理），未来日同样钳制到服务端今（BE-3）。
     *     首答之前无状态，谈不上复活。
     *     attempts.created 缺时间戳（导入=0）时取该 attempt 的 day 零点本地毫秒；还原带
     *     milestones 的备份时本重放只会补漏（导入原值先落键，BE-1 修复），旧备份无该字段时
     *     复活时刻粒度=日（history 投影不留 created，既有精度取舍，新备份经 BE-1 修复后保毫秒）。</li>
     * </ul>
     */
    private static void backfillMilestones(Connection conn) throws SQLException {
        try (Statement st = conn.createStatement()) {
            // 胜诉：最早一笔真判决（示例污染线程剔除，定义与实时钩子同源）
            try (ResultSet rs = st.executeQuery(
                    "SELECT d.thread_id AS ref, MIN(CASE WHEN d.created>0 THEN d.created ELSE t.created END) AS first_at "
                            + "FROM debates d JOIN threads t ON t.id=d.thread_id "
                            + "WHERE d.outcome IN('胜','险胜') "
                            + "AND NOT EXISTS (SELECT 1 FROM thread_fragments tf "
                            + "JOIN fragments f ON f.id=tf.fragment_id JOIN courses c ON c.id=f.course_id "
                            + "WHERE tf.thread_id=d.thread_id AND c.created_from_sample IS NOT NULL) "
                            + "GROUP BY d.thread_id ORDER BY first_at ASC LIMIT 1")) {
                if (rs.next() && rs.getLong("first_at") > 0) {
                    insertMilestone(conn, MS_COURT_WIN, rs.getString("ref"), rs.getLong("first_at"));
                }
            }
            // 闭环：最早满足谓词线程的首份判决时刻（取舍理由见方法注释）
            try (ResultSet rs = st.executeQuery(
                    "SELECT t.id AS ref, MIN(CASE WHEN d.created>0 THEN d.created ELSE t.created END) AS first_at "
                            + "FROM threads t "
                            + "JOIN thread_fragments tf ON tf.thread_id=t.id "
                            + "JOIN debates d ON d.thread_id=t.id "
                            + "WHERE TRIM(t.claim)<>'' "
                            + "AND NOT EXISTS (SELECT 1 FROM thread_fragments x "
                            + "JOIN fragments f ON f.id=x.fragment_id JOIN courses c ON c.id=f.course_id "
                            + "WHERE x.thread_id=t.id AND c.created_from_sample IS NOT NULL) "
                            + "GROUP BY t.id ORDER BY first_at ASC LIMIT 1")) {
                if (rs.next() && rs.getLong("first_at") > 0) {
                    insertMilestone(conn, MS_THREAD_CLOSE, rs.getString("ref"), rs.getLong("first_at"));
                }
            }
        }
        // 复活：逐考点重放，跨考点取最早一笔；超预算则整体放弃复活回填（见 MS_REVIVAL_BACKFILL_BUDGET 注释）
        // 与 hookRevival 同口径：last 不参与（BE-2）、attempt 日钳制到服务端今（BE-3，导入/旧端
        // 补传可能携带未来日，回填真值同样"至到今天"为止）。
        String bestPid = null;
        long bestTs = 0;
        long budget = MS_REVIVAL_BACKFILL_BUDGET;
        String srvToday = msLocalDay(nowMs());
        List<String> pointIds = new ArrayList<>();
        try (Statement st = conn.createStatement();
             ResultSet rs = st.executeQuery(
                     "SELECT p.id FROM points p JOIN courses c ON c.id=p.course_id "
                             + "WHERE c.created_from_sample IS NULL ORDER BY p.rowid")) {
            while (rs.next()) {
                pointIds.add(rs.getString(1));
            }
        }
        outer:
        for (String pid : pointIds) {
            boolean seen = false;
            long correct = 0;
            long miss = 0;
            String prevDay = null;
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT ok, day, created FROM attempts WHERE point_id=? ORDER BY day, id")) {
                ps.setString(1, pid);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        if (budget-- < 0) {
                            bestPid = null;
                            break outer;
                        }
                        boolean ok = rs.getLong("ok") != 0;
                        String day = rs.getString("day");
                        if (day != null && day.compareTo(srvToday) > 0) {
                            day = srvToday; // BE-3：未来日（错乱时钟/篡改载荷）钳制到服务端今
                        }
                        if (seen && ok) {
                            Double r = msEbbR(null, prevDay, correct, miss, day); // BE-2：只认 day 口径
                            if (r != null && r < 0.6) {
                                long ts = rs.getLong("created") > 0 ? rs.getLong("created") : msDayToTs(day);
                                if (ts > 0 && ts <= nowMs() && (bestPid == null || ts < bestTs)) {
                                    bestPid = pid;
                                    bestTs = ts;
                                }
                                break; // 该考点的首个复活已找到，换下一个考点
                            }
                        }
                        correct += ok ? 1 : 0;
                        miss += ok ? 0 : 1;
                        prevDay = day;
                        seen = true;
                    }
                }
            }
        }
        if (bestPid != null) {
            insertMilestone(conn, MS_REVIVAL, bestPid, bestTs);
        }
        // 哨兵（对抗评审 BE-7）：本库"启用重放"已完整跑过（无论是否命中键），后续启动不再全量扫。
        // 中途异常走不到这里 → 下次启动自然重试；replaceWithV1/V2 的显式重放同样落哨兵，语义一致。
        try (PreparedStatement ps = conn.prepareStatement(
                "INSERT OR REPLACE INTO meta(key,value) VALUES('milestones_backfill_done',?)")) {
            ps.setString(1, String.valueOf(nowMs()));
            ps.executeUpdate();
        }
    }

    /** day 字符串 → 本地零点毫秒（导入的 attempts 缺 created 时兜底取时刻）；无效日返回 0 不记。 */
    private static long msDayToTs(String day) {
        try {
            return LocalDate.parse(day).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli();
        } catch (RuntimeException e) {
            return 0;
        }
    }

}
