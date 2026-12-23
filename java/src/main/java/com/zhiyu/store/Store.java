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
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.locks.ReentrantLock;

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

    static String newId(String prefix) {
        return prefix + UUID.randomUUID().toString().replace("-", "");
    }

    static long nowMs() {
        return System.currentTimeMillis();
    }

    private static String addDays(String day, long days) {
        return LocalDate.parse(day).plusDays(days).toString();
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
        return read(conn -> {
            List<Map<String, Object>> courses = new ArrayList<>();
            try (Statement st = conn.createStatement();
                 ResultSet rs = st.executeQuery("SELECT * FROM courses ORDER BY position, rowid")) {
                while (rs.next()) {
                    courses.add(courseDict(conn, snapshot(rs)));
                }
            }
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("version", 2);
            out.put("name", getName());
            out.put("initialized", isInitialized());
            out.put("courses", courses);
            return out;
        });
    }

    public Map<String, Object> courseWorkspace(String id) {
        return read(conn -> {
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
                    source.put("pages", Json.decoded(rs.getString("pages_json"), new ArrayList<>()));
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
                    questionsByPoint.computeIfAbsent(rs.getString("point_id"), k -> new ArrayList<>()).add(q);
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
                    Map<String, Object> f = new LinkedHashMap<>();
                    f.put("id", rs.getString("id"));
                    f.put("front", rs.getString("front"));
                    f.put("back", rs.getString("back"));
                    f.put("origin", rs.getString("origin"));
                    f.put("sourceId", rs.getString("source_id"));
                    f.put("page", Math.toIntExact(rs.getLong("page")));
                    f.put("quote", rs.getString("quote"));
                    cardsByPoint.computeIfAbsent(rs.getString("point_id"), k -> new ArrayList<>()).add(f);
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
                            progress.get(rs.getString("id"))));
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

    @SuppressWarnings("unchecked")
    private static Map<String, Object> pointDict(Map<String, Object> row, List<Map<String, Object>> questions,
                                                 List<Map<String, Object>> flashcards, List<Object> prerequisites,
                                                 Map<String, Object> progress) {
        Map<String, Object> point = new LinkedHashMap<>();
        point.put("id", row.get("id"));
        point.put("section", row.get("section"));
        point.put("title", row.get("title"));
        point.put("body", row.get("body"));
        point.put("explanation", row.get("explanation"));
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
        point.put("questions", new ArrayList<>(questions));
        point.put("flashcards", new ArrayList<>(flashcards));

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

        List<Map<String, Object>> cards = studyContentFromCards(payload.get("cards"), sid, pages.size());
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
            try (PreparedStatement ps = conn.prepareStatement("SELECT body FROM points WHERE course_id=?")) {
                ps.setString(1, courseId);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        existingBodies.add(rs.getString(1));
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
        return order("version", 2, "name", name, "courses", courses);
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
            st.execute("DELETE FROM citations");
            st.execute("DELETE FROM courses");
            st.execute("DELETE FROM meta");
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
        Map<String, Object> data = order("version", 2, "name", ws.get("name"), "courses", ws.get("courses"));
        return order("kind", "zhiyu-backup", "version", 2, "data", data);
    }

    public Map<String, Object> importBackup(Map<String, Object> payload) {
        Map<String, Object> data = Check.record(payload);
        Object kind = data.get("kind");
        Object version = data.get("version");
        Check.check(("zhiyu-backup".equals(kind) || "zhiyu-course".equals(kind))
                        && version instanceof Number v && (v.intValue() == 1 || v.intValue() == 2),
                "请使用知屿导出的个人备份或课程包。");
        Object inner = data.get("data");
        if ("zhiyu-course".equals(kind)) {
            Check.check(((Number) version).intValue() == 1, "请使用知屿导出的个人备份或课程包。");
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

}
