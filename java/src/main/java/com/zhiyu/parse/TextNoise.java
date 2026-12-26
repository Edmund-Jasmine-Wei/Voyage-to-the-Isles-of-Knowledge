package com.zhiyu.parse;

import java.nio.ByteBuffer;
import java.nio.CharBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CharsetDecoder;
import java.nio.charset.CharsetEncoder;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;

/**
 * Cleans invisible/control noise and a few common mojibake shapes out of extracted page text.
 * Deliberately conservative: it never tries to guess missing words, and only rewrites text when
 * a UTF-8 reinterpretation yields clearly more Chinese characters than the original.
 */
final class TextNoise {
    private TextNoise() {
    }

    record Result(String text, int invisible, int broken, boolean repairedMojibake) {
    }

    static Result clean(String raw) {
        if (raw == null || raw.isEmpty()) {
            return new Result("", 0, 0, false);
        }
        String text = raw.replace("\r\n", "\n").replace('\r', '\n');
        boolean repaired = false;
        String fixed = tryRepairMojibake(text);
        if (fixed != null) {
            text = fixed;
            repaired = true;
        }
        StringBuilder out = new StringBuilder(text.length());
        int invisible = 0;
        int broken = 0;
        for (int i = 0; i < text.length(); ) {
            int cp = text.codePointAt(i);
            i += Character.charCount(cp);
            if (cp == '\n' || cp == '\t') {
                out.appendCodePoint(cp);
                continue;
            }
            if (cp == 0xFFFD || isPrivateUse(cp)) {
                broken++;
                continue;
            }
            if (isInvisibleFormat(cp)) {
                invisible++;
                continue;
            }
            int type = Character.getType(cp);
            if (type == Character.CONTROL || type == Character.FORMAT) {
                // Vertical tab / form feed / next-line are page-like breaks in extracted PDFs.
                if (cp == 0x0B || cp == 0x0C || cp == 0x85) {
                    out.append('\n');
                }
                invisible++;
                continue;
            }
            if (type == Character.SURROGATE) {
                broken++;
                continue;
            }
            out.appendCodePoint(cp);
        }
        String normalized = out.toString()
                .replaceAll("[ \\t]+\\n", "\n")
                .replaceAll("\\n{3,}", "\n\n")
                .strip();
        return new Result(normalized, invisible, broken, repaired);
    }

    private static boolean isInvisibleFormat(int cp) {
        return cp == 0x00AD
                || cp == 0x200B || cp == 0x200C || cp == 0x200D || cp == 0x2060
                || cp == 0xFEFF
                || cp == 0x200E || cp == 0x200F
                || (cp >= 0x202A && cp <= 0x202E)
                || (cp >= 0x2066 && cp <= 0x2069);
    }

    private static boolean isPrivateUse(int cp) {
        return Character.getType(cp) == Character.PRIVATE_USE;
    }

    /**
     * Repairs the common "UTF-8 bytes were decoded as Windows-1252" pattern. Returns null unless
     * the original looks like mojibake and the candidate is valid UTF-8 with clearly more CJK.
     */
    private static String tryRepairMojibake(String text) {
        if (text.length() < 3 || !looksLikeMojibake(text)) {
            return null;
        }
        try {
            Charset cp1252 = Charset.forName("windows-1252");
            CharsetEncoder encoder = cp1252.newEncoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT);
            ByteBuffer bytes = encoder.encode(CharBuffer.wrap(text));
            CharsetDecoder decoder = StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT);
            String candidate = decoder.decode(bytes).toString();
            int before = cjkCount(text);
            int after = cjkCount(candidate);
            return after >= before + 2 ? candidate : null;
        } catch (CharacterCodingException | RuntimeException ignored) {
            return null;
        }
    }

    private static boolean looksLikeMojibake(String text) {
        int suspicious = 0;
        for (int i = 0; i < text.length(); ) {
            int cp = text.codePointAt(i);
            i += Character.charCount(cp);
            if (cp == 0x00C3 || cp == 0x00C2 || cp == 0x00E2 || cp == 0x00E4 || cp == 0x00E6
                    || cp == 0x00E5 || cp == 0x00E7 || cp == 0x00E8 || cp == 0x00E9
                    || cp == 0x2013 || cp == 0x2014 || cp == 0x201C || cp == 0x201D
                    || cp == 0x00A0 || cp == 0x00B7 || cp == 0x00B8) {
                suspicious++;
            }
        }
        return suspicious >= 2;
    }

    private static int cjkCount(String text) {
        int count = 0;
        for (int i = 0; i < text.length(); ) {
            int cp = text.codePointAt(i);
            i += Character.charCount(cp);
            if (Character.UnicodeScript.of(cp) == Character.UnicodeScript.HAN) {
                count++;
            }
        }
        return count;
    }
}
