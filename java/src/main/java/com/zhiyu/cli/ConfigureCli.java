package com.zhiyu.cli;

import com.zhiyu.ZhiyuConfig;

import java.io.IOException;
import java.io.PrintStream;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Port of launch.py configure(): interactive BYOK setup for the current
 * process only. The key never leaves memory; all prompts and error texts are
 * copied from the python original.
 */
public final class ConfigureCli {

    /** Input seam; readSecret returns null when the terminal cannot hide input. */
    public interface Reader {
        String readLine(String prompt) throws IOException;

        String readSecret(String prompt) throws IOException;

        static Reader fromConsole(PrintStream out) {
            return new Reader() {
                @Override
                public String readLine(String prompt) throws IOException {
                    java.io.Console console = System.console();
                    if (console != null) {
                        return console.readLine(prompt);
                    }
                    out.print(prompt);
                    out.flush();
                    byte[] line = System.in.readNBytes(4096);
                    int end = line.length;
                    while (end > 0 && (line[end - 1] == '\n' || line[end - 1] == '\r')) {
                        end--;
                    }
                    return new String(line, 0, end, java.nio.charset.StandardCharsets.UTF_8);
                }

                @Override
                public String readSecret(String prompt) {
                    java.io.Console console = System.console();
                    if (console == null) {
                        return null; // fail closed, mirrors getpass.GetPassWarning handling
                    }
                    char[] secret = console.readPassword(prompt);
                    return secret == null ? "" : new String(secret);
                }
            };
        }
    }

    /** Terminal cancelled the flow (EOF / Ctrl+C in python). */
    public static class Cancelled extends Exception {
    }

    /** Validation failure; the message is shown and exit code becomes 1. */
    public static class Invalid extends Exception {
        public Invalid(String message) {
            super(message);
        }
    }

    private ConfigureCli() {
    }

    public static ZhiyuConfig run(Reader reader, PrintStream out) throws IOException, Cancelled, Invalid {
        out.println("本次运行临时接入模型。关闭服务后配置失效，密钥不会写入文件。");
        out.println("1  DeepSeek    2  本机 Ollama    3  其他兼容 Chat Completions 的服务");
        String mode = or(read(reader, "选择服务 [1]  ").trim(), "1");
        if (!List.of("1", "2", "3").contains(mode)) {
            throw new Invalid("请选择 1、2 或 3。");
        }
        String base = switch (mode) {
            case "1" -> "https://api.deepseek.com";
            case "2" -> "http://127.0.0.1:11434/v1";
            default -> "";
        };
        String hint = base.isEmpty() ? "（请包含服务所需的 /v1 等前缀）" : " [" + base + "]";
        String input = read(reader, "服务根地址" + hint + "  ").trim();
        String url = trimTrailingSlash(input.isEmpty() ? base : input);
        if (url.endsWith("/chat/completions")) {
            url = url.substring(0, url.length() - "/chat/completions".length());
        }
        Map<String, String> settings = new LinkedHashMap<>();
        settings.put("ZHIYU_BASE_URL", url);
        ZhiyuConfig preview = new ZhiyuConfig(settings);
        if (url.isEmpty() || preview.provider.isEmpty()) {
            throw new Invalid("服务地址无效。外部地址需使用 HTTPS，地址中请勿填写密钥或参数。");
        }
        if (mode.equals("2") && !preview.local) {
            throw new Invalid("本机 Ollama 请使用 localhost 或 127.0.0.1。");
        }
        String defaultModel = mode.equals("1") ? "deepseek-flash" : "";
        String modelHint = defaultModel.isEmpty() ? "（请填写服务中实际可用的模型名）" : " [" + defaultModel + "]";
        String model = read(reader, "模型名" + modelHint + "  ").trim();
        if (model.isEmpty()) {
            model = defaultModel;
        }
        if (model.isEmpty()) {
            throw new Invalid("请填写模型名。");
        }
        settings.put("ZHIYU_MODEL", model);
        if (!mode.equals("2")) {
            out.println("使用 AI 功能时，相关内容将发送给 " + preview.provider + "。云服务可能产生费用。");
            String secretHint = preview.local ? "（不回显，本机服务可留空）" : "（不回显）";
            String key = reader.readSecret("API 密钥" + secretHint + "  ");
            if (key == null) {
                throw new Invalid("当前终端不支持隐藏输入。请在系统终端中运行 java -jar zhiyu.jar --configure。");
            }
            settings.put("ZHIYU_API_KEY", key.trim());
        }
        ZhiyuConfig config = new ZhiyuConfig(settings);
        if (!config.enabled) {
            throw new Invalid("外部模型需要 API 密钥。无需模型时，请直接运行「启动知屿行海」。");
        }
        return config;
    }

    private static String read(Reader reader, String prompt) throws IOException, Cancelled {
        String line;
        try {
            line = reader.readLine(prompt);
        } catch (IOException e) {
            throw e;
        }
        if (line == null) {
            throw new Cancelled();
        }
        return line;
    }

    private static String or(String value, String fallback) {
        return value.isEmpty() ? fallback : value;
    }

    private static String trimTrailingSlash(String value) {
        int end = value.length();
        while (end > 0 && value.charAt(end - 1) == '/') {
            end--;
        }
        return value.substring(0, end);
    }
}
