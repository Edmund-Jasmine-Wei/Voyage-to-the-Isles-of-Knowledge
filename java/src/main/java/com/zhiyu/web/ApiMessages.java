package com.zhiyu.web;

import jakarta.servlet.http.HttpServletRequest;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 后端用户可见消息的 Accept-Language 协商（i18n P2）。
 *
 * <p>中文原句仍是源码里的唯一文案常量（既有接口/测试/中文态逐字节不变）；
 * 只有请求头明确偏好英文时，才在 HTTP 出口把已知原句换成英文。
 * 未登记的原句原样回落中文，绝不空白或半译伪装。
 */
public final class ApiMessages {

    private ApiMessages() {
    }

    /** 只有 Accept-Language 里优先级最高的已知语言是英文时才说英文；缺省/中文/未知语言一律中文。 */
    public static boolean prefersEnglish(HttpServletRequest request) {
        if (request == null) {
            return false;
        }
        List<String> headers = Collections.list(request.getHeaders("Accept-Language"));
        if (headers.isEmpty()) {
            return false;
        }
        String header = String.join(",", headers);
        if (header == null || header.isBlank()) {
            return false;
        }
        double bestQ = -1;
        boolean bestEnglish = false;
        for (String part : header.split(",")) {
            String[] pieces = part.split(";");
            String tag = pieces[0].trim().toLowerCase(Locale.ROOT);
            if (tag.isEmpty()) {
                continue;
            }
            double q = 1.0;
            for (int i = 1; i < pieces.length; i++) {
                String param = pieces[i].trim().toLowerCase(Locale.ROOT);
                if (param.startsWith("q=")) {
                    try {
                        q = Double.parseDouble(param.substring(2).trim());
                    } catch (NumberFormatException e) {
                        q = 0;
                    }
                }
            }
            if (q <= 0) {
                continue;
            }
            boolean english = tag.equals("en") || tag.startsWith("en-") || tag.startsWith("en_");
            boolean chinese = tag.equals("zh") || tag.startsWith("zh-") || tag.startsWith("zh_");
            if (!english && !chinese) {
                continue; // 第三语言不参与英/中二选一
            }
            if (q > bestQ) {
                bestQ = q;
                bestEnglish = english;
            }
        }
        return bestQ > 0 && bestEnglish;
    }

    /** 按请求语言本地化一条后端消息；中文请求恒等返回原文。 */
    public static String localize(HttpServletRequest request, String message) {
        if (message == null || !prefersEnglish(request)) {
            return message;
        }
        String english = englishFor(message);
        return english == null ? message : english;
    }

    /** 生成任务状态里随响应下发的 error/currentLabel 字段（历史任务已落库为中文，在出口翻译）。 */
    public static void localizeJobState(HttpServletRequest request, Map<String, Object> state) {
        if (state == null || !prefersEnglish(request)) {
            return;
        }
        localizeField(state, "error");
        localizeField(state, "currentLabel");
        Object steps = state.get("steps");
        if (steps instanceof List<?> list) {
            for (Object step : list) {
                if (step instanceof Map<?, ?> row) {
                    localizeField(row, "error");
                }
            }
        }
    }

    private static void localizeField(Map<?, ?> map, String key) {
        Object value = map.get(key);
        if (value instanceof String text) {
            String english = englishFor(text);
            if (english != null) {
                @SuppressWarnings("unchecked")
                Map<Object, Object> mutable = (Map<Object, Object>) map;
                mutable.put(key, english);
            }
        }
    }

    /** 中文原句 → 英文；未登记返回 null（调用方回落原文）。 */
    static String englishFor(String message) {
        if (message == null) {
            return null;
        }
        String exact = EN.get(message);
        if (exact != null) {
            return exact;
        }
        for (Rule rule : RULES) {
            Matcher matcher = rule.pattern.matcher(message);
            if (matcher.matches()) {
                String out = rule.template;
                for (int i = 1; i <= matcher.groupCount(); i++) {
                    out = out.replace("{" + (i - 1) + "}", matcher.group(i));
                }
                return out;
            }
        }
        return null;
    }

