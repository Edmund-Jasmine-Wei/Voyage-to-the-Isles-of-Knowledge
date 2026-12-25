package com.zhiyu.web;

/**
 * 强 ETag 工具：对最终响应字节做 SHA-256，取前 8 字节的十六进制。
 * 静态文件（{@link StaticDispatcher}）与可再生的 API 正文（{@link ApiController#writeRevalidatable}）
 * 共用同一算法，内容逐字节相同则 ETag 相同，内容一变即失效，不需要任何服务端状态。
 */
public final class Etag {

    private Etag() {
    }

    public static String of(byte[] content) {
        try {
            byte[] digest = java.security.MessageDigest.getInstance("SHA-256").digest(content);
            StringBuilder hex = new StringBuilder("\"");
            for (int i = 0; i < 8; i++) {
                hex.append(Character.forDigit((digest[i] >> 4) & 0xF, 16))
                        .append(Character.forDigit(digest[i] & 0xF, 16));
            }
            return hex.append('"').toString();
        } catch (java.security.NoSuchAlgorithmException e) {
            return "\"" + Integer.toHexString(java.util.Arrays.hashCode(content)) + "\"";
        }
    }
}
