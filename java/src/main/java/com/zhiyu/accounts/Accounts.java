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
    /** 用户名 2–24 字符（不区分大小写唯一），密码至少 8 字符。 */
    public static final int MIN_NAME = 2;
    public static final int MAX_NAME = 24;
    public static final int MIN_PASSWORD = 8;
    public static final int MAX_PASSWORD = 256;

    private static final String LOGIN_FAILED = "用户名或密码不正确。";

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
            st.execute("CREATE TABLE IF NOT EXISTS sessions("
                    + "token_hash TEXT PRIMARY KEY,"
                    + "uid TEXT NOT NULL,"
                    + "created TEXT NOT NULL,"
                    + "expires INTEGER NOT NULL)");
            st.execute("CREATE INDEX IF NOT EXISTS sessions_uid ON sessions(uid)");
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
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT INTO users(id, name, pw_salt, pw_hash, created) VALUES (?,?,?,?,?)")) {
                ps.setString(1, uid);
                ps.setString(2, name);
                ps.setBytes(3, salt);
                ps.setBytes(4, hash);
                ps.setString(5, now());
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
        lock.lock();
        try (Connection conn = connect(); PreparedStatement ps = conn.prepareStatement(
                "SELECT id, pw_salt, pw_hash FROM users WHERE lower(name)=lower(?)")) {
            ps.setString(1, name);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    uid = rs.getString("id");
                    salt = rs.getBytes("pw_salt");
                    hash = rs.getBytes("pw_hash");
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
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT uid, expires FROM sessions WHERE token_hash=?")) {
                ps.setString(1, hash);
                try (ResultSet rs = ps.executeQuery()) {
                    if (rs.next()) {
                        uid = rs.getString("uid");
                        expired = rs.getLong("expires") < now;
                    }
                }
            }
            if (expired) {
                // 过期即清，会话表不会只增不减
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
