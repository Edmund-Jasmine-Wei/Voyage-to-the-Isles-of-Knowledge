'use strict';
/* 知屿行舟 · 英文叠加词表（transfer 组）—— 个人备份导出/恢复、分享课程包 #transfer 对话框
   纪律：值纯文本（无中文、无 HTML）；占位符 {x} 与 key 对称；未收录回落中文。 */
registerLang('en',{
  /* —— 校验与通用报错（check() 抛出，notify 出口统一 t()） —— */
  '文件内容不完整或格式有误。':'The file content is incomplete or malformed.',
  '选择题的选项与正确答案不匹配。':'The choice options do not match the correct answer.',
  '导入失败，请检查文件格式。':'Import failed — check the file format.',

  /* —— 个人备份导出 / 恢复 —— */
  '已请求下载完整备份，含原文和练习记录，请妥善保管。':'Full backup requested — it includes source texts and practice records; keep it safe.',
  '无法下载个人备份，请检查浏览器权限和可用空间。':'Could not download the personal backup. Check browser permissions and free space.',
  '请使用知屿行舟导出的个人备份或课程包。':'Use a personal backup or course pack exported from ZhiYu Voyage.',
  '知屿行舟-个人备份-{date}':'ZhiYu-Voyage-backup-{date}',
  '已添加共享课程。':'Shared course added.',
  '添加课程':'Add course',
  '同学':'Classmate',
  '备份属于「{name}」，包含 {courses} 门课程、{points} 个考点。':'This backup belongs to 「{name}」 and contains {courses} courses and {points} review points.',
  '恢复会替换{svc}中的 {n} 门课程、个人设置和全部学习记录。请先下载当前备份，确认文件已保存后再继续。':'Restoring replaces the {n} courses in {svc}, your personal settings and all study records. Download your current backup first, and continue only after confirming the file is saved.',
  '先下载当前备份':'Download current backup first',
  '已恢复个人备份。':'Personal backup restored.',
  '替换并恢复':'Replace & restore',
  '请选择非空且不超过 128 MiB 的 JSON 文件。':'Choose a non-empty JSON file no larger than 128 MiB.',
  '无法读取 JSON，请确认文件完整。':'Could not read the JSON. Make sure the file is complete.',

  /* —— 沉睡/临时模式提示（svc 占位） —— */
  '当前为临时模式，未连接{svc}，无法导出。':'Temporary mode — no connection to {svc}; export is unavailable.',
  '当前为临时模式，未连接{svc}。':'Temporary mode — no connection to {svc}.',

  /* —— 分享课程包弹层 —— */
  '将添加为独立课程，从零开始记录进度。同名课程会保留。共享资料只包含摘录，请自行核对内容。':'It will be added as a separate course, with progress starting from zero. A course with the same name is kept. Shared materials contain only excerpts — check the content yourself.',
  '共享课程':'Shared course',
  '课程摘录':'Course excerpt',
  '什么是「{title}」？':'What is 「{title}」?',
  '[资料]':'[material]',
  '部分考点或答案不完整，请先校对后再分享。':'Some review points or answers are incomplete. Proofread them before sharing.',
  '闪卡　{n}':'Flashcard: {n}',
  '答案　{n}':'Answer: {n}',
  '练习　{n}':'Practice: {n}',
  '选项　':'Options: ',
  '摘录 {n}　{quote}':'Excerpt {n}: {quote}',
  '观澜 · 分享课程':'Shelf · Share course',
  '分享时显示的课程名':'Course name shown when sharing',
  '仅导出考点、题目、答案和引文（课程包 v1 格式）。已移除原始文件、文件名、个人计划和练习记录。引文仍可能含姓名、学号等信息，请展开检查，仅分享有权分发的内容。':'Only review points, questions, answers and quotes are exported (course pack v1 format). Original files, file names, personal plans and practice records have been removed. Quotes may still contain names, student IDs and so on — expand them to check, and share only what you have the right to distribute.',
  '检查 {n} 个考点':'Review {n} review points',
  '下载课程包':'Download course pack',
  '知屿行舟-课程包-{name}':'ZhiYu-Voyage-course-pack-{name}',
  '已请求下载课程包。对方可在观澜导入。':'Course pack download requested. The other person can import it on Shelf.',
  '无法下载课程包，请检查浏览器权限。':'Could not download the course pack. Check browser permissions.',
});
