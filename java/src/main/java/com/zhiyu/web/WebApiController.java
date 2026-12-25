package com.zhiyu.web;

import com.zhiyu.Problem;
import com.zhiyu.ai.AiProxy;
import com.zhiyu.accounts.UserEnvs;
import com.zhiyu.gen.Generator;
import com.zhiyu.gen.Pipeline;
import com.zhiyu.store.Check;
import com.zhiyu.store.Json;
import com.zhiyu.store.Store;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Port of the remaining LocalHandler routes: workspace, profile, courses, points, migrate, backup, generation. */
@RestController
public class WebApiController {

    private static final long MIB = 1024 * 1024;
    private static final long BACKUP_LIMIT = 128 * MIB;
    private static final long SOURCE_LIMIT = 64 * MIB;

    private final UserEnvs envs;
    private final AiProxy ai;

    public WebApiController(UserEnvs envs, AiProxy ai) {
        this.envs = envs;
        this.ai = ai;
    }

    /**
     * 当前请求的数据层：账户模式下是登录者自己的 SQLite 文件，默认模式（上下文里没有 uid）
     * 由 {@link UserEnvs} 回落到单例 Store——这条回落就是“未开启账户体系时行为逐字节不变”的落点。
     * 以下全部调用点是机械替换而来，业务逻辑一行未动。
     */
    private Store store() {
        return envs.store();
    }

    /** 同上：任务线程挂在各自用户的库上。 */
    private Generator generator() {
        return envs.generator();
    }

    private void requireCourse(String courseId) {
        if (!store().courseExists(courseId)) {
            throw new Problem("课程不存在。", 404);
        }
    }

    @GetMapping("/api/workspace")
    public void workspace(HttpServletRequest request, HttpServletResponse response) throws IOException {
        // ?summary=1 只用于首屏；不带参数仍是全量形态（备份、迁移、对等验收都靠它）。其余参数忽略。
        boolean summary = "1".equals(request.getParameter("summary"));
        ApiController.write(response, request, summary ? store().workspaceSummary() : store().workspace());
    }

    /**
     * 资料原文按需取：返回该资料 pages（label + text）的一个切片，缺省分页参数即全量。
     * 响应带内容强 ETag 并支持 If-None-Match → 304，见 {@link ApiController#writeRevalidatable}。
     */
    @GetMapping("/api/courses/{id}/sources/{sid}/text")
    public void sourceText(@PathVariable("id") String id, @PathVariable("sid") String sid,
                           HttpServletRequest request, HttpServletResponse response) throws IOException {
        requireCourse(id);
        List<Object> pages = Json.decoded(store().sourcePagesJson(id, sid), new ArrayList<>());
        int from = nonNegativeInt(request, "from", 0);
        int count = nonNegativeInt(request, "count", pages.size());
        int begin = Math.min(from, pages.size());
        int end = Math.min(begin + count, pages.size());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", sid);
        out.put("total", pages.size());
        out.put("pages", new ArrayList<>(pages.subList(begin, end)));
        ApiController.writeRevalidatable(response, request, out);
    }

    /** 分页参数必须是非负整数（纯数字），否则 400 中文错误；缺省时用 fallback。 */
    private static int nonNegativeInt(HttpServletRequest request, String name, int fallback) {
        String raw = request.getParameter(name);
        if (raw == null) {
            return fallback;
        }
        if (raw.isEmpty() || raw.length() > 9) {
            throw new Problem("分页参数无效，from 与 count 需为非负整数。", 400);
        }
        int value = 0;
        for (int i = 0; i < raw.length(); i++) {
            char c = raw.charAt(i);
            if (c < '0' || c > '9') {
                throw new Problem("分页参数无效，from 与 count 需为非负整数。", 400);
            }
            value = value * 10 + (c - '0');
        }
        return value;
    }

    @PutMapping("/api/profile")
    public void profile(HttpServletRequest request, HttpServletResponse response) throws IOException {
        Map<String, Object> data = Req.jsonObject(request, MIB);
        ApiController.write(response, request, Map.of("name", store().setName(data.get("name"))));
    }

    @PostMapping("/api/courses")
    public void createCourse(HttpServletRequest request, HttpServletResponse response) throws IOException {
        ApiController.write(response, request, store().createCourse(Req.jsonObject(request, MIB)));
    }

    @PatchMapping("/api/courses/{id}")
    public void updateCourse(@PathVariable("id") String id, HttpServletRequest request,
                             HttpServletResponse response) throws IOException {
        requireCourse(id);
        ApiController.write(response, request, store().updateCourse(id, Req.jsonObject(request, MIB)));
    }

    @DeleteMapping("/api/courses/{id}")
    public void deleteCourse(@PathVariable("id") String id, HttpServletRequest request,
                             HttpServletResponse response) throws IOException {
        if (!store().deleteCourse(id)) {
            throw new Problem("课程不存在。", 404);
        }
        ApiController.write(response, request, Map.of("ok", true));
    }

