package com.zhiyu;

import com.zhiyu.cli.ConfigureCli;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.web.server.WebServerException;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.env.Environment;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;

/** 知屿的本机服务（Java）。等价于 python launch.py 的 main + server.py 的 serve。 */
@SpringBootApplication
public class ZhiyuApplication {

    /** Config chosen by --configure (or environment) applied to the context. */
    public static volatile ZhiyuConfig presetConfig;

    public static int configuredPort() {
        String value = System.getProperty("PORT");
        if (value == null) {
            value = System.getenv("PORT");
        }
        try {
            int port = value == null || value.isBlank() ? 8765 : Integer.parseInt(value.trim());
            return port;
        } catch (NumberFormatException e) {
            return 8765;
        }
    }

    /** Port of launch.running(): fixed-shape probe of the local origin only. */
    public static boolean running(int port) {
        try {
            HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofMillis(1500))
                    .followRedirects(HttpClient.Redirect.NEVER).build();
            HttpResponse<String> response = client.send(
                    HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/status"))
                            .timeout(Duration.ofMillis(1500)).GET().build(),
                    HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) {
                return false;
            }
            String contentType = response.headers().firstValue("content-type").orElse("");
            if (!contentType.toLowerCase().startsWith("application/json")) {
                return false;
            }
            Object parsed = com.zhiyu.store.Json.parse(response.body());
            if (!(parsed instanceof Map)) {
                return false;
            }
            Map<?, ?> body = (Map<?, ?>) parsed;
            return body.get("ai") instanceof Boolean && body.get("provider") instanceof String
                    && body.get("model") instanceof String;
        } catch (Exception e) {
            return false;
        }
    }

    public static void main(String[] args) throws Exception {
        int at = List.of(args).indexOf("--migrate-single-user");
        if (at >= 0) {
            // 一次性收编命令：建首个账户并把单用户库搬进去，做完就退出，不起服务
            System.exit(migrateSingleUser(args, at));
            return;
        }
        boolean configure = List.of(args).contains("--configure");
        boolean open = List.of(args).contains("--open");
        int port = configuredPort();
        String address = "http://127.0.0.1:" + port + "/";
        if (running(port)) {
            if (configure) {
                System.out.println("知屿行舟已在运行。请先在原服务窗口按 Ctrl+C 关闭服务，再重新运行「接入模型」。");
                System.exit(1);
                return;
            }
            System.out.println("知屿行舟已启动  " + address);
            if (!openBrowser(address)) {
                System.out.println("请复制上方地址，在浏览器中打开。");
                System.exit(1);
            }
            return;
        }
        if (configure) {
            try {
                presetConfig = ConfigureCli.run(ConfigureCli.Reader.fromConsole(System.out), System.out);
            } catch (ConfigureCli.Cancelled cancelled) {
                System.out.println("\n已取消。");
                System.exit(1);
                return;
            } catch (ConfigureCli.Invalid invalid) {
                System.out.println(invalid.getMessage());
                System.exit(1);
                return;
            }
        } else {
            presetConfig = new ZhiyuConfig();
        }

        ConfigurableApplicationContext context;
        try {
            context = new SpringApplication(ZhiyuApplication.class).run(args);
        } catch (WebServerException error) {
            System.out.println("本机端口 " + port + " 不可用。请先关闭原有服务，再试一次。");
            System.exit(1);
            return;
        }
        if (presetConfig != null && presetConfig.enabled) {
            System.out.println("模型已配置，首次使用 AI 功能时连接 " + presetConfig.provider + "。");
        }
        java.nio.file.Path publicRoot = context.getBean(com.zhiyu.web.StaticDispatcher.class).rootPath();
        if (!java.nio.file.Files.isDirectory(publicRoot)) {
            System.out.println("未找到前端文件目录（" + publicRoot + "）。页面会 404。");
            System.out.println("请双击项目目录下的「启动知屿行舟.cmd」启动，或在项目根目录运行本命令。");
        }
        int actual = Integer.parseInt(context.getEnvironment().getProperty("local.server.port",
                String.valueOf(port)));
        String actualAddress = "http://127.0.0.1:" + actual + "/";
        System.out.println("知屿行舟已启动  " + actualAddress);
        System.out.println("使用期间请保留此窗口。按 Ctrl+C 退出。");
        if (open && !openBrowser(actualAddress)) {
            System.out.println("请复制上方地址，在浏览器中打开。");
        }
        Thread.currentThread().join();
    }

    /**
     * {@code --migrate-single-user <名字> <口令>}：建首个账户 + 复制旧库（design.md 决策 7）。
     * 只打印名字与结果，口令与哈希永不落控制台。
     *
     * @param at {@code --migrate-single-user} 在参数表里的下标
     * @return 进程退出码：0 成功，1 用法或执行失败
     */
    static int migrateSingleUser(String[] args, int at) {
        if (at + 2 >= args.length) {
            System.out.println("用法：java -jar zhiyu.jar --migrate-single-user <名字> <口令>");
            return 1;
        }
        String name = args[at + 1];
        String password = args[at + 2];
        java.nio.file.Path dataDir = com.zhiyu.accounts.Accounts.dataDir("");
        try {
            String uid = com.zhiyu.accounts.Migrate.singleUser(dataDir, name, password);
            System.out.println("已建立首个账户 " + name + "，原数据已迁入 users/" + uid + "/。");
            System.out.println("请设置环境变量 ZHIYU_OPEN_REGISTRATION=1 后重启服务。");
            return 0;
        } catch (com.zhiyu.Problem problem) {
            System.out.println("迁移未完成：" + problem.getMessage());
            return 1;
        }
    }

    private static boolean openBrowser(String address) {
        try {
            new ProcessBuilder("cmd", "/c", "start", "", address).start();
            return true;
        } catch (Exception e) {
            return false;
        }
    }
}
