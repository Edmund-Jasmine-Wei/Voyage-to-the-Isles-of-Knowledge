package com.zhiyu.web;

import com.zhiyu.Problem;
import com.zhiyu.accounts.Accounts;
import com.zhiyu.accounts.Current;
import com.zhiyu.accounts.Mailer;
import com.zhiyu.accounts.UserEnvs;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.lang.management.ManagementFactory;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

/**
 * 管理后台（仅账户模式且已登录管理员可用）：概览与账户管理。
 * 管理接口全部位于 /api/admin/*，会先经过 AuthFilter 的会话门，再由本类校验管理员身份。
 */
@RestController
public class AdminController {

    private static final long ACTION_BODY_LIMIT = 8 * 1024;

    private final Accounts accounts;
    private final UserEnvs envs;
    private final Mailer mailer;
    private final boolean openRegistration;

    public AdminController(Accounts accounts, UserEnvs envs, Mailer mailer,
                           @Value("${zhiyu.open-registration:}") String openRegistration) {
        this.accounts = accounts;
        this.envs = envs;
        this.mailer = mailer;
        this.openRegistration = Accounts.openRegistration(openRegistration);
    }

    @GetMapping("/api/admin/overview")
    public void overview(HttpServletRequest request, HttpServletResponse response) throws IOException {
        String self = requireAdmin();
        List<Accounts.AccountInfo> rows = accounts.listUsers();
        List<Map<String, Object>> users = new ArrayList<>();
        long totalStorage = 0;
        long totalSessions = 0;
        int admins = 0;
        int disabled = 0;
        for (Accounts.AccountInfo row : rows) {
            long storage = directoryBytes(envs.dbFor(row.id()).getParent());
            totalStorage += storage;
            totalSessions += row.sessions();
            if (row.disabled()) {
                disabled++;
            } else if ("admin".equals(row.role())) {
                admins++;
            }
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", row.id());
            item.put("name", row.name());
            item.put("email", row.email());
            item.put("created", row.created());
            item.put("role", row.role());
            item.put("disabled", row.disabled());
            item.put("sessions", row.sessions());
            item.put("storage", storage);
            item.put("self", row.id().equals(self));
            users.add(item);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("registration", openRegistration);
        out.put("mail", mailer.enabled());
        out.put("accounts", rows.size());
        out.put("admins", admins);
        out.put("disabled", disabled);
        out.put("activeSessions", totalSessions);
        out.put("storage", totalStorage);
        out.put("accountsDb", fileBytes(accounts.getPath()));
        out.put("uptimeSeconds", ManagementFactory.getRuntimeMXBean().getUptime() / 1000);
        out.put("serverTime", LocalDateTime.now().withNano(0).toString());
        out.put("users", users);
        ApiController.write(response, request, out);
    }

    @PostMapping("/api/admin/users/{id}/disable")
    public void disable(@PathVariable("id") String id, HttpServletRequest request,
                        HttpServletResponse response) throws IOException {
        String self = requireAdmin();
        Map<String, Object> body = Req.jsonObject(request, ACTION_BODY_LIMIT);
        Object raw = body.get("disabled");
        if (!(raw instanceof Boolean disabled)) {
            throw new Problem("缺少 disabled 参数。", 400);
        }
        if (disabled && self.equals(id)) {
            throw new Problem("不能停用当前登录的管理员账号。", 400);
        }
        accounts.setDisabled(id, disabled);
        ApiController.write(response, request, Map.of("ok", true, "disabled", disabled));
    }

    @PostMapping("/api/admin/users/{id}/role")
    public void role(@PathVariable("id") String id, HttpServletRequest request,
                     HttpServletResponse response) throws IOException {
        String self = requireAdmin();
        Map<String, Object> body = Req.jsonObject(request, ACTION_BODY_LIMIT);
        Object raw = body.get("admin");
        if (!(raw instanceof Boolean admin)) {
            throw new Problem("缺少 admin 参数。", 400);
        }
        if (!admin && self.equals(id)) {
            throw new Problem("不能取消当前登录账号的管理员身份。", 400);
        }
        accounts.setRole(id, admin);
        ApiController.write(response, request, Map.of("ok", true, "admin", admin));
    }

    @PostMapping("/api/admin/users/{id}/logout")
    public void logout(@PathVariable("id") String id, HttpServletRequest request,
                       HttpServletResponse response) throws IOException {
        requireAdmin();
        accounts.revokeAllSessions(id);
        ApiController.write(response, request, Map.of("ok", true));
    }

    /** 所有管理接口的共同入口：账户模式 + 已登录 + 当前账户是未停用的管理员。 */
    private String requireAdmin() {
        if (!openRegistration) {
            throw new Problem("管理后台仅在账户模式下开放。", 403);
        }
        String uid = Current.uid();
        if (uid == null) {
            throw new Problem("请先登录。", 401);
        }
        if (!accounts.isAdmin(uid)) {
            throw new Problem("需要管理员权限。", 403);
        }
        return uid;
    }

    private static long directoryBytes(Path dir) {
        if (dir == null || !Files.isDirectory(dir)) {
            return 0;
        }
        try (Stream<Path> files = Files.walk(dir)) {
            return files.filter(Files::isRegularFile).mapToLong(AdminController::fileBytes).sum();
        } catch (IOException ignored) {
            return 0;
        }
    }

    private static long fileBytes(Path file) {
        try {
            return file != null && Files.isRegularFile(file) ? Files.size(file) : 0;
        } catch (IOException ignored) {
            return 0;
        }
    }
}
