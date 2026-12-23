package com.zhiyu;

/** User-facing failure carrying an HTTP status, mirroring server.Problem. */
public class Problem extends RuntimeException {
    public final int status;

    public Problem(String message) {
        this(message, 400);
    }

    public Problem(String message, int status) {
        super(message);
        this.status = status;
    }
}
