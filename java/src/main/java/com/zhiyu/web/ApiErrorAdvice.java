package com.zhiyu.web;

import com.zhiyu.Problem;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

import java.io.IOException;

/** Mirrors LocalHandler.dispatch()'s exception ladder: Problem -> ValueError -> Exception. */
@RestControllerAdvice
public class ApiErrorAdvice {

    @ExceptionHandler(Problem.class)
    public void problem(HttpServletRequest request, HttpServletResponse response, Problem problem) throws IOException {
        GuardFilter.writeJson(request, response, problem.status, problem.getMessage());
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public void unreadable(HttpServletRequest request, HttpServletResponse response, Exception error) throws IOException {
        GuardFilter.writeJson(request, response, 400, "请求格式不正确，请检查文件名或 JSON 内容。");
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public void tooLarge(HttpServletRequest request, HttpServletResponse response, Exception error) throws IOException {
        GuardFilter.writeJson(request, response, 413, "本次提交不能超过可用上限。");
    }

    @ExceptionHandler(Exception.class)
    public void unexpected(HttpServletRequest request, HttpServletResponse response, Exception error) throws IOException {
        // Never echo internals or request payloads; the sentence stays version-neutral
        // (honest-polish D5): cloud users must not be pointed at a "本机服务".
        GuardFilter.writeJson(request, response, 500, "服务处理失败，请稍后重试。");
    }
}
