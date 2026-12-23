package com.zhiyu.ai;

import com.zhiyu.ZhiyuConfig;
import org.springframework.stereotype.Component;

/** Mutable indirection so tests (and later --configure) can swap the live config like python did. */
@Component
public class ConfigHolder {

    private volatile ZhiyuConfig config;

    public ConfigHolder(ZhiyuConfig config) {
        this.config = config;
    }

    public ZhiyuConfig get() {
        return config;
    }

    public void set(ZhiyuConfig config) {
        this.config = config;
    }
}