    static Map<String, String> englishTable() {
        return Collections.unmodifiableMap(EN);
    }

    private record Rule(Pattern pattern, String template) {
    }

    private static final Map<String, String> EN = new LinkedHashMap<>();
    private static final List<Rule> RULES = new ArrayList<>();

    static {
        // ---- 访问关口 / 过滤器 / 错误兜底 ----
        put("需要访问口令。", "An access password is required.");
        put("请通过本机服务地址访问。", "Please access the service through its own address.");
        put("不允许跨站访问。", "Cross-site access is not allowed.");
        put("不允许跨站提交。", "Cross-site submissions are not allowed.");
        put("请先登录。", "Please sign in first.");
        put("操作太频繁，请一分钟后再试。", "Too many attempts. Please try again in a minute.");
        put("操作太频繁，请稍后再试。", "Too many attempts. Please try again later.");
        put("接口不存在。", "API endpoint not found.");
        put("路径无效。", "Invalid path.");
        put("找不到文件。", "File not found.");
        put("请求格式或方法不受支持。", "Unsupported request format or method.");
        put("请求格式不正确，请检查文件名或 JSON 内容。",
                "The request format is invalid. Check the file name or JSON content.");
        put("请求格式不正确。", "The request format is invalid.");
        put("提交的数据格式不正确。", "The submitted data format is not supported.");
        put("请求缺少有效的内容长度。", "The request is missing a valid Content-Length.");
        put("未收到完整内容，请重试。", "The upload was incomplete. Please try again.");
        put("本次提交不能超过可用上限。", "This upload exceeds the allowed limit.");
        put("服务处理失败，请稍后重试。", "The service failed to process the request. Please try again later.");
        put("当前任务较多，请稍后再试。", "The service is busy right now. Please try again later.");
        put("请提供文件名。", "Please provide a file name.");

        // ---- 账户 / 登录 / 找回 ----
        put("用户名或密码不正确。", "Invalid username or password.");
        put("用户名或备用码不正确。", "Invalid username or backup code.");
        put("用户名需为 2–24 个字符。", "Username must be 2–24 characters.");
        put("用户名不能包含控制字符。", "Username cannot contain control characters.");
        put("该用户名已被占用。", "That username is already taken.");
        put("无法创建账户。", "Could not create the account.");
        put("该账号已被停用，请联系站点管理员。",
                "This account is disabled. Contact the site administrator.");
        put("密码至少 8 个字符。", "Password must be at least 8 characters.");
        put("密码过长（最多 256 个字符）。", "Password is too long (maximum 256 characters).");
        put("密码不能包含控制字符。", "Password cannot contain control characters.");
        put("账户不存在。", "Account not found.");
        put("账户库不可用。", "The account database is unavailable.");
        put("无法校验口令。", "Could not verify the password.");
        put("无法创建数据目录。", "Could not create the data directory.");
        put("至少保留一个可用的管理员账号。", "At least one active administrator account must remain.");
        put("无法建立会话。", "Could not create a session.");
        put("会话无效。", "Your session is invalid.");
        put("无法生成备用码。", "Could not generate backup codes.");
        put("邮箱格式不正确。", "That email address is not valid.");
        put("绑定邮箱失败。", "Could not bind the recovery email.");
        put("无法发起重置。", "Could not start the reset.");
        put("重置链接无效或已过期。", "This reset link is invalid or has expired.");
        put("重置链接无效或已过期，请重新申请。",
                "This reset link is invalid or has expired. Please request a new one.");
        put("邮件找回尚未开通，请改用备用码找回。",
                "Email recovery is not enabled. Use a backup code instead.");
        put("请填写用户名、备用码和新密码。",
                "Please enter your username, backup code and new password.");
        put("请填写用户名。", "Please enter your username.");
        put("请填写新密码。", "Please enter a new password.");
        put("请填写用户名和密码。", "Please enter your username and password.");
        put("若该用户名存在，重置邮件已发出，30 分钟内有效。请检查收件箱与垃圾箱。",
                "If that username exists, a reset email has been sent and remains valid for 30 minutes. "
                        + "Check your inbox and spam folder.");
        put("密码已重置，请用新密码登录。", "Your password has been reset. Sign in with your new password.");
        put("本机模式无需注册或登录。", "Local mode does not require registration or sign-in.");
        put("迁移数据失败，请稍后重试。", "Could not migrate the data. Please try again later.");

        // ---- 管理后台 ----
        put("缺少 disabled 参数。", "Missing the disabled parameter.");
        put("不能停用当前登录的管理员账号。",
                "You cannot disable the currently signed-in administrator account.");
        put("缺少 admin 参数。", "Missing the admin parameter.");
        put("不能取消当前登录账号的管理员身份。",
                "You cannot remove administrator rights from the currently signed-in account.");
        put("管理后台仅在账户模式下开放。", "The admin panel is only available in account mode.");
        put("需要管理员权限。", "Administrator permission is required.");

        // ---- 数据校验 / 课程 / 资料 / 碎片 / 线索 / 题目 ----
        put("文件内容不完整或格式有误。", "The file content is incomplete or malformed.");
        put("文件中的日期无效。", "The file contains an invalid date.");
        put("文件包含无效或重复的编号。", "The file contains an invalid or duplicate ID.");
        put("数据库初始化失败。", "Database initialization failed.");
        put("请填写称呼。", "Please enter a display name.");
        put("答辩记录最多 8 个回合。", "A defense record can have at most 8 rounds.");
        put("请给出答辩结果。", "Please provide the defense outcome.");
        put("答辩结果只能是胜、险胜或休庭待考。",
                "The defense outcome must be a win, a narrow win, or adjourned.");
        put("答辩记录至少需要一个回合。", "A defense record needs at least one round.");
        put("线索不存在。", "Thread not found.");
        put("资料不存在。", "Material not found.");
        put("考点不存在。", "Review point not found.");
        put("课程不存在。", "Course not found.");
        put("碎片不存在。", "Fragment not found.");
        put("题目不存在。", "Question not found.");
        put("标签最多 12 个。", "At most 12 tags are allowed.");
        put("标签过长。", "Tag is too long.");
        put("标签不能为空。", "Tag cannot be empty.");
        put("碎片位置不完整。", "Fragment position is incomplete.");
        put("碎片位置无效。", "Fragment position is invalid.");
        put("碎片位置与原文不一致。", "Fragment position does not match the original text.");
        put("碎片摘录不是原文的一部分。", "Fragment excerpt is not part of the original text.");
        put("碎片摘录不能为空。", "Fragment excerpt cannot be empty.");
        put("碎片笔记过长。", "Fragment note is too long.");
        put("碎片缺少对应的课程。", "The fragment is missing its course.");
        put("碎片缺少对应的资料。", "The fragment is missing its material.");
        put("一条线索最多放入 200 条碎片。", "A thread can contain at most 200 fragments.");
        put("连线理由过长。", "The linking reason is too long.");
        put("线索里有重复的碎片。", "The thread contains duplicate fragments.");
        put("未解决问题最多 20 条。", "At most 20 open questions are allowed.");
        put("未解决问题不能为空。", "Open question cannot be empty.");
        put("页码无效。", "Invalid page number.");
        put("请先选择要收藏的文字。", "Select the text to save first.");
        put("这段文字已经收藏过了。", "This passage has already been saved.");
        put("排期日期格式应为 YYYY-MM-DD。", "The schedule date must use YYYY-MM-DD format.");
        put("请填写线索标题。", "Please enter a thread title.");
        put("线索标题不能为空。", "Thread title cannot be empty.");
        put("线索说明过长。", "Thread description is too long.");
        put("主张过长。", "The claim is too long.");
        put("线索引用了不存在的碎片。", "The thread references a fragment that does not exist.");
        put("base 需为对象。", "base must be an object.");
        put("base.updated 无效。", "base.updated is invalid.");
        put("线索已在别处被修改，请刷新后重试。",
                "This thread was modified elsewhere. Refresh and try again.");
        put("请填写课程名称。", "Please enter a course name.");
        put("封面无效。", "Invalid cover.");
        put("请检查考试日期。", "Check the exam date.");
        put("目标成绩无效。", "Invalid target score.");
        put("每天可用时间无效。", "Invalid daily study time.");
        put("示例课程无效。", "Invalid sample course.");
        put("课程编号已存在。", "Course ID already exists.");
        put("请填写资料名称。", "Please enter a material name.");
        put("资料内容为空。", "Material content is empty.");
        put("仅保存资料时不能同时提交考点。",
                "Review points cannot be submitted when saving the material only.");
        put("未读到有效文字，请改用可复制的文档或粘贴文字。",
                "No readable text was found. Use a document with selectable text or paste the text.");
        put("考点摘录不是原文的一部分。",
                "The review point excerpt is not part of the original text.");
        put("资料编号已存在。", "Material ID already exists.");
        put("这份资料已在课程中。", "This material is already in the course.");
        put("没有可保存的修改。", "There are no changes to save.");
        put("请填写 2 到 8 个不同选项，其中一项与正确答案一致。",
                "Provide 2 to 8 distinct options, one of which matches the correct answer.");
        put("缺少考点编号。", "Missing the review point ID.");
        put("题目编号无效。", "Invalid question ID.");
        put("选择题的选项与正确答案不匹配。", "The choice options do not match the correct answer.");
        put("考点缺少对应的资料。", "The review point is missing its material.");
        put("练习记录中存在无效的考点编号。",
                "The practice record contains an invalid review point ID.");
        put("个人备份版本不兼容。", "This personal backup version is not compatible.");
        put("知识点引用了不存在的前置考点。",
                "A review point references a prerequisite that does not exist.");
        put("题目缺少对应的资料。", "The question is missing its material.");
        put("闪卡缺少对应的资料。", "The flashcard is missing its material.");
        put("没有提取到新的考点。", "No new review points were extracted.");
        put("考点出处与资料不一致。", "The review point source does not match the material.");
        put("服务端已有课程，无需再迁移。", "The server already has courses; no migration is needed.");
        put("请填写不超过 36 个字的课程名。",
                "Please enter a course name of at most 36 characters.");
        put("请使用知屿行舟导出的个人备份或课程包。",
                "Use a personal backup or course package exported from ZhiYu Voyage.");
        put("没有可回退的旧版本。", "There is no previous version to roll back to.");

        // ---- Web API 参数/业务守门 ----
        put("分页参数无效，from 与 count 需为非负整数。",
                "Invalid pagination parameters: from and count must be non-negative integers.");
        put("请回答 ok（true 或 false）。", "Please provide ok as true or false.");
        put("答辩记录过长，请精简后再试。",
                "The defense record is too long. Shorten it and try again.");
        put("缺少回合材料。", "Missing round data.");
        put("回合类型无效。", "Invalid round type.");
        put("引文过长（最多 800 字）。", "The quote is too long (maximum 800 characters).");
        put("主张过长（最多 200 字）。", "The claim is too long (maximum 200 characters).");
        put("生成任务不存在。", "Generation job not found.");

        // ---- 文档解析 ----
        put("文件内容为空。", "The file is empty.");
        put("单个文件不能超过 30 MiB。", "A single file cannot exceed 30 MiB.");
        put("支持 PDF、DOCX、PPTX、TXT 和 MD，请转换格式后导入。",
                "Supported formats are PDF, DOCX, PPTX, TXT, and MD. Convert the file and try again.");
        put("无法识别字符编码，请另存为 UTF-8 文本或标准 Office 文件。",
                "Could not detect the text encoding. Save it as UTF-8 text or a standard Office file.");
        put("无法解析文档，请检查格式、加密状态和文件完整性。",
                "Could not parse the document. Check its format, encryption status, and integrity.");
        put("文件不像纯文本，请另存为 UTF-8 编码。",
                "The file does not look like plain text. Save it as UTF-8.");
        put("文本超过 100 万字，请分章节导入。",
                "The text exceeds 1,000,000 characters. Import it chapter by chapter.");
        put("材料超过 2000 页，请拆分后导入。",
                "The material exceeds 2,000 pages. Split it and import it in parts.");
        put("提取的文字超过 100 万字，请分章节导入。",
                "The extracted text exceeds 1,000,000 characters. Import it chapter by chapter.");
        put("没有提取到文字。扫描件或图片需先做 OCR 文字识别，再导入可选中文字的文件。",
                "No text could be extracted. Run OCR on scans or images first, "
                        + "then import a file with selectable text.");
        put("Office 文档解压后过大，请按章节拆分。",
                "The unpacked Office document is too large. Split it by chapter.");
        put("文档的压缩格式无法读取，请另存为标准 Office 文件。",
                "The document's compression format could not be read. Save it as a standard Office file.");
        put("文档中的 XML 文件过大或已加密，请分拆或解除加密。",
                "An XML file inside the document is too large or encrypted. "
                        + "Split the document or remove encryption.");
        put("文档含不支持的 XML 声明，请另存为标准 Office 文件。",
                "The document contains an unsupported XML declaration. Save it as a standard Office file.");
        put("幻灯片目录异常，请重新另存为 PPTX。",
                "The slide directory is abnormal. Save the presentation again as PPTX.");
        put("未找到 PDF 文件头，请检查文件格式。",
                "No PDF header was found. Check the file format.");
        put("此 PDF 已加密，请提供可直接打开的版本。",
                "This PDF is encrypted. Provide a version that opens without a password.");
        put("无法读取 PDF，请检查是否加密或损坏，或另存为文本版。",
                "Could not read the PDF. Check whether it is encrypted or damaged, or save it as text.");

        // ---- 模型 / 生成 ----
        put("模型回复被截断，请减少材料或题目数量后重试。",
                "The model response was truncated. Reduce the material or number of questions and try again.");
        put("模型没有返回有效文字，请重试。", "The model returned no usable text. Please try again.");
        put("模型回复格式不兼容，请检查服务是否支持 Chat Completions。",
                "The model response format is incompatible. Check that the service supports Chat Completions.");
        put("需要 system 和 prompt 两个文本字段。", "Both system and prompt text fields are required.");
        put("请填写要发送的内容。", "Please enter the content to send.");
        put("AI 服务未配置。请设置 ZHIYU_API_KEY 或检查 ZHIYU_BASE_URL 后重启。",
                "The AI service is not configured. Set ZHIYU_API_KEY or check ZHIYU_BASE_URL, then restart.");
        put("模型响应超时，请缩小材料范围后重试。",
                "The model timed out. Narrow the material and try again.");
        put("无法连接模型服务，请检查地址、网络或本地模型状态。",
                "Could not connect to the model service. Check the address, network, or local model status.");
        put("模型服务未接受密钥。", "The model service rejected the API key.");
        put("模型账户余额不足。", "The model account has insufficient balance.");
        put("模型服务拒绝访问。", "The model service denied access.");
        put("请检查模型名称和服务地址。", "Check the model name and service address.");
        put("模型请求过于频繁，请稍后重试。",
                "The model is receiving too many requests. Please try again later.");
        put("模型连接中断，请重试。", "The model connection was interrupted. Please try again.");
        put("模型服务返回错误，请稍后重试。",
                "The model service returned an error. Please try again later.");
        put("模型回复过长，请缩小材料范围。", "The model response is too long. Narrow the material.");
        put("模型调用失败。", "The model call failed.");
        put("模型没有返回有效内容。", "The model returned no usable content.");
        put("这门课还没有资料，请先导入资料再生成。",
                "This course has no materials yet. Import materials before generating.");
        put("未接入模型，任务已暂停。接入模型并重启服务后会自动继续。",
                "No model is connected, so the job is paused. "
                        + "Connect a model and restart the service to resume automatically.");
        put("生成任务异常中止，请重试。", "The generation job stopped unexpectedly. Please try again.");
        put("课程已删除。", "The course was deleted.");
        put("未知的生成步骤。", "Unknown generation step.");
        put("资料片段不存在。", "Material chunk not found.");
        put("模型输出格式有误。", "The model output format is invalid.");
        put("摘要生成失败。", "Failed to generate the summary.");
        put("没有可用的资料摘要，无法生成大纲。",
                "No material summaries are available, so the outline cannot be generated.");
        put("大纲生成失败。", "Failed to generate the outline.");
        put("找不到对应的知识点。", "The corresponding review point could not be found.");
        put("知识点内容生成失败。", "Failed to generate the review point content.");
        put("大纲结果损坏，请重试。", "The outline result is damaged. Please try again.");
        put("没有生成可保存的知识点，请重试或检查资料与模型。",
                "No review points could be saved. Try again or check the materials and model.");
        put("哈希计算失败。", "Hash calculation failed.");
        put("尚未接入模型。请关闭服务后双击「接入模型.cmd」配置，再刷新页面。",
                "No model is connected. Stop the service, double-click 「接入模型.cmd」 to configure it, "
                        + "then refresh the page.");
        put("模型输出不是有效的 JSON。", "The model output is not valid JSON.");
        put("模型输出不是 JSON 对象。", "The model output is not a JSON object.");
        put("大纲不是 JSON 对象。", "The outline is not a JSON object.");
        put("模型没有返回知识点列表。", "The model did not return a list of review points.");
        put("没有通过校验的知识点。", "No review points passed validation.");
        put("正在生成章节目录、知识点与考点", "Generating chapters, concepts, and review points");
        put("正在生成知识点细节", "Generating knowledge unit details");
        put("正在生成", "Generating");

        // ---- 动态拼接消息（占位按捕获组替换）----
        rule("^用户名需为 (\\d+)–(\\d+) 个字符。$", "Username must be {0}–{1} characters.");
        rule("^密码至少 (\\d+) 个字符。$", "Password must be at least {0} characters.");
        rule("^密码过长（最多 (\\d+) 个字符）。$", "Password is too long (maximum {0} characters).");
        rule("^本次提交不能超过 (\\d+) MiB。$", "This upload cannot exceed {0} MiB.");
        rule("^账户存储空间已满，已用 (\\d+) MB / 上限 (\\d+) MB，请先删除不需要的课程或资料后重试。$",
                "Storage is full: {0} MB used of {1} MB. "
                        + "Delete courses or materials you no longer need and try again.");
        rule("^模型服务返回 HTTP (\\d+)，请检查配置或稍后重试。$",
                "The model service returned HTTP {0}. Check your configuration or try again later.");
        rule("^未找到可迁移的单用户库（(.+)）。$", "No single-user database found to migrate ({0}).");
        rule("^正在阅读资料片段 (.+)$", "Reading material chunk {0}");
        rule("^正在生成知识点「(.+)」的讲解、题目与闪卡$",
                "Generating the explanation, questions, and flashcards for \"{0}\"");
    }

    private static void put(String zh, String en) {
        EN.put(zh, en);
    }

    private static void rule(String regex, String template) {
        RULES.add(new Rule(Pattern.compile(regex), template));
    }
}
