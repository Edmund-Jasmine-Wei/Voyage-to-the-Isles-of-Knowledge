package com.zhiyu.gen;

import com.zhiyu.Problem;
import com.zhiyu.ZhiyuConfig;
import com.zhiyu.ai.AiProxy;
import com.zhiyu.store.Json;
import com.zhiyu.store.Store;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Port of generator.py's Generator: resumable background jobs with per-step
 * caching, validation and version snapshots. Provider is injectable so tests
 * never touch the network.
 */
public class Generator {

    /** Functional seam used by tests and by the AiProxy-backed production provider. */
    public interface Provider {
        String complete(String system, String prompt) throws Exception;
    }

    private final Store store;
    private volatile Provider provider;
    private volatile String model;
    private volatile boolean enabled;
    private final Map<String, Thread> threads = new ConcurrentHashMap<>();

    public Generator(Store store, Provider provider) {
        this(store, provider, "custom", provider != null);
    }

    public Generator(Store store, Provider provider, String model, boolean enabled) {
        this.store = store;
        this.provider = provider;
        this.model = model == null || model.isBlank() ? "custom" : model.trim();
        this.enabled = enabled && provider != null;
    }

    public Generator(Store store, AiProxy ai, ZhiyuConfig config) {
        this.store = store;
        this.model = (config.model == null || config.model.isBlank()) ? "custom" : config.model;
        this.enabled = config.enabled;
        this.provider = ai == null ? null : (system, prompt) -> {
            Map<String, Object> request = new LinkedHashMap<>();
            request.put("system", system);
            request.put("prompt", prompt);
            Object text = ai.complete(request).get("text");
            return text == null ? "" : text.toString();
        };
    }

    /** Test seam, mirroring python suites that replace service.generator.provider. */
    public void setProvider(Provider provider) {
        this.provider = provider;
    }

    public void setEnabled(boolean enabled) {
        this.enabled = enabled;
    }

    public void setModel(String model) {
        this.model = model == null || model.isBlank() ? "custom" : model.trim();
    }

    // ------------------------------------------------------------- model call

    private String call(String system, String prompt) {
        if (!enabled || provider == null) {
            throw new Pipeline.FatalModelError(Pipeline.NOT_MODEL);
        }
        String text;
        try {
            text = provider.complete(system, prompt);
        } catch (Problem problem) {
            String message = problem.getMessage() == null || problem.getMessage().isEmpty()
                    ? "模型调用失败。" : problem.getMessage();
            if (problem.fatal) {
                throw new Pipeline.FatalModelError(message);
            }
            throw new Pipeline.ModelCallError(message);
        } catch (Exception exception) {
            String message = exception.getMessage() == null || exception.getMessage().isEmpty()
                    ? "模型调用失败。" : exception.getMessage();
            throw new Pipeline.ModelCallError(message);
        }
        if (text == null || text.isBlank()) {
            throw new Pipeline.ModelCallError("模型没有返回有效内容。");
        }
        return text;
    }

    // ------------------------------------------------------------- context

    private static final class Ctx {
        Map<String, Object> course;
        List<Map<String, Object>> chunks = new ArrayList<>();
        Map<String, Map<String, Object>> chunksById = new LinkedHashMap<>();
        String contentHash;
        Pipeline.CourseIndex index;
        Map<String, Object> outline;
    }

    @SuppressWarnings("unchecked")
    private Ctx context(Map<String, Object> course) {
        Ctx ctx = new Ctx();
        ctx.course = course;
        for (Map<String, Object> src : (List<Map<String, Object>>) course.get("sources")) {
            ctx.chunks.addAll(Pipeline.chunkPages((String) src.get("id"),
                    (List<Map<String, Object>>) src.get("pages")));
        }
        for (Map<String, Object> chunk : ctx.chunks) {
            ctx.chunksById.put((String) chunk.get("chunk_id"), chunk);
        }
        ctx.contentHash = Pipeline.contentHash((List<Map<String, Object>>) course.get("sources"));
        ctx.index = new Pipeline.CourseIndex(course);
        return ctx;
    }

    // ------------------------------------------------------------ public api

