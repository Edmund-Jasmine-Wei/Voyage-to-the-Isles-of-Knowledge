package com.zhiyu.accounts;

import com.zhiyu.Problem;
import com.zhiyu.store.Store;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.security.spec.InvalidKeySpecException;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.locks.ReentrantLock;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

/**
 * 账户内核：accounts.db3（users + sessions 两表，独立于任何用户数据）。
 *
 * <p>口令走 PBKDF2WithHmacSHA256（120000 轮 / 16 字节随机盐 / 32 字节输出），
 * 校验用 {@link MessageDigest#isEqual} 恒时比较。会话令牌是 32 字节随机数的
 * base64url（无填充），服务端只存它的 SHA-256，因此库文件被拷走也换不回登录态。
 *
 * <p>铁律：任何方法都不得把口令明文、盐或哈希写进异常文案（异常会被
 * {@code ApiErrorAdvice} 原样回给浏览器）。
 */
public class Accounts {

    /** PBKDF2 参数（design.md 决策 4）。 */
    public static final int ITERATIONS = 120000;
    public static final int SALT_BYTES = 16;
    public static final int HASH_BYTES = 32;
    /** 会话令牌字节数与有效期（与 Cookie 的 Max-Age=2592000 对齐）。 */
    public static final int TOKEN_BYTES = 32;
    public static final long SESSION_SECONDS = 30L * 24 * 60 * 60;
    /** 邮件重置令牌：32 字节随机数，30 分钟有效、单次使用（password-recovery 组 2）。 */
    public static final long RESET_TOKEN_SECONDS = 30L * 60;
    /** 用户名 2–24 字符（不区分大小写唯一），密码至少 8 字符。 */
    public static final int MIN_NAME = 2;
    public static final int MAX_NAME = 24;
    public static final int MIN_PASSWORD = 8;
    public static final int MAX_PASSWORD = 256;
    /** 备用码：一套 5 个、每个 8 字符（design.md 决策 1）。 */
    public static final int RECOVERY_CODE_COUNT = 5;
    public static final int RECOVERY_CODE_CHARS = 8;

    /**
     * 备用码字符集：数字去掉 0/1，字母去掉 I/L/O（手抄与电话念读最容易混的六个），
     * 共 31 枚。用 SecureRandom.nextInt(bound) 取值——它自带拒绝采样，
     * 取模偏差不存在，长度 8 的随机码空间约 8.5e11，够暴力尝试喝一壶。
     */
    private static final String CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

    private static final String LOGIN_FAILED = "用户名或密码不正确。";
    /** 用户名不存在与备用码错必须同状态同文案（不泄露账号存在性）。 */
    private static final String RECOVER_FAILED = "用户名或备用码不正确。";

    private final Path path;
    private final ReentrantLock lock = new ReentrantLock();
    private final SecureRandom random = new SecureRandom();
    private volatile boolean ready;

    /**
     * 只记路径、不碰磁盘：默认模式（本机双击）下没人调用账户接口，
     * 数据目录里就不会多出 accounts.db3 这个新文件——“行为逐字节不变”也包括这一点。
     */
    public Accounts(Path dbFile) {
        this.path = dbFile;
    }

    private synchronized void ensure() {
        if (ready) {
            return;
        }
        try {
            if (path.getParent() != null) {
                Files.createDirectories(path.getParent());
            }
        } catch (IOException e) {
            throw new Problem("无法创建数据目录。", 500);
        }
        init();
        ready = true;
    }

    public Path getPath() {
        return path;
    }

    /** 与 Beans.store 同一套数据目录算法：显式配置优先，否则 Store 默认库的父目录。 */
    public static Path dataDir(String configured) {
        if (configured != null && !configured.isBlank()) {
            return Paths.get(configured.trim());
        }
        return Store.defaultDbPath().getParent();
    }

    /** 账户库路径（与用户数据物理分离，备份/删除互不影响）。 */
    public static Path dbIn(Path dataDir) {
        return dataDir.resolve("accounts.db3");
    }

    /** 模式开关的唯一判据：只有显式 "1" 才启用账户体系，其余（空/0/未设）一律本机单用户。 */
    public static boolean openRegistration(String value) {
        return "1".equals(value == null ? "" : value.trim());
    }

    private Connection connect() throws SQLException {
        Connection conn = DriverManager.getConnection("jdbc:sqlite:" + path);
        try (Statement st = conn.createStatement()) {
            st.execute("PRAGMA busy_timeout = 15000");
        }
        return conn;
    }