    @PostMapping("/api/courses/{id}/sources")
    public void addSource(@PathVariable("id") String id, HttpServletRequest request,
                          HttpServletResponse response) throws IOException {
        requireCourse(id);
        ApiController.write(response, request, store().addSource(id, Req.jsonObject(request, SOURCE_LIMIT)));
    }

    @PostMapping("/api/courses/{id}/review")
    public void review(@PathVariable("id") String id, HttpServletRequest request,
                       HttpServletResponse response) throws IOException {
        requireCourse(id);
        ApiController.write(response, request, store().recordReview(id, Req.jsonObject(request, MIB)));
    }

    @PostMapping("/api/fragments")
    public void addFragment(HttpServletRequest request, HttpServletResponse response) throws IOException {
        ApiController.write(response, request, store().addFragment(Req.jsonObject(request, MIB)));
    }

    @PatchMapping("/api/fragments/{id}")
    public void updateFragment(@PathVariable("id") String id, HttpServletRequest request,
                               HttpServletResponse response) throws IOException {
        ApiController.write(response, request, store().updateFragment(id, Req.jsonObject(request, MIB)));
    }

    @PostMapping("/api/fragments/{id}/selftest")
    public void selftestFragment(@PathVariable("id") String id, HttpServletRequest request,
                                 HttpServletResponse response) throws IOException {
        Map<String, Object> body = Req.jsonObject(request, MIB);
        Object ok = body.get("ok");
        if (!(ok instanceof Boolean)) {
            throw new Problem("请回答 ok（true 或 false）。", 400);
        }
        ApiController.write(response, request, store().selftestFragment(id, (Boolean) ok));
    }

    @DeleteMapping("/api/fragments/{id}")
    public void deleteFragment(@PathVariable("id") String id, HttpServletRequest request,
                               HttpServletResponse response) throws IOException {
        if (!store().deleteFragment(id)) {
            throw new Problem("碎片不存在。", 404);
        }
        ApiController.write(response, request, Map.of("ok", true));
    }

    @PostMapping("/api/threads")
    public void createThread(HttpServletRequest request, HttpServletResponse response) throws IOException {
        ApiController.write(response, request, store().createThread(Req.jsonObject(request, MIB)));
    }

    @PatchMapping("/api/threads/{id}")
    public void updateThread(@PathVariable("id") String id, HttpServletRequest request,
                             HttpServletResponse response) throws IOException {
        ApiController.write(response, request, store().updateThread(id, Req.jsonObject(request, MIB)));
    }

    @PostMapping("/api/points/{id}/schedule")
    public void schedulePoint(@PathVariable("id") String id, HttpServletRequest request,
                              HttpServletResponse response) throws IOException {
        Map<String, Object> body = Req.jsonObject(request, MIB);
        store().schedulePoint(id, String.valueOf(body.getOrDefault("day", "")));
        ApiController.write(response, request, Map.of("ok", true));
    }

    @PostMapping("/api/threads/{id}/debates")
    public void addDebate(@PathVariable("id") String id, HttpServletRequest request,
                          HttpServletResponse response) throws IOException {
        Map<String, Object> body = Req.jsonObject(request, MIB);
        ApiController.write(response, request,
                store().addDebate(id, body.get("rounds"), body.get("outcome"), body.get("boosts")));
    }

    /** 辩论回合的模型增强候选：默认关由前端控制，这里只做守门与形状校验。 */
    @PostMapping("/api/threads/{id}/boost")
    public void boost(@PathVariable("id") String id, HttpServletRequest request,
                      HttpServletResponse response) throws IOException {
        if (!store().threadExists(id)) {
            throw new Problem("线索不存在。", 404);
        }
        Map<String, Object> body = Req.jsonObject(request, MIB);
        if (!(body.get("round") instanceof Map<?, ?> round)) {
            throw new Problem("缺少回合材料。");
        }
        String kind = Check.text(round.get("kind"), 20, "回合类型无效。");
        String quote = Check.text(round.get("quote"), 800, "引文过长（最多 800 字）。");
        String claim = Check.text(round.get("claim"), 200, "主张过长（最多 200 字）。");
        if (!ApiController.AI_SLOTS.tryAcquire()) {
            throw new Problem("当前任务较多，请稍后再试。", 429);
        }
        String text;
        try {
            text = String.valueOf(ai.complete(Map.of(
                    "system", BOOST_SYSTEM,
                    "prompt", Json.dumps(Map.of("kind", kind, "quote", quote, "claim", claim))))
                    .getOrDefault("text", ""));
        } catch (Problem problem) {
            if (problem.status == 503) {
                throw problem; // 未配置模型必须明说，不伪装成候选不可用
            }
            ApiController.write(response, request, Map.of("fallback", true));
            return;
        } finally {
            ApiController.AI_SLOTS.release();
        }
        Map<String, Object> turn = parseTurn(text);
        ApiController.write(response, request, turn == null ? Map.of("fallback", true) : turn);
    }

