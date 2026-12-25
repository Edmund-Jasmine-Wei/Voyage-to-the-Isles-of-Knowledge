package com.zhiyu.accounts;

import com.zhiyu.gen.Generator;
import com.zhiyu.store.Store;

/**
 * 单个账户的运行环境：自己的 Store（独立 SQLite 文件）与 Generator（任务线程挂在自己库上）。
 * 由 {@link UserEnvs} 惰性创建并缓存，进程内一个账户一份。
 */
public class UserEnv {

    public final String uid;
    public final Store store;
    public final Generator generator;

    UserEnv(String uid, Store store, Generator generator) {
        this.uid = uid;
        this.store = store;
        this.generator = generator;
    }
}
