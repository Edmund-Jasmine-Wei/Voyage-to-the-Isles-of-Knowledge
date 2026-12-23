package com.zhiyu.web;

import com.zhiyu.Problem;
import com.zhiyu.gen.Generator;
import com.zhiyu.gen.Pipeline;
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
import java.util.List;
import java.util.Map;

/** Port of the remaining LocalHandler routes: workspace, profile, courses, points, migrate, backup, generation. */
@RestController
public class WebApiController {

    private static final long MIB = 1024 * 1024;
    private static final long BACKUP_LIMIT = 128 * MIB;
    private static final long SOURCE_LIMIT = 64 * MIB;

    private final Store store;
    private final Generator generator;

    public WebApiController(Store store, Generator generator) {
        this.store = store;
        this.generator = generator;
    }

    private void requireCourse(String courseId) {
        if (!store.courseExists(courseId)) {
            throw new Problem("课程不存在。", 404);
        }
    }

    @GetMapping("/api/workspace")
    public void workspace(HttpServletRequest request, HttpServletResponse response) throws IOException {
        ApiController.write(response, request, store.workspace());
    }

    @PutMapping("/api/profile")
    public void profile(HttpServletRequest request, HttpServletResponse response) throws IOException {
        Map<String, Object> data = Req.jsonObject(request, MIB);
        ApiController.write(response, request, Map.of("name", store.setName(data.get("name"))));
    }

    @PostMapping("/api/courses")
    public void createCourse(HttpServletRequest request, HttpServletResponse response) throws IOException {
        ApiController.write(response, request, store.createCourse(Req.jsonObject(request, MIB)));
    }

    @PatchMapping("/api/courses/{id}")
    public void updateCourse(@PathVariable("id") String id, HttpServletRequest request,
                             HttpServletResponse response) throws IOException {
        requireCourse(id);
        ApiController.write(response, request, store.updateCourse(id, Req.jsonObject(request, MIB)));
    }

    @DeleteMapping("/api/courses/{id}")
    public void deleteCourse(@PathVariable("id") String id, HttpServletRequest request,
                             HttpServletResponse response) throws IOException {
        if (!store.deleteCourse(id)) {
            throw new Problem("课程不存在。", 404);
        }
        ApiController.write(response, request, Map.of("ok", true));
    }

    @PostMapping("/api/courses/{id}/sources")
    public void addSource(@PathVariable("id") String id, HttpServletRequest request,
                          HttpServletResponse response) throws IOException {
        requireCourse(id);
        ApiController.write(response, request, store.addSource(id, Req.jsonObject(request, SOURCE_LIMIT)));
    }

    @PostMapping("/api/courses/{id}/review")
    public void review(@PathVariable("id") String id, HttpServletRequest request,
                       HttpServletResponse response) throws IOException {
        requireCourse(id);
        ApiController.write(response, request, store.recordReview(id, Req.jsonObject(request, MIB)));
    }

    @PatchMapping("/api/points/{id}")
    public void patchPoint(@PathVariable("id") String id, HttpServletRequest request,
                           HttpServletResponse response) throws IOException {
        ApiController.write(response, request, store.updatePoint(id, Req.jsonObject(request, MIB)));
    }

    @PostMapping("/api/migrate")
    public void migrate(HttpServletRequest request, HttpServletResponse response) throws IOException {
        Object data = Req.jsonValue(request, BACKUP_LIMIT);
        if (store.hasCourses()) {
            throw new Problem("服务端已有课程，无需再迁移。", 409);
        }
        if (!(data instanceof Map)) {
            throw new Problem("文件内容不完整或格式有误。");
        }
        @SuppressWarnings("unchecked")
        Map<String, Object> payload = (Map<String, Object>) data;
        ApiController.write(response, request, store.migrateV1(payload));
    }

    @GetMapping("/api/backup")
    public void backup(HttpServletRequest request, HttpServletResponse response) throws IOException {
        ApiController.write(response, request, store.exportBackup());
    }

    @PostMapping("/api/backup/import")
    public void importBackup(HttpServletRequest request, HttpServletResponse response) throws IOException {
        ApiController.write(response, request, store.importBackup(Req.jsonObject(request, BACKUP_LIMIT)));
    }

    @PostMapping("/api/courses/{id}/generate")
    public void generate(@PathVariable("id") String id, HttpServletRequest request,
                         HttpServletResponse response) throws IOException {
        requireCourse(id);
        Map<String, Object> body = Req.jsonObject(request, MIB);
        try {
            ApiController.write(response, request,
                    generator.createJob(id, Boolean.TRUE.equals(body.get("force"))));
        } catch (Pipeline.ModelUnavailable unavailable) {
            throw new Problem(unavailable.getMessage(), 503);
        }
    }

    @GetMapping("/api/courses/{id}/generation")
    public void generation(@PathVariable("id") String id, HttpServletRequest request,
                           HttpServletResponse response) throws IOException {
        requireCourse(id);
        ApiController.write(response, request, generator.stateForCourse(id));
    }

    @PostMapping("/api/generation/{jobId}/cancel")
    public void cancel(@PathVariable("jobId") String jobId, HttpServletRequest request,
                       HttpServletResponse response) throws IOException {
        Req.jsonObject(request, MIB);
        Map<String, Object> state = generator.cancel(jobId);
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
        ApiController.write(response, request, store.restoreAiVersion(id));
    }

    /** Expose the provider seam for integration tests (mirrors python test monkeypatching). */
    public Generator generatorForTest() {
        return generator;
    }

    public List<String> courseIdsForTest() {
        return store.listCourseIds();
    }
}
