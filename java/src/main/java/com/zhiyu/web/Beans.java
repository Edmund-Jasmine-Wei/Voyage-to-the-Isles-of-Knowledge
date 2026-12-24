package com.zhiyu.web;

import com.zhiyu.ZhiyuConfig;
import com.zhiyu.ai.AiProxy;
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
}