    private static final String BOOST_SYSTEM = """
            你是航海学院期末考场上盘踞讲台的深海检察官利维坦，只用中文说话。
            只输出一个 JSON 对象，不要解释、不要代码围栏。
            语气：中二但克制的检察官，不用网络梗。字段：question（针对引文向主张发难的质询，不超过120字）、taunt（一句开场台词，不超过40字）、keywords（不超过3个、每个不超过6字的关键词数组）。""";

    /** 严格形状校验：任一字段不合规返回 null，由调用方回退本地模板。 */
    private static Map<String, Object> parseTurn(String raw) {
        int open = raw.indexOf('{');
        int close = raw.lastIndexOf('}');
        if (open < 0 || close <= open) {
            return null;
        }
        if (!(Json.decoded(raw.substring(open, close + 1), Map.of()) instanceof Map<?, ?> map) || map.isEmpty()) {
            return null;
        }
        Object q = map.get("question");
        Object t = map.get("taunt");
        Object k = map.get("keywords");
        if (!(q instanceof String question) || !(t instanceof String taunt) || !(k instanceof List<?> keywords)) {
            return null;
        }
        question = question.trim();
        taunt = taunt.trim();
        if (question.isEmpty() || question.length() > 120 || taunt.isEmpty() || taunt.length() > 40
                || keywords.size() > 3) {
            return null;
        }
        List<Object> words = new ArrayList<>();
        for (Object word : keywords) {
            if (!(word instanceof String s)) {
                return null;
            }
            s = s.trim();
            if (s.isEmpty() || s.length() > 6 || !s.matches("[\\u4e00-\\u9fffA-Za-z0-9·]+")) {
                return null;
            }
            words.add(s);
        }
        Map<String, Object> turn = new LinkedHashMap<>();
        turn.put("question", question);
        turn.put("taunt", taunt);
        turn.put("keywords", words);
        return turn;
    }

    @DeleteMapping("/api/threads/{id}")
    public void deleteThread(@PathVariable("id") String id, HttpServletRequest request,
                             HttpServletResponse response) throws IOException {
        if (!store().deleteThread(id)) {
            throw new Problem("线索不存在。", 404);
        }
        ApiController.write(response, request, Map.of("ok", true));
    }

    @PatchMapping("/api/points/{id}")
    public void patchPoint(@PathVariable("id") String id, HttpServletRequest request,
                           HttpServletResponse response) throws IOException {
        ApiController.write(response, request, store().updatePoint(id, Req.jsonObject(request, MIB)));
    }

    @PostMapping("/api/migrate")
    public void migrate(HttpServletRequest request, HttpServletResponse response) throws IOException {
        Object data = Req.jsonValue(request, BACKUP_LIMIT);
        if (store().hasCourses()) {
            throw new Problem("服务端已有课程，无需再迁移。", 409);
        }
        if (!(data instanceof Map)) {
            throw new Problem("文件内容不完整或格式有误。");
        }
        @SuppressWarnings("unchecked")
        Map<String, Object> payload = (Map<String, Object>) data;
        ApiController.write(response, request, store().migrateV1(payload));
    }

    @GetMapping("/api/backup")
    public void backup(HttpServletRequest request, HttpServletResponse response) throws IOException {
        ApiController.write(response, request, store().exportBackup());
    }

    @PostMapping("/api/backup/import")
    public void importBackup(HttpServletRequest request, HttpServletResponse response) throws IOException {
        ApiController.write(response, request, store().importBackup(Req.jsonObject(request, BACKUP_LIMIT)));
    }

    @PostMapping("/api/courses/{id}/generate")
    public void generate(@PathVariable("id") String id, HttpServletRequest request,
                         HttpServletResponse response) throws IOException {
        requireCourse(id);
        Map<String, Object> body = Req.jsonObject(request, MIB);
        try {
            ApiController.write(response, request, generator().createJob(id));
        } catch (Pipeline.ModelUnavailable unavailable) {
            throw new Problem(unavailable.getMessage(), 503);
        }
    }

    @GetMapping("/api/courses/{id}/generation")
    public void generation(@PathVariable("id") String id, HttpServletRequest request,
                           HttpServletResponse response) throws IOException {
        requireCourse(id);
        ApiController.write(response, request, generator().stateForCourse(id));
    }

    @PostMapping("/api/generation/{jobId}/cancel")
    public void cancel(@PathVariable("jobId") String jobId, HttpServletRequest request,
                       HttpServletResponse response) throws IOException {
        Req.jsonObject(request, MIB);
        Map<String, Object> state = generator().cancel(jobId);
        if (state == null) {
            throw new Problem("生成任务不存在。", 404);
        }
        ApiController.write(response, request, state);
    }

    @PostMapping("/api/courses/{id}/generation/rollback")
    public void rollback(@PathVariable("id") String id, HttpServletRequest request,
                         HttpServletResponse response) throws IOException {
        requireCourse(id);
        Req.jsonObject(request, MIB);
        ApiController.write(response, request, store().restoreAiVersion(id));
    }

    /** Expose the provider seam for integration tests (mirrors python test monkeypatching). */
    public Generator generatorForTest() {
        return generator();
    }

    public List<String> courseIdsForTest() {
        return store().listCourseIds();
    }
}