    /**
     * Starts (or joins) the generation job for a course. Cache reuse is decided
     * by content hash + model, so there is deliberately no "force" bypass.
     */
    @SuppressWarnings("unchecked")
    public Map<String, Object> createJob(String courseId) {
        if (!enabled) {
            throw new Pipeline.ModelUnavailable(Pipeline.NOT_MODEL);
        }
        if (!store.courseExists(courseId)) {
            throw new Problem("课程不存在。");
        }
        Map<String, Object> course = store.courseWorkspace(courseId);
        List<Map<String, Object>> sources = (List<Map<String, Object>>) course.get("sources");
        if (sources.isEmpty()) {
            throw new Problem("这门课还没有资料，请先导入资料再生成。");
        }
        Map<String, Object> active = store.activeJob(courseId);
        if (active != null) {
            return jobState((String) active.get("id"));
        }
        Map<String, Object> job = store.createJob(courseId, model);
        String jobId = (String) job.get("id");
        List<Map<String, Object>> chunks = new ArrayList<>();
        for (Map<String, Object> src : sources) {
            chunks.addAll(Pipeline.chunkPages((String) src.get("id"),
                    (List<Map<String, Object>>) src.get("pages")));
        }
        for (int i = 0; i < chunks.size(); i++) {
            store.addStep(jobId, "summarize:" + chunks.get(i).get("chunk_id"), "summarize", (long) i, "");
        }
        store.addStep(jobId, "outline", "outline", (long) chunks.size(), "");
        startThread(jobId);
        return jobState(jobId);
    }

    public Map<String, Object> cancel(String jobId) {
        Map<String, Object> job = store.getJob(jobId);
        if (job == null) {
            return null;
        }
        String status = (String) job.get("status");
        if ("pending".equals(status) || "running".equals(status)) {
            store.updateJob(jobId, Map.of("status", "cancelled"));
        }
        return jobState(jobId);
    }

    /**
     * Startup resume: interrupted (running) jobs are always reset so the UI can
     * never poll a dead job. With a model configured, paused jobs from an earlier
     * resume are revived and every pending job restarts; without one, they are
     * parked as "paused" with a reason the panel can show.
     */
    public List<String> resume() {
        List<String> pending = store.resetInterrupted();
        if (!enabled) {
            for (String jobId : pending) {
                Map<String, Object> job = store.getJob(jobId);
                if (job != null && "pending".equals(job.get("status"))) {
                    store.updateJob(jobId, Map.of("status", "paused",
                            "error", "未接入模型，任务已暂停。接入模型并重启服务后会自动继续。"));
                }
            }
            return new ArrayList<>();
        }
        List<String> revived = store.revivePaused();
        for (String jobId : revived) {
            if (!pending.contains(jobId)) {
                pending.add(jobId);
            }
        }
        for (String jobId : pending) {
            Map<String, Object> job = store.getJob(jobId);
            if (job != null && "pending".equals(job.get("status"))) {
                startThread(jobId);
            }
        }
        return pending;
    }

    public Map<String, Object> stateForCourse(String courseId) {
        Map<String, Object> job = store.latestJob(courseId);
        if (job == null) {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("status", "none");
            out.put("courseId", courseId);
            out.put("hasPreviousVersion", store.hasAiVersion(courseId));
            return out;
        }
        return jobState((String) job.get("id"));
    }

