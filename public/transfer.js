'use strict';

// Personal backup / restore go through the local service. Shared course packages keep the v0.1 wire format.
(() => {
  const BACKUP = 'zhiyu-backup', COURSE = 'zhiyu-course', LIMIT = 128 * 1024 * 1024;
  // 分版话术（honest-polish D2 收尾/审计 ④）：云端不再让用户"重启本机服务"。
  const svc = () => (typeof svcName === 'function' ? svcName() : ((typeof localRuntime === 'function' && localRuntime()) ? t('本机服务') : t('服务器')));
  const fields = ['title','section','reason','body','question','answer','blank','key','quote'];
  const check = (test, msg='文件内容不完整或格式有误。') => { if (!test) throw Error(msg) };
  const record = value => {
    check(value && typeof value === 'object' && !Array.isArray(value));
    return value;
  };
  const array = (value, max, min=0) => {
    check(Array.isArray(value) && value.length >= min && value.length <= max);
    return value;
  };
  const text = (value, max=16384, optional=false) => {
    check(typeof value === 'string' && value.length <= max && (optional || value.trim().length));
    return value;
  };
  const num = (value, min=0, max=Number.MAX_SAFE_INTEGER) => {
    check(Number.isSafeInteger(value) && value >= min && value <= max);
    return value;
  };

  function studyContent(value) {
    record(value);
    const point = {};
    for (const key of fields) point[key] = text(value[key]);
    point.priority = num(value.priority,1,3);
    const options = array(value.choices,32).map(s => text(s));
    check(!options.length || (options.length > 1 && new Set(options).size === options.length &&
      options.includes(point.key)), '选择题的选项与正确答案不匹配。');
    point.choices = options;
    return point;
  }

  async function exportBackup() {
    if (volatile) return notify(t('当前为临时模式，未连接{svc}，无法导出。',{svc:svc()}));
    try {
      const data = await apiGet('/api/backup');
      download(t('知屿行舟-个人备份-{date}',{date:dateKey()}), data);
      notify('已请求下载完整备份，含原文和练习记录，请妥善保管。',4500);
    } catch (e) {
      notify(e.message || '无法下载个人备份，请检查浏览器权限和可用空间。');
    }
  }

  async function applyImport(json, message) {
    try {
      const ws = await api('/api/backup/import', json);
      dropPointStudy(); // 恢复/导入整表替换：同 id 考点的内容可能不同，全量作废题库缓存
      dropSourceText(); // 资料正文同理（offline-mode 调研发现的既有缺口）：同 id 资料的页面内容可能已变，
                        // 不作废就会拿旧正文当新正文渲染；无参=整表清，连离线镜像一起作废（D3）
      state = ws;
      ui.scope='all'; ui.panel='points'; ui.wrongCourse='all';
      if (typeof timer !== 'undefined') clearInterval(timer);
      practice=undefined;
      const destination = json.kind === COURSE && ws.courses[0] ? 'course/' + ws.courses[0].id : 'home';
      navigate(destination);
      notify(message, 4200);
    } catch (e) {
      notify(e.message || '导入失败，请检查文件格式。', 5000);
    }
  }

  function previewImport(json) {
    check(record(json) && [BACKUP, COURSE].includes(json.kind) && [1, 2].includes(json.version),
      '请使用知屿行舟导出的个人备份或课程包。');
    const data = record(json.data);
    if (json.kind === COURSE) {
      check(json.version === 1, '请使用知屿行舟导出的个人备份或课程包。');
      const n = Array.isArray(data.points) ? data.points.length : 0;
      confirmBox('导入共享课程', '<p><strong>'+h(String(data.name || ''))+'</strong>　'+h(t('{n} 个考点',{n}))+'</p>'+
        '<p>'+h(t('将添加为独立课程，从零开始记录进度。同名课程会保留。共享资料只包含摘录，请自行核对内容。'))+'</p>',
        () => applyImport(json, '已添加共享课程。'), '添加课程');
      return;
    }
    const courses = Array.isArray(data.courses) ? data.courses : [];
    const count = courses.reduce((n,c) => n + (Array.isArray(c?.points) ? c.points.length : 0), 0);
    confirmBox('恢复个人备份',
      '<p>'+h(t('备份属于「{name}」，包含 {courses} 门课程、{points} 个考点。',{name:String(data.name || '同学'),courses:courses.length,points:count}))+'</p>'+
      '<p class="note">'+h(t('恢复会替换{svc}中的 {n} 门课程、个人设置和全部学习记录。请先下载当前备份，确认文件已保存后再继续。',{svc:svc(),n:state.courses.length}))+'</p>'+
      btn('transfer-snapshot','先下载当前备份','download','soft','id="transfer-snapshot"'),
      () => applyImport(json, '已恢复个人备份。'), '替换并恢复', true);
    $('#transfer-snapshot').onclick = exportBackup;
  }

  function chooseRestore() {
    if (volatile) return notify(t('当前为临时模式，未连接{svc}。',{svc:svc()}));
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'application/json,.json'; input.hidden = true;
    input.oncancel = () => input.remove();
    input.onchange = async () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) return;
      try {
        check(file.size > 0 && file.size <= LIMIT, '请选择非空且不超过 128 MiB 的 JSON 文件。');
        let json;
        try { json = JSON.parse(await file.text()) }
        catch { throw Error('无法读取 JSON，请确认文件完整。') }
        previewImport(json);
      } catch (error) {
        notify(error.message || '导入失败，请检查文件格式。', 5000);
      }
    };
    (modal.open ? modal : document.body).append(input);
    input.click();
  }

  function shareCourse(c) {
    if (!c?.points.length) return notify('这门课尚无可分享的考点。');
    // The extraction engine may use a file's shortened stem as a chapter title.
    // Remove that fallback as well as explicit file names from the shared fields.
    const chapters = new Set(), files = [];
    for (const src of c.sources) {
      const stem = src.name.replace(/\.[a-z0-9]{1,6}$/i,'');
      chapters.add(src.name); chapters.add(stem);
      if (stem.length > 36) chapters.add(stem.slice(0,36).trim());
      if (stem.length > 50) chapters.add(stem.slice(0,49).trim()+'…');
      if (src.name !== stem) files.push(src.name);
    }
    const clean = value => {
      if (!value.includes('.')) return value;
      for (const file of files) value = value.replaceAll(file,t('[资料]'));
      return value;
    };
    const title = chapters.has(c.name) ? t('共享课程') : clean(c.name);
    let points;
    try {
      points = c.points.map(item => {
        const key = String(item.key || item.title || '').trim() || item.title;
        let choices = (item.choices || []).map(String).filter(Boolean);
        if (choices.length && (!choices.includes(key) || choices.length < 2 || new Set(choices).size !== choices.length)) choices = [];
        const body = String(item.body || '').trim() || key;
        let blank = String(item.blank || '').trim();
        if (!blank) blank = key && body.includes(key) ? body.replace(key, '____') : body + ' ____';
        if (!blank.includes('____')) blank = body + ' ____';
        const point = {
          title: item.title, section: item.section || t('课程摘录'),
          reason: item.reason || (item.origin === 'ai' ? t('AI 生成') : t('本地整理')),
          body, question: item.question || t('什么是「{title}」？',{title:item.title}), answer: item.answer || body,
          blank, key: item.key || key, choices, quote: item.quote || body, priority: item.priority || 2,
        };
        if (chapters.has(point.section)) point.section = t('课程摘录');
        for (const field of fields) point[field] = clean(point[field]);
        point.choices = point.choices.map(clean);
        return studyContent(point);
      });
    } catch {
      return notify('部分考点或答案不完整，请先校对后再分享。');
    }
    const rows = points.map((p,i) =>
      '<details><summary><strong>'+h(p.title)+'</strong></summary><div class="prose">'+
      '<p class="muted">'+h(p.section)+' · '+h(p.reason)+'</p><p>'+h(p.body)+'</p>'+
      '<p>'+h(t('闪卡　{n}',{n:p.question}))+'<br>'+h(t('答案　{n}',{n:p.answer}))+'</p><p>'+h(t('练习　{n}',{n:p.blank}))+
      (p.choices.length?'<br>'+h(t('选项　'))+p.choices.map(h).join(' / '):'')+'<br>'+h(t('答案　{n}',{n:p.key}))+'</p>'+
      '<p>'+h(t('摘录 {n}　{quote}',{n:i+1,quote:p.quote}))+'</p></div></details>').join('');
    pop('观澜 · 分享课程','<div class="stack" style="overflow-wrap:anywhere">'+
      '<label class="field">'+h(t('分享时显示的课程名'))+'<input id="transfer-title" maxlength="36" value="'+h(title)+'"></label>'+
      '<p class="note">'+h(t('仅导出考点、题目、答案和引文（课程包 v1 格式）。已移除原始文件、文件名、个人计划和练习记录。引文仍可能含姓名、学号等信息，请展开检查，仅分享有权分发的内容。'))+'</p>'+
      '<strong>'+h(t('检查 {n} 个考点',{n:points.length}))+'</strong><div style="max-height:36vh;overflow:auto">'+rows+'</div>'+
      '<div class="actions">'+btn('close','取消','','soft')+
      btn('transfer-save','下载课程包','download','primary','id="transfer-save"')+'</div></div>');
    $('#transfer-save').onclick = () => {
      const name = clean($('#transfer-title').value.trim());
      if (!name || name.length>36) return notify('请填写不超过 36 个字的课程名。');
      try {
        const file = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'-').slice(0,60);
        download(t('知屿行舟-课程包-{name}',{name:file}),{kind:COURSE,version:1,data:{name,cover:c.cover,points}});
        closeModal();
        notify('已请求下载课程包。对方可在观澜导入。');
      } catch {
        notify('无法下载课程包，请检查浏览器权限。');
      }
    };
  }

  Object.assign(globalThis,{exportBackup,chooseRestore,shareCourse});
})();
