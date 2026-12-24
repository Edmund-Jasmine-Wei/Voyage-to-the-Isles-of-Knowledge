package com.zhiyu.cli;

import com.sun.net.httpserver.HttpServer;
import com.zhiyu.ZhiyuApplication;
import com.zhiyu.ZhiyuConfig;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/** Port of tests/test_server.py Launch (configure flow + batch file invariants). */
class ConfigureCliTest {

    static final class Scripted implements ConfigureCli.Reader {
        final Deque<String> lines = new ArrayDeque<>();
        final Deque<String> secrets = new ArrayDeque<>();
        boolean secretUnsupported;
        boolean secretCalled;

        @Override
        public String readLine(String prompt) {
            return lines.poll();
        }

        @Override
        public String readSecret(String prompt) {
            secretCalled = true;
            return secretUnsupported ? null : secrets.poll();
        }
    }

    private PrintStream sink(ByteArrayOutputStream out) {
        return new PrintStream(out, true, StandardCharsets.UTF_8);
    }

    @Test
    void deepseekEphemeralCredentials() throws Exception {
        Scripted reader = new Scripted();
        reader.lines.add("1");
        reader.lines.add("");   // default base
        reader.lines.add("");   // default model
        reader.secrets.add("dummy-key");
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ZhiyuConfig config = ConfigureCli.run(reader, sink(out));
        assertTrue(config.enabled);
        assertEquals("api.deepseek.com", config.provider);
        assertEquals("deepseek-flash", config.model);
        // the key never reaches stdout
        assertFalse(out.toString(StandardCharsets.UTF_8).contains("dummy-key"));
    }

    @Test
    void ollamaModeNeverPromptsForKey() throws Exception {
        Scripted reader = new Scripted();
        reader.lines.add("2");
        reader.lines.add("");
        reader.lines.add("my-model");
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ZhiyuConfig config = ConfigureCli.run(reader, sink(out));
        assertFalse(reader.secretCalled);
        assertTrue(config.enabled);
        assertEquals("127.0.0.1:11434", config.provider);
        assertEquals("/v1/chat/completions", config.path);
    }

    @Test
    void invalidAddressAndHiddenInputFailClosed() {
        Scripted bad = new Scripted();
        bad.lines.add("3");
        bad.lines.add("http://example.org/v1");
        assertThrows(ConfigureCli.Invalid.class, () -> ConfigureCli.run(bad, new PrintStream(new ByteArrayOutputStream())));

        Scripted wrongChoice = new Scripted();
        wrongChoice.lines.add("9");
        ConfigureCli.Invalid choice = assertThrows(ConfigureCli.Invalid.class,
                () -> ConfigureCli.run(wrongChoice, new PrintStream(new ByteArrayOutputStream())));
        assertEquals("请选择 1、2 或 3。", choice.getMessage());

        Scripted hidden = new Scripted();
        hidden.lines.add("1");
        hidden.lines.add("");
        hidden.lines.add("");
        hidden.secretUnsupported = true;
        ConfigureCli.Invalid fail = assertThrows(ConfigureCli.Invalid.class,
                () -> ConfigureCli.run(hidden, new PrintStream(new ByteArrayOutputStream())));
        assertEquals("当前终端不支持隐藏输入。请在系统终端中运行 java -jar zhiyu.jar --configure。",
                fail.getMessage());
    }

    @Test
    void remoteWithoutKeyIsRejected() {
        Scripted reader = new Scripted();
        reader.lines.add("3");
        reader.lines.add("https://api.example.com");
        reader.lines.add("m");
        reader.secrets.add("   ");
        ConfigureCli.Invalid error = assertThrows(ConfigureCli.Invalid.class,
                () -> ConfigureCli.run(reader, new PrintStream(new ByteArrayOutputStream())));
        assertEquals("外部模型需要 API 密钥。无需模型时，请直接运行「启动知屿行舟」。", error.getMessage());
    }

    @Test
    void runningProbeOnlyAcceptsStrictShape() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/api/status", exchange -> {
            byte[] body = "{\"ai\": false, \"model\": \"m\", \"provider\": \"p\"}".getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.start();
        try {
            assertTrue(ZhiyuApplication.running(server.getAddress().getPort()));
            assertFalse(ZhiyuApplication.running(1)); // nothing listening
        } finally {
            server.stop(0);
        }
    }

    @Test
    void batchFilesAreUtf8CrlfWithChineseGuidanceAndJavaLaunchers() throws Exception {
        for (String name : List.of("启动知屿行舟.cmd", "接入模型.cmd")) {
            Path path = Path.of("..", name);
            if (!Files.exists(path)) {
                path = Path.of(name);
            }
            if (!Files.exists(path)) {
                path = Path.of("..", "..", name);
            }
            assertTrue(Files.exists(path), "launcher not found: " + name);
            byte[] rawBytes = Files.readAllBytes(path);
            String raw = new String(rawBytes, StandardCharsets.UTF_8);
            assertTrue(raw.startsWith("@echo off"), name);
            assertTrue(raw.contains("chcp 65001"), name);       // Chinese echoes render
            assertTrue(raw.contains("未找到 Java"), name);        // guidance is in Chinese
            assertTrue(raw.contains("pushd \"%~dp0\""), name);
            assertTrue(raw.contains("java -jar java\\target\\zhiyu.jar"), name);
            assertTrue(raw.contains("--open") != raw.contains("--configure"), name);
            for (String line : raw.split("\r\n", -1)) {
                assertFalse(line.contains("\n"), name + " mixed endings");
            }
            assertTrue(raw.contains("\r\n"), name);
        }
    }
}
