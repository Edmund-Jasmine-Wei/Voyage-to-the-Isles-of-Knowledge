package com.zhiyu.accounts;

import com.zhiyu.ZhiyuConfig;
import com.zhiyu.ai.AiProxy;
import com.zhiyu.gen.Generator;
import com.zhiyu.store.Store;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 每账户一套 {@link UserEnv}（design.md 决策 2）：惰性建
 * {@code <data>/users/<uid>/zhiyu.db3} 并缓存 Store/Generator。
 *
 * <p>控制器一律经 {@link #store()} / {@link #generator()} 取依赖：上下文里有 uid
 * 就用该账户的库，没有（默认模式、或登录前的公开路由）就回落到注入的单例——
 * 这条回落正是“未开启账户体系时行为逐字节不变”的实现点。
 */
public class UserEnvs {

    private final Path dataDir;
    private final AiProxy ai;
    private final com.zhiyu.ai.ConfigHolder holder;
    private final Store defaultStore;
    private final Generator defaultGenerator;
    private final ConcurrentHashMap<String, UserEnv> envs = new ConcurrentHashMap<>();

    public UserEnvs(Path dataDir, AiProxy ai, com.zhiyu.ai.ConfigHolder holder,
                    Store defaultStore, Generator defaultGenerator) {
        this.dataDir = dataDir;
        this.ai = ai;
        this.holder = holder;
        this.defaultStore = defaultStore;
        this.defaultGenerator = defaultGenerator;
    }

    /** 该账户的库路径；uid 由服务端生成（base64url），仍再挡一次路径分隔符。 */
    public Path dbFor(String uid) {
        return userDb(dataDir, uid);
    }

    /**
     * 该账户当前的存储占用（字节），每用户存储配额（user-storage-quota）唯一的度量口径。
     * 口径 = 主文件（逻辑占用）+ WAL；SHM 是瞬态索引、与数据量无关，不计。
     *
     * <p>两处针对临界区误拦的设计：
     * ① 先 checkpoint（TRUNCATE）再量——否则写被 403 挡下后没有新 commit、自动 checkpoint
     * 不再触发，滞留的 -wal（上限约 4MB）会让实测虚高，恰好卡线的用户被瞬时误拦；
     * ② 主文件按 (page_count − freelist_count) × page_size 计——SQLite 不开 auto_vacuum 时
     * 删除只把页还给 freelist、文件不缩，按物理体积“删光数据仍超限”会把三扇写门永久锁死；
     * 逻辑口径让删除即时释放额度（空出的页正是后续写入要复用的），瘦身之后写门重开。
     *
     * <p>只用已缓存的 Store，绝不为量一次占用而新建租户环境（量体不该有建库副作用）；
     * 租户库尚未打开时退化为纯文件大小，宁可少拦，不可误拦。
     */
    public long usedBytes(String uid) {
        UserEnv env = envs.get(uid);
        if (env != null) {
            env.store.checkpoint();
        }
        Path db = dbFor(uid);
        long main = size(db);
        if (env != null) {
            long logical = env.store.logicalBytes();
            if (logical >= 0) {
                main = Math.min(main, logical); // PRAGMA 异常值不得把口径放大到物理体积之上
            }
        }
        return main + size(db.resolveSibling(db.getFileName() + "-wal"));
    }

    private static long size(Path file) {
        try {
            return Files.isRegularFile(file) ? Files.size(file) : 0L;
        } catch (IOException | SecurityException e) {
            return 0L; // 读不到就当没占地方：配额宁可少拦，不可误拦用户的正常写入
        }
    }

    /** 路径拼接的单一来源（{@link Migrate} 复制旧库时走同一算法）。 */
    public static Path userDb(Path dataDir, String uid) {
        if (uid == null || !uid.matches("[A-Za-z0-9_-]{1,64}")) {
            throw new com.zhiyu.Problem("会话无效。", 401);
        }
        return dataDir.resolve("users").resolve(uid).resolve("zhiyu.db3");
    }

    public UserEnv forUid(String uid) {
        return envs.computeIfAbsent(uid, this::create);
    }

    private UserEnv create(String uid) {
        Store store = new Store(dbFor(uid));
        ZhiyuConfig config = holder == null ? new ZhiyuConfig() : holder.get();
        Generator generator = new Generator(store, ai, config);
        // 该用户库上次没跑完的任务在首次使用时续上（对齐单例 Bean 的启动 resume）
        generator.resume();
        return new UserEnv(uid, store, generator);
    }

    /** 当前上下文 uid；默认模式恒为 null。 */
    public static String currentUid() {
        return Current.uid();
    }

    public Store store() {
        String uid = Current.uid();
        return uid == null ? defaultStore : forUid(uid).store;
    }

    public Generator generator() {
        String uid = Current.uid();
        return uid == null ? defaultGenerator : forUid(uid).generator;
    }

    public Store defaultStore() {
        return defaultStore;
    }

    /** 关停时把自己的连接与 WAL 收干净，单例由 Beans 的 destroyMethod 负责。 */
    public void close() {
        List<UserEnv> snapshot = new ArrayList<>(envs.values());
        envs.clear();
        for (UserEnv env : snapshot) {
            env.store.close();
        }
    }
}
