package com.zhiyu.accounts;

/**
 * 请求上下文里的当前账户 uid（ThreadLocal）。
 *
 * <p>只有 {@code AuthFilter} 会写入，并且必须在 finally 里 {@link #clear()}：
 * Servlet 容器复用线程，漏清就会把上一个用户的身份串给下一个请求。
 * 未写入时 {@link #uid()} 返回 null，控制器一律回落到单例——这就是默认模式
 * （不设 ZHIYU_OPEN_REGISTRATION）行为逐字节不变的保证。
 */
public final class Current {

    private static final ThreadLocal<String> UID = new ThreadLocal<>();

    private Current() {
    }

    public static void set(String uid) {
        UID.set(uid);
    }

    public static String uid() {
        return UID.get();
    }

    public static void clear() {
        UID.remove();
    }
}
