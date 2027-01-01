package com.zhiyu.web;

import com.zhiyu.Problem;
import com.zhiyu.ai.AiProxy;
import com.zhiyu.accounts.Current;
import com.zhiyu.accounts.UserEnvs;
import com.zhiyu.gen.Generator;
import com.zhiyu.gen.Pipeline;
import com.zhiyu.store.Check;
import com.zhiyu.store.Json;
import com.zhiyu.store.Store;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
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

    private static final java.util.logging.Logger LOG =
            java.util.logging.Logger.getLogger(WebApiController.class.getName());
    private static final long DEFAULT_QUOTA_MB = 64;

    private final UserEnvs envs;
    private final AiProxy ai;
    private final long quotaMb;

    public WebApiController(UserEnvs envs, AiProxy ai,
                            @Value("${zhiyu.user-quota-mb:64}") String quotaMb) {
        this.envs = envs;
        this.ai = ai;
        this.quotaMb = parseQuotaMb(quotaMb);
    }

    /**
     * 宽松解析配额配置，对齐本项目自定义 env 数字键的既有先例（Mailer.parsePort）：
     * 占位符默认值只在变量缺省时生效，systemd 里 {@code Environment=ZHIYU_USER_QUOTA_MB=}
     * 这种手滑会让属性解析成空串——严格绑到 long 会让整个 context 起不来，连默认模式都躺平。
     * 空/非法一律回退默认 64 并告警；0 或负数 = 不限；不把原值写进日志。
     */
    static long parseQuotaMb(String raw) {
        if (raw == null || raw.isBlank()) {
            LOG.warning("zhiyu.user-quota-mb 为空，已按默认 64MB 处理。");
            return DEFAULT_QUOTA_MB;
        }
        try {
            return Long.parseLong(raw.trim());
        } catch (NumberFormatException e) {
            LOG.warning("zhiyu.user-quota-mb 不是合法数字，已按默认 64MB 处理。");
            return DEFAULT_QUOTA_MB;
        }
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

    /**
     * 离线补传去重头 X-Op-Id（openspec offline-mode，design D6）：客户端为每条写操作生成的
     * uuid，服务端在 {@link Store#dedupRun} 里查 op_ledger 回放。形状不合法（含超长）一律
     * 按【未携带】处理走旧语义——去重是渐进增强，不该让怪头把正常请求打成 400。
     */
    static String opId(HttpServletRequest request) {
        String raw = request.getHeader("X-Op-Id");
        if (raw == null) {
            return "";
        }
        raw = raw.trim();
        return raw.matches("[a-zA-Z0-9_-]{1,96}") ? raw : "";
    }

    /**
     * 每用户存储配额（openspec user-storage-quota）：只挂在能把库显著写大的门上——
     * 新增资料、导入备份、迁移导入三个写入口，外加生成管线启动（管线在后台线程把模型输出
     * 落进 cache_entries/generation_steps，那里没有 Current 上下文、事后无法记账，只能拦在
     * 启动时；已开跑的任务放完，量受资料条数约束）。检查必须赶在读请求体之前——超限的意图
     * 不该先让人把 128MB 传上来。
     *
     * <p>{@code Current.uid()==null} 就是本机默认模式（AuthFilter 从不写上下文），直接放行，
     * 这是“默认模式行为逐字节不变”的落点；quotaMb<=0 视为不限。读、导出、删除、小编辑
     * 一律不调这个方法，用户永远能瘦身（{@link UserEnvs#usedBytes} 用逻辑口径，删完即回落）。
     * 文案不提路径等内部信息；容量数字按 honest-polish 例外报出（已用/上限 MB，向下取整），
     * 因为"满没满、该删多少"正是用户下一步行动的依据。
     *
     * <p>两条已知且接受的边界（deploy.md 落地时须原样记录）：
     * ① 软上限——“检查-后-受理”存在 TOCTOU，并发突发的大导入可短时超出配额，幅度至多
     * “单请求体帽 × 并发线程数”，绝对上限由请求体帽兜着，做跨请求预占不划算；
     * ② 小写端点不受配额门（threads/fragments/review 等），蓄意者可长期刷过去——其中最大的一扇
     * debates 曾因 rounds 字段零校验、单请求净落盘近 1MB，已在账户模式加 32KB 字节帽
     * （{@link #capDebateRounds}）；其余端点单次可写量实测受字段帽限制在约 100KB 内
     * （成员 200×why500、碎片 note4000+quote8000、复习 answer4096）。
     */
    private void checkQuota() {
        String uid = Current.uid();
        if (uid == null || quotaMb <= 0) {
            return;
        }
        long used = envs.usedBytes(uid);
        if (used > quotaMb * MIB) {
            // honest-polish D5：403 报出数字，用户知道该删什么量级的东西。取整一律向下——
            // 宁可少报已用，不四舍五入虚报（数字只会让焦虑提前，不会平反）。
            throw new Problem("账户存储空间已满，已用 " + (used / MIB) + " MB / 上限 " + quotaMb
                    + " MB，请先删除不需要的课程或资料后重试。", 403);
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

    /**
     * 考点学习内容按需取：返回该考点的 questions 与 flashcards，字段与全量形态逐一对
     * （lazy-study-content）；摘要形态不再下发这两列，练习侧进题面前从这里补齐。
     * 与原文路由同规格：强 ETag + If-None-Match → 304，见 {@link ApiController#writeRevalidatable}。
     */
    @GetMapping("/api/courses/{id}/points/{pid}/study")
    public void pointStudy(@PathVariable("id") String id, @PathVariable("pid") String pid,
                           HttpServletRequest request, HttpServletResponse response) throws IOException {
        requireCourse(id);
        ApiController.writeRevalidatable(response, request, store().pointStudyJson(id, pid));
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
        String opId = opId(request);
        ApiController.write(response, request, store().dedupRun(opId, "PUT /api/profile",
                () -> Map.of("name", store().setName(data.get("name")))));
    }

    @PostMapping("/api/courses")
    public void createCourse(HttpServletRequest request, HttpServletResponse response) throws IOException {
        Map<String, Object> data = Req.jsonObject(request, MIB);
        String opId = opId(request);
        ApiController.write(response, request, store().dedupRun(opId, "POST /api/courses",
                () -> store().createCourse(data)));
    }

    @PatchMapping("/api/courses/{id}")
    public void updateCourse(@PathVariable("id") String id, HttpServletRequest request,
                             HttpServletResponse response) throws IOException {
        requireCourse(id);
        Map<String, Object> data = Req.jsonObject(request, MIB);
        String opId = opId(request);
        ApiController.write(response, request, store().dedupRun(opId, "PATCH /api/courses/{id}",
                () -> store().updateCourse(id, data)));
    }

    @DeleteMapping("/api/courses/{id}")
    public void deleteCourse(@PathVariable("id") String id, HttpServletRequest request,
                             HttpServletResponse response) throws IOException {
        String opId = opId(request);
        ApiController.write(response, request, store().dedupRun(opId, "DELETE /api/courses/{id}", () -> {
            if (!store().deleteCourse(id)) {
                throw new Problem("课程不存在。", 404);
            }
            return Map.of("ok", true);
        }));
    }

    @PostMapping("/api/courses/{id}/sources")
    public void addSource(@PathVariable("id") String id, HttpServletRequest request,
                          HttpServletResponse response) throws IOException {
        checkQuota();
        requireCourse(id);
        ApiController.write(response, request, store().addSource(id, Req.jsonObject(request, SOURCE_LIMIT)));
    }

    @PostMapping("/api/courses/{id}/review")
    public void review(@PathVariable("id") String id, HttpServletRequest request,
                       HttpServletResponse response) throws IOException {
        requireCourse(id);
        Map<String, Object> body = Req.jsonObject(request, MIB);
        String opId = opId(request);
        // 离线补传去重（D6）：同一 X-Op-Id 重放不再动 tries/streak/排期，只回放首次响应。
        ApiController.write(response, request, store().dedupRun(opId, "POST /api/courses/{id}/review",
                () -> store().recordReview(id, body)));
    }

    @PostMapping("/api/fragments")
    public void addFragment(HttpServletRequest request, HttpServletResponse response) throws IOException {
        Map<String, Object> body = Req.jsonObject(request, MIB);
        String opId = opId(request);
        ApiController.write(response, request, store().dedupRun(opId, "POST /api/fragments",
                () -> store().addFragment(body)));
    }

    @PatchMapping("/api/fragments/{id}")
    public void updateFragment(@PathVariable("id") String id, HttpServletRequest request,
                               HttpServletResponse response) throws IOException {
        Map<String, Object> body = Req.jsonObject(request, MIB);
        String opId = opId(request);
        ApiController.write(response, request, store().dedupRun(opId, "PATCH /api/fragments/{id}",
                () -> store().updateFragment(id, body)));
    }

    @PostMapping("/api/fragments/{id}/selftest")
    public void selftestFragment(@PathVariable("id") String id, HttpServletRequest request,
                                 HttpServletResponse response) throws IOException {
        Map<String, Object> body = Req.jsonObject(request, MIB);
        Object ok = body.get("ok");
        if (!(ok instanceof Boolean)) {
            throw new Problem("请回答 ok（true 或 false）。", 400);
        }
        boolean value = (Boolean) ok;
        String opId = opId(request);
        ApiController.write(response, request, store().dedupRun(opId, "POST /api/fragments/{id}/selftest",
                () -> store().selftestFragment(id, value)));
    }

    @DeleteMapping("/api/fragments/{id}")
    public void deleteFragment(@PathVariable("id") String id, HttpServletRequest request,
                               HttpServletResponse response) throws IOException {
        String opId = opId(request);
        ApiController.write(response, request, store().dedupRun(opId, "DELETE /api/fragments/{id}", () -> {
            if (!store().deleteFragment(id)) {
                throw new Problem("碎片不存在。", 404);
            }
            return Map.of("ok", true);
        }));
    }

    @PostMapping("/api/threads")
    public void createThread(HttpServletRequest request, HttpServletResponse response) throws IOException {
        Map<String, Object> body = Req.jsonObject(request, MIB);
        String opId = opId(request);
        ApiController.write(response, request, store().dedupRun(opId, "POST /api/threads",
                () -> store().createThread(body)));
    }

    @PatchMapping("/api/threads/{id}")
    public void updateThread(@PathVariable("id") String id, HttpServletRequest request,
                             HttpServletResponse response) throws IOException {
        Map<String, Object> body = Req.jsonObject(request, MIB);
        String opId = opId(request);
        // base.updated 乐观护栏在 Store.updateThread 内实现（409 失败不入台账，可原 opId 改后重放）。
        ApiController.write(response, request, store().dedupRun(opId, "PATCH /api/threads/{id}",
                () -> store().updateThread(id, body)));
    }

    @PostMapping("/api/points/{id}/schedule")
    public void schedulePoint(@PathVariable("id") String id, HttpServletRequest request,
                              HttpServletResponse response) throws IOException {
        Map<String, Object> body = Req.jsonObject(request, MIB);
        String day = String.valueOf(body.getOrDefault("day", ""));
        String opId = opId(request);
        ApiController.write(response, request, store().dedupRun(opId, "POST /api/points/{id}/schedule", () -> {
            store().schedulePoint(id, day);
            return Map.of("ok", true);
        }));
    }

    @PostMapping("/api/threads/{id}/debates")
    public void addDebate(@PathVariable("id") String id, HttpServletRequest request,
                          HttpServletResponse response) throws IOException {
        Map<String, Object> body = Req.jsonObject(request, MIB);
        capDebateRounds(body.get("rounds"));
        String opId = opId(request);
        ApiController.write(response, request, store().dedupRun(opId, "POST /api/threads/{id}/debates",
                () -> store().addDebate(id, body.get("rounds"), body.get("outcome"), body.get("boosts"))));
    }

    /**
     * 答辩回合是任意 Map 原样入库（Store 只数个数不查字段），不设帽时单请求能把 1MB 请求体
     * 几乎全额净落盘，六十几击就击穿配额，让三入口的大写入检查形同虚设。32KB 的帽按既有
     * 字段帽口径放足余量（引文 800、主张 200、至多 8 回合；前端每回合只记 kind/ok/hits/total/hint）。
     * 只在账户模式生效——默认模式逐字节放行；备份导入带的旧 rounds 不在此复查（那条路有配额门兜底）。
     */
    private static void capDebateRounds(Object rounds) {
        if (Current.uid() == null) {
            return;
        }
        if (Json.dumps(rounds).length() > 32 * 1024) {
            throw new Problem("答辩记录过长，请精简后再试。", 400);
        }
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
        String opId = opId(request);
        ApiController.write(response, request, store().dedupRun(opId, "DELETE /api/threads/{id}", () -> {
            if (!store().deleteThread(id)) {
                throw new Problem("线索不存在。", 404);
            }
            return Map.of("ok", true);
        }));
    }

    @PatchMapping("/api/points/{id}")
    public void patchPoint(@PathVariable("id") String id, HttpServletRequest request,
                           HttpServletResponse response) throws IOException {
        Map<String, Object> body = Req.jsonObject(request, MIB);
        String opId = opId(request);
        ApiController.write(response, request, store().dedupRun(opId, "PATCH /api/points/{id}",
                () -> store().updatePoint(id, body)));
    }

    @PostMapping("/api/migrate")
    public void migrate(HttpServletRequest request, HttpServletResponse response) throws IOException {
        // 检查必须在读体之前：这扇门的全部意义就是别让超限者先把 128MB 传上来。
        // 默认模式 checkQuota 直通，报错次序（解析失败 400 → 已有课程 409）逐字节不变；
        // 账户模式超限回 403——对既超限又有课程的账户，“存储空间已满”比“无需再迁移”更可行动。
        checkQuota();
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
        // 备份体上限 128MB，是三入口里最大的一扇写门（zhiyu-course v1 / zhiyu-backup v1 / v2
        // 三种形态都在 Store.importBackup 方法体内部分发），配额检查必须赶在读体之前。
        checkQuota();
        ApiController.write(response, request, store().importBackup(Req.jsonObject(request, BACKUP_LIMIT)));
    }

    @PostMapping("/api/courses/{id}/generate")
    public void generate(@PathVariable("id") String id, HttpServletRequest request,
                         HttpServletResponse response) throws IOException {
        // 生成管线由后台线程向 cache_entries/generation_steps 写模型任意长文本，那头上没有
        // Current 上下文、无法记账，只能拦在启动处：超限账户不再获准开启新管线。
        checkQuota();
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
        Map<String, Object> state = generator().stateForCourse(id);
        ApiMessages.localizeJobState(request, state);
        ApiController.write(response, request, state);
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
