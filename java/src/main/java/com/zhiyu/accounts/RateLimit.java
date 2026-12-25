package com.zhiyu.accounts;

import java.time.Duration;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 内存令牌桶（design.md 决策 6）：每个来源在一个窗口内 {@code permits} 次，
 * 按连续时间匀速回填，所以“10/分钟”既挡得住瞬时脚本连打，也不会把
 * 正常用户一分钟内的第 11 次操作永久锁死。
 *
 * <p>窗口默认一分钟（既有调用方逐字不变）；找回通道要的是更慢的节奏
 * “按账户 5 分钟 1 次 / 按 IP 每小时 5 次”，同一个桶换个窗口即可，不必另写一套算法。
 *
 * <p>只在单进程内有效（与本机服务同一前提），重启即清零——够用：
 * 本系统的威胁是持续暴力尝试，不是分布式刷量。
 */
public class RateLimit {

    private static final class Bucket {
        double tokens;
        long lastNanos;
    }

    private final int permits;
    private final long windowNanos;
    private final ConcurrentHashMap<String, Bucket> buckets = new ConcurrentHashMap<>();

    public RateLimit(int perMinute) {
        this(perMinute, Duration.ofMinutes(1));
    }

    public RateLimit(int permits, Duration window) {
        if (permits < 1) {
            throw new IllegalArgumentException("permits");
        }
        if (window == null || window.isZero() || window.isNegative()) {
            throw new IllegalArgumentException("window");
        }
        this.permits = permits;
        this.windowNanos = window.toNanos();
    }

    /** 取走一枚令牌；桶空时返回 false（调用方回 429，且不再触碰口令校验）。 */
    public boolean allow(String key) {
        long now = System.nanoTime();
        Bucket bucket = buckets.computeIfAbsent(key, k -> new Bucket());
        synchronized (bucket) {
            if (bucket.lastNanos == 0) {
                bucket.tokens = permits;
            } else {
                bucket.tokens = Math.min(permits,
                        bucket.tokens + (now - bucket.lastNanos) / (double) windowNanos * permits);
            }
            bucket.lastNanos = now;
            if (bucket.tokens < 1.0) {
                return false;
            }
            bucket.tokens -= 1.0;
            return true;
        }
    }

    /** 测试用：清空计数，避免用例之间互相吃限流。 */
    public void reset() {
        buckets.clear();
    }
}