    private void init() {
        lock.lock();
        try (Connection conn = connect(); Statement st = conn.createStatement()) {
            st.execute("CREATE TABLE IF NOT EXISTS users("
                    + "id TEXT PRIMARY KEY,"
                    + "name TEXT NOT NULL,"
                    + "pw_salt BLOB NOT NULL,"
                    + "pw_hash BLOB NOT NULL,"
                    + "created TEXT NOT NULL)");
            // SQLite 的 NOCASE 只折叠 ASCII，正好满足“不区分大小写唯一”且不干扰中文名。
            st.execute("CREATE UNIQUE INDEX IF NOT EXISTS users_name_lc ON users(lower(name))");
            // 找回邮箱（可空）：老库幂等补列；已存在的列 SQLite 会报错，忽略即可。
            try (Statement col = conn.createStatement()) {
                col.execute("ALTER TABLE users ADD COLUMN email TEXT");
            } catch (SQLException exists) {
                // 列已存在
            }
            // 管理后台：首个账户自动成为管理员；停用账户立即失去登录与已有会话。
            try (Statement col = conn.createStatement()) {
                col.execute("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'");
            } catch (SQLException exists) {
                // 列已存在
            }
            try (Statement col = conn.createStatement()) {
                col.execute("ALTER TABLE users ADD COLUMN disabled INTEGER NOT NULL DEFAULT 0");
            } catch (SQLException exists) {
                // 列已存在
            }
            // 老库升级时也要有一个管理员，否则后台永远进不去。
            st.execute("UPDATE users SET role='admin' "
                    + "WHERE id=(SELECT id FROM users ORDER BY created, rowid LIMIT 1) "
                    + "AND NOT EXISTS (SELECT 1 FROM users WHERE role='admin')");
            st.execute("CREATE TABLE IF NOT EXISTS sessions("
                    + "token_hash TEXT PRIMARY KEY,"
                    + "uid TEXT NOT NULL,"
                    + "created TEXT NOT NULL,"
                    + "expires INTEGER NOT NULL)");
            st.execute("CREATE INDEX IF NOT EXISTS sessions_uid ON sessions(uid)");
            // 备用码（password-recovery 决策 1）：只存 SHA-256，used=1 即作废。
            // 老库没有这张表时这里自动补上——ensure() 每次进程首次使用都会跑一遍。
            st.execute("CREATE TABLE IF NOT EXISTS recovery_codes("
                    + "code_hash TEXT PRIMARY KEY,"
                    + "uid TEXT NOT NULL,"
                    + "used INTEGER NOT NULL,"
                    + "created TEXT NOT NULL)");
            st.execute("CREATE INDEX IF NOT EXISTS recovery_codes_uid ON recovery_codes(uid)");
            // 邮件重置令牌（password-recovery 决策 3）：同样只存 SHA-256，30 分钟 + 单次使用。
            st.execute("CREATE TABLE IF NOT EXISTS reset_tokens("
                    + "token_hash TEXT PRIMARY KEY,"
                    + "uid TEXT NOT NULL,"
                    + "expires INTEGER NOT NULL,"
                    + "mail TEXT)");
            st.execute("CREATE INDEX IF NOT EXISTS reset_tokens_uid ON reset_tokens(uid)");
        } catch (SQLException e) {
            throw new Problem("账户库不可用。", 500);
        } finally {
            lock.unlock();
        }
    }

    // ---------------------------------------------------------------- 口令

    /**
     * PBKDF2WithHmacSHA256 → 32 字节。JDK 的三种受检异常一律折成固定中文文案：
     * 异常链不带口令与盐，日志里也就永远不会出现凭据。
     */
    public static byte[] pbkdf2(String password, byte[] salt) {
        try {
            PBEKeySpec spec = new PBEKeySpec(password.toCharArray(), salt, ITERATIONS, HASH_BYTES * 8);
            byte[] out = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
            spec.clearPassword();
            return out;
        } catch (NoSuchAlgorithmException | InvalidKeySpecException failure) {
            throw new Problem("无法校验口令。", 500);
        }
    }

    /** 恒时比较：长度不同也要走完整个循环（isEqual 自身即恒时实现）。 */
    public static boolean matches(byte[] expected, byte[] actual) {
        return MessageDigest.isEqual(expected, actual);
    }

    // ---------------------------------------------------------------- 账户

    /**
     * 注册：校验通过返回新账户 uid；重名/弱口令抛 400 中文 Problem。
     * 用户名先 trim 再判长，落库存原样（比对靠 lower(name) 索引）。
     */
    public String register(String rawName, String password) {
        return register(rawName, password, null);
    }

