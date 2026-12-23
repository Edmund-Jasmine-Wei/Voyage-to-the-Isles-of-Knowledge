package com.zhiyu.web;

import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.boot.web.servlet.error.ErrorController;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;

/**
 * Container-level failures (malformed request, rejected URI) still answer with
 * the python send_error body: {"error": "请求格式或方法不受支持。"} at the
 * original status.
 */
@RestController
public class ZhiyuErrorController implements ErrorController {

    @RequestMapping("/error")
    public void error(HttpServletRequest request, HttpServletResponse response) throws IOException {
        Object status = request.getAttribute(RequestDispatcher.ERROR_STATUS_CODE);
        int code = status instanceof Integer value ? value : 400;
        GuardFilter.writeJson(request, response, code, "请求格式或方法不受支持。");
    }
}
