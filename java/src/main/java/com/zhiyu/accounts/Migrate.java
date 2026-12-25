package com.zhiyu.accounts;

import com.zhiyu.Problem;
import com.zhiyu.store.Store;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;

/**
 * 一次性收编命令的后端半边（design.md 决策 7）：
 * {@code java -jar zhiyu.jar --migrate-single-user <名字> <口令>}
 * 建首个账户，并把原来的单用户库 {@code <data>/zhiyu.db3} 整文件复制进
 * {@code users/<uid>/}。账户模式之外的工具链（备份、快照）因此原样可用。
 */
public final class Migrate {

    private Migrate() {
    }

    /**
     * 建账户 + 复制旧库；返回新账户 uid。先验源库再建号：否则源库缺失时会留下一个
     * 没有数据的空账户，重跑还被“用户名已被占用”挡住。
     */
    public static String singleUser(Path dataDir, String name, String password) {
        Path source = dataDir.resolve("zhiyu.db3");
        if (!Files.isRegularFile(source)) {
            throw new Problem("未找到可迁移的单用户库（" + source + "）。", 500);
        }
        Accounts accounts = new Accounts(Accounts.dbIn(dataDir));
        String uid = accounts.register(name, password);
        copySingleUserDb(dataDir, uid);
        return uid;
    }

    /**
     * 复制单用户库到账户目录。源库先用 Store 开一次再 close()：close 会把 WAL
     * 回折进主文件，纯文件副本才是完整可用的库。目标已存在时不覆盖（幂等，
     * 重复执行不会把用户已经写进去的数据冲掉）。
     *
     * @return true 表示确实复制了；源库不存在或目标已存在返回 false
     */
    public static boolean copySingleUserDb(Path dataDir, String uid) {
        Path source = dataDir.resolve("zhiyu.db3");
        if (!Files.isRegularFile(source)) {
            return false;
        }
        Path target = UserEnvs.userDb(dataDir, uid);
        if (Files.exists(target)) {
            return false;
        }
        try {
            Files.createDirectories(target.getParent());
            // 走一次 Store 生命周期只为 checkpoint，不读写任何业务数据
            new Store(source).close();
            Files.copy(source, target, StandardCopyOption.COPY_ATTRIBUTES);
            return true;
        } catch (IOException e) {
            throw new Problem("迁移数据失败，请稍后重试。", 500);
        }
    }
}
