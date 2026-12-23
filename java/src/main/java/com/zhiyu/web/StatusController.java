package com.zhiyu.web;

import com.zhiyu.PyJson;
import com.zhiyu.ZhiyuConfig;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

@RestController
public class StatusController {

    private final ZhiyuConfig config;

    public StatusController(ZhiyuConfig config) {
        this.config = config;
    }

    @GetMapping("/api/status")
    public void status(HttpServletRequest request, HttpServletResponse response) throws IOException {
        response.setStatus(200);
        response.setContentType("application/json; charset=utf-8");
        byte[] body = PyJson.dumps(config.status()).getBytes(StandardCharsets.UTF_8);
        response.setHeader("Content-Length", String.valueOf(body.length));
        if (!"HEAD".equalsIgnoreCase(request.getMethod())) {
            response.getOutputStream().write(body);
        }
    }
}
