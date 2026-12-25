package com.zhiyu.web;

import com.zhiyu.ZhiyuConfig;
import com.zhiyu.accounts.Accounts;
import com.zhiyu.accounts.Mailer;
import com.zhiyu.accounts.UserEnvs;
import com.zhiyu.ai.AiProxy;
import com.zhiyu.ai.ConfigHolder;
import com.zhiyu.gen.Generator;
import com.zhiyu.store.Store;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.nio.file.Path;
import java.nio.file.Paths;

@Configuration
public class Beans {

    @Bean(destroyMethod = "close")
    public Store store(@Value("${zhiyu.data-dir:}") String dataDir) {
        Path db = dataDir == null || dataDir.isBlank()
                ? Store.defaultDbPath() : Paths.get(dataDir).resolve("zhiyu.db3");
        Store store = new Store(db);
        // Startup snapshot keeps recent restorable copies without user action;
        // WAL is folded back on shutdown (close) so plain file copies stay valid.
        store.snapshot(5);
        return store;
    }

    @Bean
    public ZhiyuConfig zhiyuConfig() {
        return com.zhiyu.ZhiyuApplication.presetConfig != null
                ? com.zhiyu.ZhiyuApplication.presetConfig : new ZhiyuConfig();
    }

    @Bean
    public Generator generator(Store store, AiProxy ai, ZhiyuConfig config) {
        Generator generator = new Generator(store, ai, config);
        // Startup resume mirrors create_server(): finish jobs interrupted by a shutdown.
        generator.resume();
        return generator;
    }

    /**
     * 账户库（accounts.db3，与用户数据分离）。构造只记路径、不建文件：
     * 默认模式下这台机器上不会因此多出任何新文件。
     */
    @Bean
    public Accounts accounts(@Value("${zhiyu.data-dir:}") String dataDir) {
        return new Accounts(Accounts.dataDir(dataDir).resolve("accounts.db3"));
    }

    /**
     * 邮件通道（password-recovery 组 2）。四项 {@code ZHIYU_SMTP_*} 凭据任一为空即失能：
     * 构造只是填一个 JavaMailSenderImpl，不建连接、不碰磁盘，因此本机模式与今天完全一致。
     */
    @Bean
    public Mailer mailer(@Value("${zhiyu.smtp.host:}") String host, @Value("${zhiyu.smtp.port:}") String port,
                         @Value("${zhiyu.smtp.user:}") String user, @Value("${zhiyu.smtp.pass:}") String pass,
                         @Value("${zhiyu.mail.from:}") String from) {
        return new Mailer(host, port, user, pass, from);
    }

    /**
     * 每账户一套 Store/Generator（design.md 决策 2）。默认模式下上下文永远是空，
     * 它退化成“把单例原样交回去”，控制器行为与今天一致。
     */
    @Bean(destroyMethod = "close")
    public UserEnvs userEnvs(@Value("${zhiyu.data-dir:}") String dataDir, AiProxy ai, ConfigHolder holder,
                             Store store, Generator generator) {
        return new UserEnvs(Accounts.dataDir(dataDir), ai, holder, store, generator);
    }
}