    /** 注册可留一个找回邮箱（可空）；邮箱只用于向该账户发重置链接，绝不回显给未登录方。 */
    public String register(String rawName, String password, String email) {
        ensure();
        String name = rawName == null ? "" : rawName.trim();
        if (name.codePoints().count() < MIN_NAME || name.codePoints().count() > MAX_NAME) {
            throw new Problem("用户名需为 " + MIN_NAME + "–" + MAX_NAME + " 个字符。", 400);
        }
        for (int i = 0; i < name.length(); i++) {
            if (Character.isISOControl(name.charAt(i))) {
                throw new Problem("用户名不能包含控制字符。", 400);
            }
        }
        checkPasswordShape(password);
        byte[] salt = new byte[SALT_BYTES];
        random.nextBytes(salt);
        byte[] hash = pbkdf2(password, salt);
        String uid = randomToken(16);
        lock.lock();
        try (Connection conn = connect()) {
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT 1 FROM users WHERE lower(name)=lower(?) LIMIT 1")) {
                ps.setString(1, name);
                try (ResultSet rs = ps.executeQuery()) {
                    if (rs.next()) {
                        throw new Problem("该用户名已被占用。", 400);
                    }
                }
            }
            boolean first = false;
            try (PreparedStatement count = conn.prepareStatement("SELECT COUNT(*) FROM users");
                 ResultSet rs = count.executeQuery()) {
                rs.next();
                first = rs.getInt(1) == 0;
            }
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT INTO users(id, name, pw_salt, pw_hash, created, email, role) VALUES (?,?,?,?,?,?,?)")) {
                ps.setString(1, uid);
                ps.setString(2, name);
                ps.setBytes(3, salt);
                ps.setBytes(4, hash);
                ps.setString(5, now());
                ps.setString(6, email == null || email.isBlank() ? null : email.trim());
                ps.setString(7, first ? "admin" : "user");
                ps.executeUpdate();
            }
            return uid;
        } catch (SQLException e) {
            // 并发同名撞唯一索引：与预检同一文案，不暴露内部错误
            throw new Problem(isConstraint(e) ? "该用户名已被占用。" : "无法创建账户。",
                    isConstraint(e) ? 400 : 500);
        } finally {
            lock.unlock();
        }
    }

    /** 只按异常文案判断约束冲突，不把 SQL 细节带进响应。 */
    private static boolean isConstraint(SQLException e) {
        String message = String.valueOf(e.getMessage()).toLowerCase();
        return message.contains("unique") || message.contains("constraint");
    }

    /**
     * 登录：成功返回 uid。“用户不存在”与“口令错”必须同状态同文案（防枚举），
     * 且口令错时也做一次等价的 PBKDF2 计算，避免用时序区分两者。
     */
    public String login(String rawName, String password) {
        ensure();
        String name = rawName == null ? "" : rawName.trim();
        checkPasswordShape(password);
        byte[] salt = null;
        byte[] hash = null;
        String uid = null;
        boolean disabled = false;
        lock.lock();
        try (Connection conn = connect(); PreparedStatement ps = conn.prepareStatement(
                "SELECT id, pw_salt, pw_hash, disabled FROM users WHERE lower(name)=lower(?)")) {
            ps.setString(1, name);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    uid = rs.getString("id");
                    salt = rs.getBytes("pw_salt");
                    hash = rs.getBytes("pw_hash");
                    disabled = rs.getInt("disabled") != 0;
                }
            }
        } catch (SQLException e) {
            throw new Problem("账户库不可用。", 500);
        } finally {
            lock.unlock();
        }
        if (uid == null) {
            // 假盐假哈希，工时与真实校验同阶；文案与真失败完全一致
            pbkdf2(password, new byte[SALT_BYTES]);
            throw new Problem(LOGIN_FAILED, 401);
        }
        if (!matches(hash, pbkdf2(password, salt))) {
            throw new Problem(LOGIN_FAILED, 401);
        }
        if (disabled) {
            throw new Problem("该账号已被停用，请联系站点管理员。", 403);
        }
        return uid;
    }

    /** 密码强度只设下限（本地软件无找回渠道，但仍挡住明显弱口令）；不评价“够不够强”。 */
    private static void checkPasswordShape(String password) {
        if (password == null || password.codePoints().count() < MIN_PASSWORD) {
            throw new Problem("密码至少 " + MIN_PASSWORD + " 个字符。", 400);
        }
        if (password.codePoints().count() > MAX_PASSWORD) {
            throw new Problem("密码过长（最多 " + MAX_PASSWORD + " 个字符）。", 400);
        }
        for (int i = 0; i < password.length(); i++) {
            if (Character.isISOControl(password.charAt(i))) {
                throw new Problem("密码不能包含控制字符。", 400);
            }
        }
    }

    public String nameOf(String uid) {
        ensure();
        lock.lock();
        try (Connection conn = connect(); PreparedStatement ps = conn.prepareStatement(
                "SELECT name FROM users WHERE id=?")) {
            ps.setString(1, uid);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? rs.getString("name") : null;
            }
        } catch (SQLException e) {
            throw new Problem("账户库不可用。", 500);
        } finally {
            lock.unlock();
        }
    }

    // ---------------------------------------------------------------- 管理后台

    /** 后台列表只暴露必要的账户字段，绝不包含盐、口令哈希或令牌。 */
    public record AccountInfo(String id, String name, String email, String created,
                              String role, boolean disabled, int sessions) {
    }

    private record AccountState(String role, boolean disabled) {
    }

    /** 当前会话账户是否是可用的管理员。 */
    public boolean isAdmin(String uid) {
        if (uid == null || uid.isEmpty()) {
            return false;
        }
        ensure();
        lock.lock();
        try (Connection conn = connect(); PreparedStatement ps = conn.prepareStatement(
                "SELECT 1 FROM users WHERE id=? AND role='admin' AND disabled=0")) {
            ps.setString(1, uid);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next();
            }
        } catch (SQLException e) {
            throw new Problem("账户库不可用。", 500);
        } finally {
            lock.unlock();
        }
    }

    /** 后台账户列表：按注册时间排序，附当前有效会话数。 */
    public List<AccountInfo> listUsers() {
        ensure();
        lock.lock();
        try (Connection conn = connect(); PreparedStatement ps = conn.prepareStatement(
                "SELECT u.id, u.name, u.email, u.created, COALESCE(u.role,'user') AS role, "
                        + "COALESCE(u.disabled,0) AS disabled, "
                        + "(SELECT COUNT(*) FROM sessions s WHERE s.uid=u.id AND s.expires>=?) AS sessions "
                        + "FROM users u ORDER BY u.created, u.rowid")) {
            ps.setLong(1, System.currentTimeMillis());
            List<AccountInfo> out = new ArrayList<>();
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    out.add(new AccountInfo(rs.getString("id"), rs.getString("name"), rs.getString("email"),
                            rs.getString("created"), rs.getString("role"), rs.getInt("disabled") != 0,
                            rs.getInt("sessions")));
                }
            }
            return out;
        } catch (SQLException e) {
            throw new Problem("账户库不可用。", 500);
        } finally {
            lock.unlock();
        }
    }

    /** 停用/恢复账户；停用立即吊销其全部会话，且不允许停用最后一个可用管理员。 */
    public void setDisabled(String uid, boolean disabled) {
        ensure();
        lock.lock();
        try (Connection conn = connect()) {
            conn.setAutoCommit(false);
            try {
                AccountState state = accountState(conn, uid);
                if (state == null) {
                    throw new Problem("账户不存在。", 404);
                }
                if (disabled && !state.disabled && "admin".equals(state.role) && enabledAdmins(conn) <= 1) {
                    throw new Problem("至少保留一个可用的管理员账号。", 400);
                }
                try (PreparedStatement ps = conn.prepareStatement("UPDATE users SET disabled=? WHERE id=?")) {
                    ps.setInt(1, disabled ? 1 : 0);
                    ps.setString(2, uid);
                    ps.executeUpdate();
                }
                if (disabled) {
                    deleteSessions(conn, uid);
                }
                conn.commit();
            } catch (SQLException | RuntimeException failure) {
                rollback(conn);
                throw failure;
            }
        } catch (SQLException e) {
            throw new Problem("账户库不可用。", 500);
        } finally {
            lock.unlock();
        }
    }

    /** 设置/取消管理员；不允许取消最后一个可用管理员。 */
    public void setRole(String uid, boolean admin) {
        ensure();
        lock.lock();
        try (Connection conn = connect()) {
            conn.setAutoCommit(false);
            try {
                AccountState state = accountState(conn, uid);
                if (state == null) {
                    throw new Problem("账户不存在。", 404);
                }
                boolean currentlyAdmin = "admin".equals(state.role);
                if (!admin && currentlyAdmin && !state.disabled && enabledAdmins(conn) <= 1) {
                    throw new Problem("至少保留一个可用的管理员账号。", 400);
                }
                try (PreparedStatement ps = conn.prepareStatement("UPDATE users SET role=? WHERE id=?")) {
                    ps.setString(1, admin ? "admin" : "user");
                    ps.setString(2, uid);
                    ps.executeUpdate();
                }
                conn.commit();
            } catch (SQLException | RuntimeException failure) {
                rollback(conn);
                throw failure;
            }
        } catch (SQLException e) {
            throw new Problem("账户库不可用。", 500);
        } finally {
            lock.unlock();
        }
    }

    /** 强制某账户下线：删除其全部会话，已打开的页面下一次请求即失去身份。 */
    public void revokeAllSessions(String uid) {
        ensure();
        lock.lock();
        try (Connection conn = connect()) {
            if (accountState(conn, uid) == null) {
                throw new Problem("账户不存在。", 404);
            }
            deleteSessions(conn, uid);
        } catch (SQLException e) {
            throw new Problem("账户库不可用。", 500);
        } finally {
            lock.unlock();
        }
    }

    private static AccountState accountState(Connection conn, String uid) throws SQLException {
        if (uid == null || uid.isEmpty()) {
            return null;
        }
        try (PreparedStatement ps = conn.prepareStatement("SELECT role, disabled FROM users WHERE id=?")) {
            ps.setString(1, uid);
            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) {
                    return null;
                }
                return new AccountState(rs.getString("role"), rs.getInt("disabled") != 0);
            }
        }
    }

    private static int enabledAdmins(Connection conn) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement(
                "SELECT COUNT(*) FROM users WHERE role='admin' AND disabled=0");
             ResultSet rs = ps.executeQuery()) {
            rs.next();
            return rs.getInt(1);
        }
    }

    private static void deleteSessions(Connection conn, String uid) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement("DELETE FROM sessions WHERE uid=?")) {
            ps.setString(1, uid);
            ps.executeUpdate();
        }
    }

    // ---------------------------------------------------------------- 会话

    /** 签发会话：返回给浏览器的明文令牌，库中只落 SHA-256。 */
    public String issueSession(String uid) {
        ensure();
        String token = randomToken(TOKEN_BYTES);
        lock.lock();
        try (Connection conn = connect()) {
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT INTO sessions(token_hash, uid, created, expires) VALUES (?,?,?,?)")) {
                ps.setString(1, sha256Hex(token));
                ps.setString(2, uid);
                ps.setString(3, now());
                ps.setLong(4, System.currentTimeMillis() + SESSION_SECONDS * 1000L);
                ps.executeUpdate();
            }
            // 过期后再也不会被带上的令牌在这里顺手清掉，会话表不会只增不减
            try (PreparedStatement ps = conn.prepareStatement("DELETE FROM sessions WHERE expires < ?")) {
                ps.setLong(1, System.currentTimeMillis());
                ps.executeUpdate();
            }
        } catch (SQLException e) {
            throw new Problem("无法建立会话。", 500);
        } finally {
            lock.unlock();
        }
        return token;
    }

    /** 令牌 → uid；未登记或已过期返回 null（过期行顺手清掉）。 */
    public String uidForToken(String token) {
        if (token == null || token.isEmpty()) {
            return null;
        }
        ensure();
        String hash = sha256Hex(token);
        long now = System.currentTimeMillis();
        lock.lock();
        try (Connection conn = connect()) {
            String uid = null;
            boolean expired = false;
            boolean disabled = false;
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT s.uid, s.expires, u.disabled FROM sessions s "
                            + "JOIN users u ON u.id=s.uid WHERE s.token_hash=?")) {
                ps.setString(1, hash);
                try (ResultSet rs = ps.executeQuery()) {
                    if (rs.next()) {
                        uid = rs.getString("uid");
                        expired = rs.getLong("expires") < now;
                        disabled = rs.getInt("disabled") != 0;
                    }
                }
            }
            if (expired || disabled) {
                // 过期或被停用的会话立即清掉，会话表不会只增不减
                drop(conn, hash);
                return null;
            }
            return uid;
        } catch (SQLException e) {
            throw new Problem("账户库不可用。", 500);
        } finally {
            lock.unlock();
        }
    }

    /** 登出：当前会话立即失效；未知令牌静默成功（不泄露他人令牌是否存在）。 */
    public void revokeSession(String token) {
        if (token == null || token.isEmpty()) {
            return;
        }
        ensure();
        lock.lock();
        try (Connection conn = connect()) {
            drop(conn, sha256Hex(token));
        } catch (SQLException e) {
            throw new Problem("账户库不可用。", 500);
        } finally {
            lock.unlock();
        }
    }

    private static void drop(Connection conn, String hash) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement("DELETE FROM sessions WHERE token_hash=?")) {
            ps.setString(1, hash);
            ps.executeUpdate();
        }
    }

    // ---------------------------------------------------------------- 备用码

    /** 匹配不上时也要走满次数的假哈希（与真实行同长度，比较工时一致）。 */
    private static final byte[] DUMMY_CODE_HASH =
            sha256Hex("zhiyu-placeholder-recovery-code").getBytes(StandardCharsets.UTF_8);

    /**
     * 签发一套 {@link #RECOVERY_CODE_COUNT} 个备用码：先删掉该账户名下所有旧行
     * （无论用过没有），再登记新这套的 SHA-256。注册时首次签发与设置页
     * “重新生成”走的是同一条路——两种语义都是“旧码全废”（design.md 决策 1）。
     *
     * @return 明文码，显示格式 {@code XXXX-XXXX}。这是它们唯一一次以明文离开服务端
     */
    public List<String> issueRecoveryCodes(String uid) {
        ensure();
        if (uid == null) {
            throw new Problem("账户不存在。", 401);
        }
        List<String> plain = new ArrayList<>(RECOVERY_CODE_COUNT);
        for (int i = 0; i < RECOVERY_CODE_COUNT; i++) {
            plain.add(randomCode());
        }
        lock.lock();
        try (Connection conn = connect()) {
            clearCodes(conn, uid);
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT INTO recovery_codes(code_hash, uid, used, created) VALUES (?,?,?,?)")) {
                for (String code : plain) {
                    ps.setString(1, sha256Hex(code));
                    ps.setString(2, uid);
                    ps.setInt(3, 0);
                    ps.setString(4, now());
                    ps.addBatch();
                }
                ps.executeBatch();
            }
        } catch (SQLException e) {
            throw new Problem("无法生成备用码。", 500);
        } finally {
            lock.unlock();
        }
        List<String> out = new ArrayList<>(plain.size());
        for (String code : plain) {
            out.add(displayCode(code));
        }
        return out;
    }

    /**
     * 备用码找回：用户名 + 任一备用码 + 新密码 → 改密 → 吊销该用户全部会话与剩余备用码。
     *
     * <p>“用户不存在”与“码错”同状态同文案，且两条路都做同样一次 PBKDF2、同样
     * {@link #RECOVERY_CODE_COUNT} 次恒时哈希比较——响应差异与时序都拿不到账号存在性。
     * 限流计数由调用方在进这个方法之前完成。
     *
     * @return 新签发的一套备用码明文（旧的一套此刻已全部作废）
     */
    public List<String> recover(String rawName, String rawCode, String newPassword) {
        ensure();
        String name = rawName == null ? "" : rawName.trim();
        checkPasswordShape(newPassword);
        String uid = resetPasswordByCode(name, normalizeCode(rawCode), newPassword);
        // 作废与改密已在同一事务里落盘；新码换一条连接重新排队签发，事务里不套事务
        return issueRecoveryCodes(uid);
    }

    /** 校验备用码并落地下游动作；失败一律抛 {@link #RECOVER_FAILED}（401 同文案）。 */
    private String resetPasswordByCode(String name, String normalizedCode, String newPassword) {
        byte[] candidate = sha256Hex(normalizedCode).getBytes(StandardCharsets.UTF_8);
        lock.lock();
        try (Connection conn = connect()) {
            String uid = null;
            List<byte[]> live = new ArrayList<>(RECOVERY_CODE_COUNT);
            try (PreparedStatement find = conn.prepareStatement("SELECT id FROM users WHERE lower(name)=lower(?)")) {
                find.setString(1, name);
                try (ResultSet rs = find.executeQuery()) {
                    if (rs.next()) {
                        uid = rs.getString("id");
                    }
                }
            }
            if (uid == null) {
                // 没有真行就拿假行凑满一整套，比较次数与正常账户完全一致
                for (int i = 0; i < RECOVERY_CODE_COUNT; i++) {
                    live.add(DUMMY_CODE_HASH);
                }
            } else {
                try (PreparedStatement list = conn.prepareStatement(
                        "SELECT code_hash FROM recovery_codes WHERE uid=? AND used=0")) {
                    list.setString(1, uid);
                    try (ResultSet rs = list.executeQuery()) {
                        while (rs.next()) {
                            live.add(rs.getString("code_hash").getBytes(StandardCharsets.UTF_8));
                        }
                    }
                }
            }
            boolean accepted = firstMatch(live, candidate) >= 0;
            if (!accepted) {
                // 失败也算一次 PBKDF2：改密成功时正好算一次，两边工时同阶
                pbkdf2(newPassword, new byte[SALT_BYTES]);
                throw new Problem(RECOVER_FAILED, 401);
            }
            conn.setAutoCommit(false);
            try {
                try (PreparedStatement ps = conn.prepareStatement(
                        "UPDATE recovery_codes SET used=1 WHERE uid=?")) {
                    ps.setString(1, uid);
                    ps.executeUpdate();
                }
                // 拿到备用码不等于沿用旧登录态：所有会话先吊销
                try (PreparedStatement ps = conn.prepareStatement("DELETE FROM sessions WHERE uid=?")) {
                    ps.setString(1, uid);
                    ps.executeUpdate();
                }
                byte[] salt = new byte[SALT_BYTES];
                random.nextBytes(salt);
                try (PreparedStatement ps = conn.prepareStatement(
                        "UPDATE users SET pw_salt=?, pw_hash=? WHERE id=?")) {
                    ps.setBytes(1, salt);
                    ps.setBytes(2, pbkdf2(newPassword, salt));
                    ps.setString(3, uid);
                    ps.executeUpdate();
                }
                conn.commit();
            } catch (SQLException | RuntimeException failure) {
                rollback(conn);
                throw failure;
            }
            return uid;
        } catch (SQLException e) {
            throw new Problem("账户库不可用。", 500);
        } finally {
            lock.unlock();
        }
    }

    /**
     * 恒时比较：走完整个列表，命中与否都不提前退出（列表长度对不存在账户也补齐），
     * 因此既不泄露“第几个码对”，也不泄露“有几个码”。
     */
    private static int firstMatch(List<byte[]> candidates, byte[] expected) {
        int found = -1;
        for (int i = 0; i < candidates.size(); i++) {
            boolean hit = matches(candidates.get(i), expected);
            if (hit && found < 0) {
                found = i;
            }
        }
        return found;
    }

    private static void clearCodes(Connection conn, String uid) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement("DELETE FROM recovery_codes WHERE uid=?")) {
            ps.setString(1, uid);
            ps.executeUpdate();
        }
    }

    private static void rollback(Connection conn) {
        try {
            conn.rollback();
        } catch (SQLException ignored) {
            // 回滚失败不再追加错误码：外层无论如何都会回一个固定的 500 文案
        }
    }

    private String randomCode() {
        StringBuilder out = new StringBuilder(RECOVERY_CODE_CHARS);
        for (int i = 0; i < RECOVERY_CODE_CHARS; i++) {
            out.append(CODE_ALPHABET.charAt(random.nextInt(CODE_ALPHABET.length())));
        }
        return out.toString();
    }

    /** 显示格式 {@code XXXX-XXXX}（design.md 决策 1）；库里与比对都用去连字符的 8 字符。 */
    public static String displayCode(String plain) {
        if (plain == null || plain.length() != RECOVERY_CODE_CHARS) {
            return plain;
        }
        return plain.substring(0, 4) + "-" + plain.substring(4);
    }

    /**
     * 规范化用户输入的备用码：去掉空白与连字符、字母转大写。带不带连字符、
     * 大小写混抄都认；其余字符原样留着（必然配不上哈希，但不给出额外反馈）。
     */
    public static String normalizeCode(String raw) {
        if (raw == null) {
            return "";
        }
        StringBuilder out = new StringBuilder(raw.length());
        for (int i = 0; i < raw.length(); i++) {
            char c = raw.charAt(i);
            if (c == '-' || Character.isWhitespace(c)) {
                continue;
            }
            out.append(Character.toUpperCase(c));
        }
        return out.toString();
    }

    // ------------------------------------------------- 邮件重置令牌（可选通道）

    /** 一次重置令牌的落库内容：归属账户 + 申请时填的收件地址（可空）。不含令牌本身。 */
    public record ResetGrant(String uid, String mail) {
    }

    /** 取账户绑定的找回邮箱；未绑定返回 null。仅限服务端内部使用，绝不经接口回显给他人。 */
    public String emailOf(String uid) {
        ensure();
        lock.lock();
        try (Connection conn = connect(); PreparedStatement ps = conn.prepareStatement(
                "SELECT email FROM users WHERE id=?")) {
            ps.setString(1, uid);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? rs.getString("email") : null;
            }
        } catch (SQLException e) {
            throw new Problem("账户库不可用。", 500);
        } finally {
            lock.unlock();
        }
    }

    /** 绑定/更换找回邮箱（需已登录，uid 来自会话）；空串视为解绑。 */
    public void bindEmail(String uid, String email) {
        ensure();
        String value = email == null ? "" : email.trim();
        if (!value.isEmpty() && (value.length() > 254 || !value.matches("[^@\\s]+@[^@\\s.]+\\.[^@\\s]+")
                || value.codePoints().anyMatch(Character::isISOControl))) {
            throw new Problem("邮箱格式不正确。", 400);
        }
        lock.lock();
        try (Connection conn = connect(); PreparedStatement ps = conn.prepareStatement(
                "UPDATE users SET email=? WHERE id=?")) {
            ps.setString(1, value.isEmpty() ? null : value);
            ps.setString(2, uid);
            ps.executeUpdate();
        } catch (SQLException e) {
            throw new Problem("绑定邮箱失败。", 500);
        } finally {
            lock.unlock();
        }
    }

    /** 按用户名查 uid（与登录同样不区分大小写）；不存在返回 null，不抛异常、不泄露差异。 */
    public String uidByName(String rawName) {
        ensure();
        String name = rawName == null ? "" : rawName.trim();
        lock.lock();
        try (Connection conn = connect(); PreparedStatement ps = conn.prepareStatement(
                "SELECT id FROM users WHERE lower(name)=lower(?)")) {
            ps.setString(1, name);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? rs.getString("id") : null;
            }
        } catch (SQLException e) {
            throw new Problem("账户库不可用。", 500);
        } finally {
            lock.unlock();
        }
    }

    /**
     * 签发 30 分钟一次性重置令牌：先清掉该账户名下所有未用的旧令牌（重复点“发邮件”
     * 只有最新那封有效），再登记新令牌的 SHA-256。
     *
     * @param mail 申请时留下的收件地址，可为 null；重置成功时用它发“密码已修改”通知
     * @return 明文令牌——它只出现在这一条 URL 里，库里永远只有哈希
     */
    public String issueResetToken(String uid, String mail) {
        ensure();
        if (uid == null) {
            throw new Problem("账户不存在。", 401);
        }
        String token = randomToken(TOKEN_BYTES);
        lock.lock();
        try (Connection conn = connect()) {
            try (PreparedStatement ps = conn.prepareStatement("DELETE FROM reset_tokens WHERE uid=?")) {
                ps.setString(1, uid);
                ps.executeUpdate();
            }
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT INTO reset_tokens(token_hash, uid, expires, mail) VALUES (?,?,?,?)")) {
                ps.setString(1, sha256Hex(token));
                ps.setString(2, uid);
                ps.setLong(3, System.currentTimeMillis() + RESET_TOKEN_SECONDS * 1000L);
                ps.setString(4, mail == null ? "" : mail);
                ps.executeUpdate();
            }
        } catch (SQLException e) {
            throw new Problem("无法发起重置。", 500);
        } finally {
            lock.unlock();
        }
        return token;
    }

    /** 校验并消费重置令牌：有效返回归属（同时删行，保证单次）；不认识或已过期返回 null。 */
    public ResetGrant consumeResetToken(String token) {
        if (token == null || token.isEmpty()) {
            return null;
        }
        ensure();
        String hash = sha256Hex(token);
        long now = System.currentTimeMillis();
        lock.lock();
        try (Connection conn = connect()) {
            String uid = null;
            String mail = "";
            boolean expired = false;
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT uid, expires, mail FROM reset_tokens WHERE token_hash=?")) {
                ps.setString(1, hash);
                try (ResultSet rs = ps.executeQuery()) {
                    if (rs.next()) {
                        uid = rs.getString("uid");
                        mail = rs.getString("mail");
                        expired = rs.getLong("expires") < now;
                    }
                }
            }
            if (uid == null) {
                return null;
            }
            try (PreparedStatement ps = conn.prepareStatement("DELETE FROM reset_tokens WHERE token_hash=?")) {
                ps.setString(1, hash);
                ps.executeUpdate();
            }
            return expired ? null : new ResetGrant(uid, mail == null ? "" : mail);
        } catch (SQLException e) {
            throw new Problem("账户库不可用。", 500);
        } finally {
            lock.unlock();
        }
    }

    /**
     * 凭重置令牌改密（design.md 决策 3）：换盐重算 PBKDF2，并在同一事务里吊销该账户
     * 全部会话、剩余重置令牌与尚未用掉的备用码——口令换了，旧登录态与旧找回手段一并失效。
     *
     * <p>备用码在这里是“作废”而非“换新一套”：新码只能经登录后的设置页或备用码找回流程拿到，
     * 绝不通过邮件下发（邮件里永远不含口令、备用码与令牌之外的凭据）。
     */
    public void resetPasswordByToken(String uid, String newPassword) {
        ensure();
        if (uid == null) {
            throw new Problem("重置链接无效或已过期。", 400);
        }
        checkPasswordShape(newPassword);
        byte[] salt = new byte[SALT_BYTES];
        random.nextBytes(salt);
        byte[] hash = pbkdf2(newPassword, salt);
        lock.lock();
        try (Connection conn = connect()) {
            conn.setAutoCommit(false);
            try {
                try (PreparedStatement ps = conn.prepareStatement(
                        "UPDATE users SET pw_salt=?, pw_hash=? WHERE id=?")) {
                    ps.setBytes(1, salt);
                    ps.setBytes(2, hash);
                    ps.setString(3, uid);
                    ps.executeUpdate();
                }
                try (PreparedStatement ps = conn.prepareStatement("DELETE FROM sessions WHERE uid=?")) {
                    ps.setString(1, uid);
                    ps.executeUpdate();
                }
                try (PreparedStatement ps = conn.prepareStatement("DELETE FROM reset_tokens WHERE uid=?")) {
                    ps.setString(1, uid);
                    ps.executeUpdate();
                }
                try (PreparedStatement ps = conn.prepareStatement(
                        "UPDATE recovery_codes SET used=1 WHERE uid=?")) {
                    ps.setString(1, uid);
                    ps.executeUpdate();
                }
                conn.commit();
            } catch (SQLException | RuntimeException failure) {
                rollback(conn);
                throw failure;
            }
        } catch (SQLException e) {
            throw new Problem("账户库不可用。", 500);
        } finally {
            lock.unlock();
        }
    }

    // ---------------------------------------------------------------- 工具

    public String randomToken(int bytes) {
        byte[] raw = new byte[bytes];
        random.nextBytes(raw);
        return java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
    }

    public static String sha256Hex(String token) {
        byte[] digest;
        try {
            digest = MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException e) {
            throw new Problem("无法建立会话。", 500);
        }
        StringBuilder out = new StringBuilder(digest.length * 2);
        for (byte b : digest) {
            out.append(Character.forDigit((b >> 4) & 0xF, 16)).append(Character.forDigit(b & 0xF, 16));
        }
        return out.toString();
    }

    private static String now() {
        return java.time.LocalDateTime.now().withNano(0).toString();
    }
}
