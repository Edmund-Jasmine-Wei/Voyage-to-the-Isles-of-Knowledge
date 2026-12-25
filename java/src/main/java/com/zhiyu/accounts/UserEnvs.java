package com.zhiyu.accounts;

import com.zhiyu.ZhiyuConfig;
import com.zhiyu.ai.AiProxy;
import com.zhiyu.gen.Generator;
import com.zhiyu.store.Store;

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
