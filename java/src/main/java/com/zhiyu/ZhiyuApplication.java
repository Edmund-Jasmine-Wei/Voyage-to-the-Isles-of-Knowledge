package com.zhiyu;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.web.server.WebServerException;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.core.env.Environment;

import java.util.List;

/** 知屿的本机服务（Java）。等价于 python server.py 的 main + serve。 */
@SpringBootApplication
public class ZhiyuApplication {

    @Bean
    public ZhiyuConfig zhiyuConfig() {
        return new ZhiyuConfig();
    }

    public static void main(String[] args) throws Exception {
        boolean open = List.of(args).contains("--open");
        ConfigurableApplicationContext context;
        try {
            context = new SpringApplication(ZhiyuApplication.class).run(args);
        } catch (WebServerException error) {
            System.out.println("端口不可用，可能已启动。请检查端口号或使用 --port 8766。");
            System.exit(2);
            return;
        }
        Environment environment = context.getEnvironment();
        int port = Integer.parseInt(environment.getProperty("local.server.port", "8765"));
        String address = "http://127.0.0.1:" + port + "/";
        System.out.println("知屿已启动  " + address);
        System.out.println("使用期间请保留此窗口。按 Ctrl+C 退出。");
        if (open) {
            try {
                new ProcessBuilder("cmd", "/c", "start", "", address).inheritIO().start();
            } catch (Exception error) {
                System.out.println("请复制上方地址，在浏览器中打开。");
            }
        }
        Thread.currentThread().join();
    }
}