    @SuppressWarnings("unchecked")
    public Map<String, Object> jobState(String jobId) {
        Map<String, Object> job = store.getJob(jobId);
        if (job == null) {
            return null;
        }
        List<Map<String, Object>> steps = store.listSteps(jobId);
        Map<String, Object> outline = null;
        for (Map<String, Object> step : steps) {
            if ("outline".equals(step.get("kind")) && "done".equals(step.get("status"))) {
                Object parsed = Json.parse((String) step.get("result_json"));
                if (parsed instanceof Map) {
                    outline = (Map<String, Object>) parsed;
                }
            }
        }
        Map<String, String> titles = new LinkedHashMap<>();
        long chaptersTotal = 0;
        long chaptersDone = 0;
        List<Map<String, Object>> outlinePoints = List.of();
        List<Object> outlineChapters = List.of();
        if (outline != null) {
            outlinePoints = (List<Map<String, Object>>) outline.getOrDefault("points", List.of());
            outlineChapters = (List<Object>) outline.getOrDefault("chapters", List.of());
            for (Map<String, Object> p : outlinePoints) {
                titles.put((String) p.get("key"), (String) p.get("title"));
            }
            chaptersTotal = outlineChapters.size();
            List<String> doneKeys = new ArrayList<>();
            for (Map<String, Object> s : steps) {
                if ("detail".equals(s.get("kind")) && "done".equals(s.get("status"))) {
                    doneKeys.add(((String) s.get("step_key")).substring("detail:".length()));
                }
            }
            for (Object chapter : outlineChapters) {
                List<String> keys = new ArrayList<>();
                for (Map<String, Object> p : outlinePoints) {
                    if (p.get("chapter").equals(chapter)) {
                        keys.add((String) p.get("key"));
                    }
                }
                if (!keys.isEmpty() && doneKeys.containsAll(keys)) {
                    chaptersDone++;
                }
            }
        }
        Map<String, Object> current = null;
        for (Map<String, Object> s : steps) {
            if ("running".equals(s.get("status"))) {
                current = s;
                break;
            }
        }
        long rejectedCount = 0;
        for (Map<String, Object> step : steps) {
            Object parsed;
            try {
                parsed = Json.parse((String) step.get("result_json"));
            } catch (RuntimeException ignored) {
                continue;
            }
            if (parsed instanceof Map && ((Map<String, Object>) parsed).get("rejected") instanceof List) {
                rejectedCount += ((List<?>) ((Map<String, Object>) parsed).get("rejected")).size();
            }
        }
        long modelCalls = 0;
        long doneSteps = 0;
        for (Map<String, Object> s : steps) {
            modelCalls += ((Number) s.get("attempts")).longValue();
            String st = (String) s.get("status");
            if ("done".equals(st) || "failed".equals(st)) {
                doneSteps++;
            }
        }
        List<Map<String, Object>> stepViews = new ArrayList<>();
        for (Map<String, Object> s : steps) {
            Map<String, Object> view = new LinkedHashMap<>();
            view.put("stepKey", s.get("step_key"));
            view.put("kind", s.get("kind"));
            view.put("status", s.get("status"));
            view.put("attempts", s.get("attempts"));
            view.put("error", s.get("error"));
            stepViews.add(view);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", job.get("id"));
        out.put("courseId", job.get("course_id"));
        out.put("status", job.get("status"));
        out.put("model", job.get("model"));
        out.put("error", job.get("error"));
        out.put("created", job.get("created"));
        out.put("updated", job.get("updated"));
        out.put("currentStep", current == null ? "" : current.get("kind"));
        out.put("currentLabel", current == null ? "" : stepLabel(current, titles));
        out.put("doneSteps", doneSteps);
        out.put("totalSteps", steps.size());
        out.put("chaptersDone", chaptersDone);
        out.put("chaptersTotal", chaptersTotal);
        out.put("modelCalls", modelCalls);
        out.put("rejectedCount", rejectedCount);
        out.put("cached", "done".equals(job.get("status")) && modelCalls == 0);
        out.put("hasPreviousVersion", store.hasAiVersion((String) job.get("course_id")));
        out.put("steps", stepViews);
        return out;
    }

    private static String stepLabel(Map<String, Object> step, Map<String, String> titles) {
        String key = (String) step.get("step_key");
        String kind = (String) step.get("kind");
        if ("summarize".equals(kind)) {
            return "正在阅读资料片段 " + key.substring("summarize:".length());
        }
        if ("outline".equals(kind)) {
            return "正在生成章节目录、知识点与考点";
        }
        if ("detail".equals(kind)) {
            String title = titles.getOrDefault(key.substring("detail:".length()), "");
            if (title.isEmpty()) {
                return "正在生成知识点细节";
            }
            return "正在生成知识点「" + title + "」的讲解、题目与闪卡";
        }
        return "正在生成";
    }

    // ------------------------------------------------------------ job runner

    private void startThread(String jobId) {
        synchronized (threads) {
            if (threads.containsKey(jobId)) {
                return;
            }
            Thread thread = new Thread(() -> worker(jobId), "zhiyu-gen-" + jobId.substring(jobId.length() - 6));
            thread.setDaemon(true);
            threads.put(jobId, thread);
            thread.start();
        }
    }

    private void worker(String jobId) {
        try {
            runJob(jobId);
        } catch (Exception exception) {
            try {
                store.updateJob(jobId, Map.of("status", "failed", "error", "生成任务异常中止，请重试。"));
            } catch (Exception ignored) {
            }
        } finally {
            threads.remove(jobId);
        }
    }

    @SuppressWarnings("unchecked")
    private void runJob(String jobId) {
        Map<String, Object> job = store.getJob(jobId);
        if (job == null) {
            return;
        }
        String initial = (String) job.get("status");
        if (!"pending".equals(initial) && !"running".equals(initial)) {
            return;
        }
        store.updateJob(jobId, Map.of("status", "running", "error", ""));
        Map<String, Object> course;
        try {
            course = store.courseWorkspace((String) job.get("course_id"));
        } catch (Problem error) {
            store.updateJob(jobId, Map.of("status", "failed", "error", "课程已删除。"));
            return;
        }
        Ctx ctx = context(course);
        try {
            while (true) {
                Map<String, Object> fresh = store.getJob(jobId);
                if (fresh == null || !"running".equals(fresh.get("status"))) {
                    return;
                }
                Map<String, Object> step = store.nextPendingStep(jobId);
                if (step == null) {
                    break;
                }
                store.updateStep((String) step.get("id"), Map.of("status", "running", "error", ""));
                try {
                    runStep(job, step, ctx);
                } catch (Pipeline.FatalModelError exc) {
                    store.updateStep((String) step.get("id"), Map.of("status", "failed", "error", str(exc)));
                    store.updateJob(jobId, Map.of("status", "failed", "error", str(exc)));
                    return;
                } catch (Pipeline.StepFailure exc) {
                    store.updateStep((String) step.get("id"), Map.of("status", "failed", "error", str(exc)));
                    if ("outline".equals(step.get("kind"))) {
                        store.updateJob(jobId, Map.of("status", "failed", "error", str(exc)));
                        return;
                    }
                }
            }
            Map<String, Object> fresh = store.getJob(jobId);
            if (fresh != null && "running".equals(fresh.get("status"))) {
                finalize(jobId, ctx);
            }
        } catch (Exception exception) {
            store.updateJob(jobId, Map.of("status", "failed", "error", "生成任务异常中止，请重试。"));
        }
    }

    private void runStep(Map<String, Object> job, Map<String, Object> step, Ctx ctx) {
        switch ((String) step.get("kind")) {
            case "summarize" -> runSummarize(job, step, ctx);
            case "outline" -> runOutline(job, step, ctx);
            case "detail" -> runDetail(job, step, ctx);
            default -> throw new Pipeline.StepFailure("未知的生成步骤。");
        }
    }

    @SuppressWarnings("unchecked")
    private void runSummarize(Map<String, Object> job, Map<String, Object> step, Ctx ctx) {
        String chunkId = ((String) step.get("step_key")).substring("summarize:".length());
        Map<String, Object> chunk = ctx.chunksById.get(chunkId);
        if (chunk == null) {
            throw new Pipeline.StepFailure("资料片段不存在。");
        }
        String key = Pipeline.cacheKey("summarize", ctx.contentHash, model, chunkId);
        Object cached = store.cacheGet(key);
        if (cached != null) {
            Map<String, Object> fields = new LinkedHashMap<>();
            fields.put("status", "done");
            fields.put("cache_key", key);
            fields.put("result_json", cached);
            fields.put("error", "");
            store.updateStep((String) step.get("id"), fields);
            return;
        }
        Map<String, Object> source = ctx.index.sources.getOrDefault((String) chunk.get("source_id"), Map.of());
        String prompt = Pipeline.summarizePrompt(chunk, source);
        String feedback = "";
        String lastError = "";
        Map<String, Object> data = null;
        int calls = 0;
        for (int attempt = 0; attempt < 2; attempt++) {
            calls++;
            try {
                data = Pipeline.validateSummary(Pipeline.parseJson(call(Pipeline.SUMMARIZE_SYSTEM, prompt + feedback)));
                break;
            } catch (Pipeline.FatalModelError fatal) {
                throw fatal;
            } catch (Pipeline.ModelCallError transientError) {
                lastError = str(transientError);
                feedback = "";
            } catch (Pipeline.ReplyFormat format) {
                lastError = str(format).isEmpty() ? "模型输出格式有误。" : str(format);
                feedback = Pipeline.FEEDBACK_SUMMARIZE;
            }
        }
        long attempts = ((Number) step.get("attempts")).longValue() + calls;
        if (data == null) {
            Map<String, Object> fields = new LinkedHashMap<>();
            fields.put("status", "failed");
            fields.put("attempts", attempts);
            fields.put("error", lastError.isEmpty() ? "摘要生成失败。" : lastError);
            fields.put("cache_key", key);
            store.updateStep((String) step.get("id"), fields);
            return;
        }
        store.cachePut(key, model, Pipeline.PROMPT_VERSION, ctx.contentHash, data);
        Map<String, Object> fields = new LinkedHashMap<>();
        fields.put("status", "done");
        fields.put("attempts", attempts);
        fields.put("cache_key", key);
        fields.put("result_json", data);
        fields.put("error", "");
        store.updateStep((String) step.get("id"), fields);
    }

    @SuppressWarnings("unchecked")
    private void runOutline(Map<String, Object> job, Map<String, Object> step, Ctx ctx) {
        List<Map<String, Object>> summaries = new ArrayList<>();
        for (Map<String, Object> item : store.listSteps((String) job.get("id"))) {
            if (!"summarize".equals(item.get("kind")) || !"done".equals(item.get("status"))) {
                continue;
            }
            String chunkId = ((String) item.get("step_key")).substring("summarize:".length());
            Map<String, Object> chunk = ctx.chunksById.get(chunkId);
            if (chunk == null) {
                continue;
            }
            Object data;
            try {
                data = Json.parse((String) item.get("result_json"));
            } catch (RuntimeException ignored) {
                continue;
            }
            Map<String, Object> source = ctx.index.sources.getOrDefault((String) chunk.get("source_id"), Map.of());
            Map<String, Object> summary = new LinkedHashMap<>();
            summary.put("chunk_id", chunkId);
            summary.put("source", source.getOrDefault("name", ""));
            summary.put("type", source.getOrDefault("type", ""));
            summary.put("page", chunk.getOrDefault("label", ""));
            summary.put("summary", data);
            summaries.add(summary);
        }
        if (summaries.isEmpty()) {
            throw new Pipeline.StepFailure("没有可用的资料摘要，无法生成大纲。");
        }
        String key = Pipeline.cacheKey("outline", ctx.contentHash, model, "outline");
        Object cached = store.cacheGet(key);
        if (cached instanceof Map && !((List<?>) ((Map<String, Object>) cached).getOrDefault("points", List.of()))
                .isEmpty()) {
            Map<String, Object> outline = (Map<String, Object>) cached;
            store.updateStep((String) step.get("id"),
                    order3("status", "done", "cache_key", key, "result_json", outline));
            ctx.outline = outline;
            addDetailSteps((String) job.get("id"), outline);
            return;
        }
        String prompt = Pipeline.outlinePrompt(summaries, (List<Map<String, Object>>) ctx.course.get("sources"));
        String feedback = "";
        String lastError = "";
        Map<String, Object> outline = null;
        int calls = 0;
        for (int attempt = 0; attempt < 2; attempt++) {
            calls++;
            try {
                outline = Pipeline.validateOutline(
                        Pipeline.parseJson(call(Pipeline.OUTLINE_SYSTEM, prompt + feedback)), ctx.index);
                break;
            } catch (Pipeline.FatalModelError fatal) {
                throw fatal;
            } catch (Pipeline.ModelCallError transientError) {
                lastError = str(transientError);
                feedback = "";
            } catch (Pipeline.ReplyFormat format) {
                lastError = str(format).isEmpty() ? "大纲生成失败。" : str(format);
                feedback = Pipeline.FEEDBACK_JSON + lastError;
            }
        }
        if (outline == null) {
            throw new Pipeline.StepFailure(lastError.isEmpty() ? "大纲生成失败。" : lastError);
        }
        store.cachePut(key, model, Pipeline.PROMPT_VERSION, ctx.contentHash, outline);
        Map<String, Object> fields = new LinkedHashMap<>();
        fields.put("status", "done");
        fields.put("attempts", ((Number) step.get("attempts")).longValue() + calls);
        fields.put("cache_key", key);
        fields.put("result_json", outline);
        fields.put("error", "");
        store.updateStep((String) step.get("id"), fields);
        ctx.outline = outline;
        addDetailSteps((String) job.get("id"), outline);
    }

    @SuppressWarnings("unchecked")
    private void addDetailSteps(String jobId, Map<String, Object> outline) {
        for (Map<String, Object> point : (List<Map<String, Object>>) outline.get("points")) {
            store.addStep(jobId, "detail:" + point.get("key"), "detail", null, "");
        }
    }

    @SuppressWarnings("unchecked")
    private void runDetail(Map<String, Object> job, Map<String, Object> step, Ctx ctx) {
        String keyPart = ((String) step.get("step_key")).substring("detail:".length());
        Map<String, Object> outline = ctx.outline;
        if (outline == null) {
            Map<String, Object> outlineStep = store.getStep((String) job.get("id"), "outline");
            if (outlineStep != null && "done".equals(outlineStep.get("status"))) {
                try {
                    Object parsed = Json.parse((String) outlineStep.get("result_json"));
                    outline = parsed instanceof Map ? (Map<String, Object>) parsed : null;
                } catch (RuntimeException ignored) {
                    outline = null;
                }
                ctx.outline = outline;
            }
        }
        Map<String, Object> point = null;
        if (outline != null && outline.get("points") instanceof List) {
            for (Map<String, Object> p : (List<Map<String, Object>>) outline.get("points")) {
                if (keyPart.equals(p.get("key"))) {
                    point = p;
                    break;
                }
            }
        }
        if (point == null) {
            throw new Pipeline.StepFailure("找不到对应的知识点。");
        }
        List<Map<String, Object>> material = new ArrayList<>();
        for (Object cid : (List<Object>) point.getOrDefault("chunks", List.of())) {
            Map<String, Object> chunk = ctx.chunksById.get(cid);
            if (chunk != null) {
                material.add(chunk);
            }
        }
        material = Pipeline.trimMaterial(material, (String) point.get("title"), Pipeline.MATERIAL_LIMIT);
        String key = Pipeline.cacheKey("detail", ctx.contentHash, model, keyPart);
        Object cached = store.cacheGet(key);
        if (cached instanceof Map && !((List<?>) ((Map<String, Object>) cached).getOrDefault("flashcards",
                List.of())).isEmpty()) {
            store.updateStep((String) step.get("id"),
                    order3("status", "done", "cache_key", key, "result_json", cached));
            return;
        }
        DetailOutcome outcome = detailWithRetry(point, material, ctx.index);
        long attempts = ((Number) step.get("attempts")).longValue() + outcome.calls;
        if (outcome.clean == null) {
            Map<String, Object> fields = new LinkedHashMap<>();
            fields.put("status", "failed");
            fields.put("attempts", attempts);
            fields.put("cache_key", key);
            fields.put("error", outcome.error.isEmpty() ? "知识点内容生成失败。" : outcome.error);
            store.updateStep((String) step.get("id"), fields);
            return;
        }
        store.cachePut(key, model, Pipeline.PROMPT_VERSION, ctx.contentHash, outcome.clean);
        Map<String, Object> fields = new LinkedHashMap<>();
        fields.put("status", "done");
        fields.put("attempts", attempts);
        fields.put("cache_key", key);
        fields.put("result_json", outcome.clean);
        fields.put("error", "");
        store.updateStep((String) step.get("id"), fields);
    }

    private static final class DetailOutcome {
        Map<String, Object> clean;
        int calls;
        String error;
    }

    private DetailOutcome detailWithRetry(Map<String, Object> point, List<Map<String, Object>> material,
                                          Pipeline.CourseIndex index) {
        String prompt = Pipeline.detailPrompt(point, material, index.sources);
        String feedback = "";
        String lastError = "";
        int calls = 0;
        Pipeline.DetailResult lastValid = null;
        DetailOutcome outcome = new DetailOutcome();
        for (int attempt = 0; attempt < 2; attempt++) {
            calls++;
            Pipeline.DetailResult result;
            try {
                result = Pipeline.validateDetail(Pipeline.parseJson(call(Pipeline.DETAIL_SYSTEM, prompt + feedback)),
                        index);
            } catch (Pipeline.FatalModelError fatal) {
                throw fatal;
            } catch (Pipeline.ModelCallError transientError) {
                lastError = str(transientError);
                feedback = "";
                continue;
            } catch (Pipeline.ReplyFormat format) {
                lastError = str(format).isEmpty() ? "模型输出格式有误。" : str(format);
                feedback = Pipeline.FEEDBACK_JSON + lastError;
                continue;
            }
            if (result.rejected.isEmpty()) {
                outcome.clean = result.clean;
                outcome.calls = calls;
                outcome.error = "";
                return outcome;
            }
            lastValid = result;
            lastError = String.join("；", result.errors);
            feedback = Pipeline.FEEDBACK_JSON + String.join("\n", result.errors);
        }
        outcome.calls = calls;
        if (lastValid == null) {
            outcome.clean = null;
            outcome.error = lastError;
            return outcome;
        }
        lastValid.clean.put("rejected", lastValid.rejected);
        outcome.clean = lastValid.clean;
        outcome.error = "";
        return outcome;
    }

    @SuppressWarnings("unchecked")
    private void finalize(String jobId, Ctx ctx) {
        Map<String, Object> job = store.getJob(jobId);
        List<Map<String, Object>> steps = store.listSteps(jobId);
        Map<String, Object> outlineStep = null;
        for (Map<String, Object> s : steps) {
            if ("outline".equals(s.get("kind")) && "done".equals(s.get("status"))) {
                outlineStep = s;
            }
        }
        if (outlineStep == null) {
            String error = "";
            for (Map<String, Object> s : steps) {
                if ("outline".equals(s.get("kind")) && !"".equals(s.get("error"))) {
                    error = (String) s.get("error");
                    break;
                }
            }
            store.updateJob(jobId, Map.of("status", "failed",
                    "error", error.isEmpty() ? "大纲生成失败。" : error));
            return;
        }
        Map<String, Object> outline;
        try {
            outline = (Map<String, Object>) Json.parse((String) outlineStep.get("result_json"));
        } catch (RuntimeException bad) {
            store.updateJob(jobId, Map.of("status", "failed", "error", "大纲结果损坏，请重试。"));
            return;
        }
        Map<String, Map<String, Object>> details = new LinkedHashMap<>();
        for (Map<String, Object> item : steps) {
            if ("detail".equals(item.get("kind")) && "done".equals(item.get("status"))) {
                try {
                    Object parsed = Json.parse((String) item.get("result_json"));
                    if (parsed instanceof Map) {
                        details.put(((String) item.get("step_key")).substring("detail:".length()),
                                (Map<String, Object>) parsed);
                    }
                } catch (RuntimeException ignored) {
                }
            }
        }
        List<Map<String, Object>> payload = new ArrayList<>();
        List<String> failedTitles = new ArrayList<>();
        for (Map<String, Object> point : (List<Map<String, Object>>) outline.get("points")) {
            Map<String, Object> detail = details.get(point.get("key"));
            if (detail == null) {
                failedTitles.add((String) point.get("title"));
                continue;
            }
            List<Map<String, Object>> citations = new ArrayList<>();
            for (Map<String, Object> quote
                    : (List<Map<String, Object>>) point.getOrDefault("quotes", List.of())) {
                Map<String, Object> chunk = ctx.chunksById.get(quote.get("chunk_id"));
                if (chunk != null) {
                    citations.add(Pipeline.order("sourceId", chunk.get("source_id"),
                            "page", chunk.get("page"), "quote", quote.get("quote")));
                }
            }
            if (citations.isEmpty()) {
                failedTitles.add((String) point.get("title"));
                continue;
            }
            Map<String, Object> first = citations.get(0);
            Map<String, Object> entry = new LinkedHashMap<>();
            entry.put("key", point.get("key"));
            entry.put("section", point.get("chapter"));
            entry.put("title", point.get("title"));
            entry.put("body", point.getOrDefault("summary", ""));
            entry.put("explanation", detail.get("explanation"));
            entry.put("examples", detail.get("examples"));
            entry.put("misconceptions", detail.get("misconceptions"));
            entry.put("importance", point.get("importance"));
            entry.put("priority", point.get("priority"));
            entry.put("reason", point.get("reason"));
            entry.put("sourceId", first.get("sourceId"));
            entry.put("page", first.get("page"));
            entry.put("quote", first.get("quote"));
            entry.put("citations", citations);
            entry.put("prerequisites", point.get("prerequisites"));
            entry.put("questions", detail.get("questions"));
            entry.put("flashcards", detail.get("flashcards"));
            payload.add(entry);
        }
        if (payload.isEmpty()) {
            store.updateJob(jobId, Map.of("status", "failed",
                    "error", "没有生成可保存的知识点，请重试或检查资料与模型。"));
            return;
        }
        store.replaceAiPoints((String) job.get("course_id"), payload, model);
        String note = failedTitles.isEmpty() ? "" : failedTitles.size() + " 个知识点生成失败，已跳过。";
        store.updateJob(jobId, Map.of("status", "done", "error", note));
    }

    private static String str(Throwable error) {
        return error.getMessage() == null ? "" : error.getMessage();
    }

    private static Map<String, Object> order3(Object... kv) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            out.put((String) kv[i], kv[i + 1]);
        }
        return out;
    }
}
