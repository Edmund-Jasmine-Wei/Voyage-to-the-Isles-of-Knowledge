'use strict';
/* 首屏加速契约（第三轮）：
   —— index.html 启动脚本全部 defer（并行下载、按序执行），不阻塞解析；
   —— 首屏只留核心与首页模块：行海（sea/constellation）、法庭（debate/boost）、记忆潮汐样式（tide.css）、
      练习室皮肤与组件（study 组：compass/folio 的 JS+CSS）、航线卡（route 组）全部按路由/首次动作按需加载；
   —— tutor.js 拆为两层：ai-client.js 首屏常驻（练习换题/导入补全/错题变式/行海提问依赖），
      tutor.js 只含抽屉与工具、首次点开助手时才加载；boost.js 必须在 debate.js 之后（顶层包装 dbInit/renderDebate）；
   —— app.js 对未加载状态变量做 typeof 防护，助手/航线卡入口走 openTutorLazy / openRouteCardLazy / openRouteImportLazy；
   —— 懒加载资源均在 sw.js 预缓存清单（CACHE 随新增 ai-client.js 滚动到 v20，回访瞬时打开改 cache-first 滚到 v21），
      离线打开对应功能不掉链子；
   —— 回访瞬时打开：SW 对预缓存资源 cache-first（导航仍 network-first + 新构建号窗口退回网络），
      index.html 的 zhiyu-build 与 CACHE 同名；应用层 initDB({swr:true}) 先出本账号快照再后台刷新。
   —— 首屏第四轮：imports.js（导入/建课/校对）首次触发才经 route-assets imports 组加载；
      weekly.js（45KB 周航迹）移出首屏，#weekly 由 weekly 组直载、首页渲染后空闲补载脚本填入 #weekly-slot；
      两者仍在 SW 预缓存清单（离线可用），CACHE 滚号 v22。
   —— 首屏第五轮：focus 整组（focus.css 78KB + focus.js 81KB）移出首屏，专注偏好已开时 boot 先载、
      默认休闲模式首屏后空闲补载并补挂入口；core.js 拆出离线写队列 outbox.js（入队/补传/队列清单），
      首屏并行预取、渲染后到齐即触发 outboxBoot，apiWrite 离线路径有 ensureOutboxReady 兜底。
      全部仍在 SW 预缓存清单，CACHE 滚号 v23。
   —— 首屏第六轮：generate.js（课程/行海/图志学习页共用）与 imports.css / prism.css / boost.css 移出首屏，
      分别挂进 course/sea/atlas、imports、prism、debate/lobby/game 路由组按需加载（首屏少 3 CSS + 1 JS），
      资源仍在 SW 预缓存清单，CACHE 滚号 v38。
   —— 首屏第八轮：离线快照层（镜像成对读取/快照回灌/本课离线下载/SWR 后台刷新）从 core.js 拆出 offline.js
      （route-assets offline 组），首屏并行预取、SWR 等它就绪、离线下载入口 ensureOfflineReady 兜底；
      initDB 命中快照/离线态时先补载再回灌，加载失败跳过回灌不挡快照渲染。资源仍在 SW 预缓存清单，CACHE 滚号 v41。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const pub = n => fs.readFileSync(path.join(__dirname, '../public', n), 'utf8');
const exists = n => fs.existsSync(path.join(__dirname, '../public', n));

test('index.html：启动脚本全部 defer，路由专属样式与重脚本不在首屏下发', () => {
  const html = pub('index.html');
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
  assert.ok(scripts.length >= 11 && scripts.length <= 20, '启动脚本数量异常: ' + scripts.length);
  assert.equal((html.match(/<script /g) || []).length, scripts.length, '只允许外链脚本，不允许内联阻塞脚本');
  const blocking = [...html.matchAll(/<script (?![^>]*\bdefer\b)[^>]*src="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(blocking, [], '以下启动脚本缺少 defer：' + blocking.join(', '));
  for (const gone of ['debate.js', 'boost.js', 'sea.js', 'constellation.js', 'route.js', 'compass.js', 'folio.js', 'tutor.js', 'imports.js', 'weekly.js', 'connections.js', 'transfer.js', 'prism.js', 'focus.js', 'outbox.js', 'offline.js', 'generate.js', 'practice.js']) {
    assert.ok(!scripts.includes(gone), gone + ' 应改为按需加载，不应出现在首屏脚本里');
  }
  assert.ok(scripts.includes('ai-client.js'), 'ai-client.js 必须随首屏（练习/导入/错题/行海共用其 AI 导出）');
  for (const s of scripts) assert.ok(exists(s), 'index.html 引用了不存在的脚本 ' + s);
  for (const css of ['debate.css', 'sea.css', 'constellation.css', 'tide.css', 'route.css', 'compass.css', 'folio.css', 'imports.css', 'prism.css', 'boost.css', 'quiz.css']) {
    assert.ok(!html.includes('href="' + css + '"'), css + ' 应改为按需加载，不应阻塞首屏渲染');
  }
  // 首屏第六轮：三项懒加载样式 + generate.js 不再占首屏请求
  assert.equal([...html.matchAll(/<link rel="stylesheet"[^>]*href="([^"]+)"/g)].length, 6, '首屏样式只留 6 份（含 theme-bridge）');
  assert.ok(!scripts.includes('generate.js'), 'generate.js 随课程/行海/图志路由加载');
  // 首屏第七轮：practice.js + quiz.css 移出首屏，非练习路由入口经 withQuizLoad 先补 practice 组
  assert.ok(!scripts.includes('practice.js'), 'practice.js 随练习/错题/行海组按需加载');
  assert.ok(!html.includes('href="quiz.css"'), 'quiz.css 随 practice/study 组按需加载');
  assert.match(pub('core.js'), /function withQuizLoad\(/, 'withQuizLoad 懒加载壳必须存在');
  // 首屏第五轮：专注模式整组（focus.css 78KB + focus.js 81KB）移出关键路径，按 focus 组懒加载。
  assert.doesNotMatch(html, /href="focus\.css"|src="focus\.js"/, 'focus.css 与 focus.js 不再随首屏下发');
  // 顺序不变量：核心 → AI 基础 → 工作区 → 路由资源 → 应用
  const at = s => scripts.indexOf(s);
  for (const s of ['core.js', 'ai-client.js', 'workspace.js', 'fragments.js', 'route-assets.js', 'app.js']) {
    assert.ok(at(s) > -1, '首屏缺少 ' + s);
  }
  assert.ok(at('core.js') < at('ai-client.js') && at('ai-client.js') < at('workspace.js'));
  assert.ok(at('core.js') < at('ai-client.js'), 'AI 基础依赖 core 导出');
  assert.ok(at('workspace.js') < at('route-assets.js') && at('route-assets.js') < at('app.js'));
});

test('首屏第七轮：practice 懒加载守卫与入口接线（可重入复位）', () => {
  const app = pub('app.js');
  assert.match(app, /if\(typeof timer!=='undefined'\)clearInterval\(timer\);/, 'practice.js 未加载时 render 不得裸引用 timer');
  assert.match(app, /if\(parts\[0\]==='study'&&\(typeof practice==='undefined'\|\|!practice\|\|practice\.c\.id!==parts\[1\]\)\)return 'course';/, '无效或刷新后的 study 路由先映射 course 以加载课程样式与 generate.js');
  assert.match(app, /case 'study':return withQuizLoad\(el,\(\)=>launchStudy\(c,d\.mode,p\)\);/);
  assert.match(app, /case 'study-type':return withQuizLoad\(el,\(\)=>launchTypeStudy\(c,d\.type\)\);/);
  assert.match(app, /case 'sea-study':return withQuizLoad\(el,studyPath\);/);
  assert.doesNotMatch(app, /withStudyLoad\(el,\(\)=>launchStudy/, '所有开始练习入口都要先补 practice 组');
  assert.doesNotMatch(pub('atlas.js'), /withStudyLoad\(el,\(\)=>launchStudy/, '图志入口先补 practice 组');
  assert.match(pub('focus.js'), /withQuizLoad\(testBtn, \(\) => launchStudy/, '专注模式测验先补 practice 组');
  assert.match(pub('workbook.js'), /case 'card':return withQuizLoad\(target,\(\)=>launchStudy/, '错题闪卡先补 practice 组');
});

test('route-assets：路由/按需分组齐全，法庭组 boost 在 debate 之后，SW 预缓存齐全且滚号 v23', () => {
  const ra = pub('route-assets.js');
  assert.match(ra, /sea:\{css:\['sea\.css','constellation\.css'\],js:\['generate\.js','practice\.js','connections\.js','sea\.js','constellation\.js'\]\}/, '海图依赖 SeaGraph 随行海组加载（含生成面板与练习脚本）');
  for (const page of ['debate', 'lobby', 'game']) {
    assert.match(ra, new RegExp(page + ":\\{css:\\['debate\\.css','boost\\.css'\\],js:\\['debate\\.js','boost\\.js'\\]\\}"),
      page + ' 组应含 debate.css、boost.css、debate.js、boost.js');
  }
  assert.match(ra, /atlas:\{css:\[\],js:\['generate\.js','ae-kit\.js','atlas\.js'\],shadowCss:\['atlas\.css'\]\}/, '图志组带生成面板脚本');
  assert.match(ra, /course:\{css:\['sea\.css'\],js:\['generate\.js'\]\}/, '课程页按需加载 generate.js');
  assert.match(ra, /tide:\{css:\['tide\.css'\],js:\[\]\}/, '记忆潮汐样式只在 tide 路由加载');
  assert.match(ra, /route:\{css:\['route\.css'\],js:\['prism\.js','route\.js'\]\}/, '航线卡按需加载（含 prismSplit 依赖）');
  assert.match(ra, /tutor:\{css:\[\],js:\['tutor\.js'\]\}/, '助手抽屉首次点开才加载');
  assert.match(ra, /prism:\{css:\['prism\.css'\],js:\['prism\.js'\]\}/, '棱镜对照首次触发才加载（样式随组）');
  assert.match(ra, /transfer:\{css:\[\],js:\['transfer\.js'\]\}/, '备份/导入备份/分享首次触发才加载');
  assert.match(ra, /weekly:\{css:\[\],js:\['weekly\.js'\]\}/, '周航迹路由组带 weekly.js 按需脚本');
  assert.match(ra, /imports:\{css:\['imports\.css'\],js:\['imports\.js'\]\}/, '导入/建课/校对组带 imports.css 与 imports.js 按需加载');
  assert.match(ra, /focus:\{css:\['focus\.css'\],js:\['focus\.js'\]\}/, '专注模式样式与脚本整组按需加载');
  assert.match(ra, /outbox:\{css:\[\],js:\['outbox\.js'\]\}/, '离线写队列 outbox 按需加载');
  assert.match(ra, /offline:\{css:\[\],js:\['offline\.js'\]\}/, '离线快照层 offline 按需加载');
  assert.match(ra, /practice:\{css:\['quiz\.css'\],js:\['practice\.js'\]\}/, 'practice 按需组带 quiz.css 与 practice.js');
  assert.match(ra, /study:\{css:\['quiz\.css','compass\.css','folio\.css'\],js:\['practice\.js','compass\.js','folio\.js','practice-templates\.js','practice-room\.js'\],shadowCss:/, '练习室组带 practice/compass/folio 的 JS 与 CSS');
  assert.match(ra, /wrong:\{css:\['workbook\.css','zhujuan\.css'\],js:\['practice\.js','workbook\.js','zhujuan\.js'\]\}/, '错题组带 practice.js');
  assert.match(ra, /practice:'lang\/en\.study\.js'/, 'practice 组语言表复用 en.study.js');
  const cssList = [...ra.matchAll(/'([\w.-]+\.css)'/g)].map(m => m[1]);
  const jsList = [...ra.matchAll(/'([\w.-]+\.js)'/g)].map(m => m[1]);
  for (const f of [...cssList, ...jsList]) assert.ok(exists(f), 'GROUPS 引用了不存在的资源 ' + f);
  const sw = pub('sw.js');
  assert.match(sw, /const CACHE = 'zhiyu-static-v43';/);
  assert.match(sw, /store\.add\(new Request\(url, \{ cache: 'reload' \}\)\)/, 'SW 预缓存安装绕过 HTTP 缓存：发版零滞后');
  assert.match(sw, /fetch\(req, shellStale \? \{ cache: 'reload' \} : undefined\)/, '发布窗口 network-first 同样绕过 HTTP 缓存');
  for (const f of ["'ai-client.js'", "'sea.js'", "'constellation.js'", "'debate.js'", "'boost.js'", "'tutor.js'", "'route.js'", "'compass.js'", "'folio.js'", "'imports.js'", "'weekly.js'", "'connections.js'", "'transfer.js'", "'prism.js'", "'outbox.js'", "'offline.js'", "'focus.js'", "'generate.js'", "'practice.js'",
    "'sea.css'", "'constellation.css'", "'debate.css'", "'imports.css'", "'prism.css'", "'boost.css'", "'route.css'", "'compass.css'", "'folio.css'", "'tide.css'", "'focus.css'", "'quiz.css'"]) {
    assert.ok(sw.includes(f), 'sw.js 预缓存缺少懒加载资源 ' + f);
  }
});

test('懒加载接线：未加载状态变量有 typeof 防护，助手与航线卡入口先取脚本再执行', () => {
  const app = pub('app.js');
  assert.match(app, /if\(page!=='sea'&&typeof seaVisit!=='undefined'\)seaVisit=null;/);
  assert.match(app, /if\(route\[0\]!=='debate'&&typeof debate!=='undefined'\)debate=null;/);
  assert.match(app, /async function openTutorLazy\(c,p\)\{[\s\S]*?ensureRouteAssets\('tutor'\)[\s\S]*?typeof openTutor!=='function'[\s\S]*?return openTutor\(c,p\)/);
  assert.match(app, /async function openRouteCardLazy\(tid\)\{[\s\S]*?ensureRouteAssets\('route'\)[\s\S]*?return openRouteCard\(tid\)/);
  assert.match(app, /async function openRouteImportLazy\(\)\{[\s\S]*?ensureRouteAssets\('route'\)[\s\S]*?return openRouteImport\(\)/);
  assert.match(app, /case 'ai':return openTutorLazy\(c,p\);/);
  assert.match(app, /case 'route-open':return openRouteCardLazy\(d\.t\);/);
  assert.match(app, /case 'route-import':return openRouteImportLazy\(\);/);
  assert.ok(!/case 'ai':return openTutor\(/.test(app), '不再直接调用可能尚未加载的 openTutor');
  // 行海/法庭/大厅的入口仍走路由渲染，不绕过 ensureRouteAssets
  assert.match(app, /page==='sea'\?seaView\(c\)/);
  assert.match(app, /page==='debate'\?debateView\(\)/);
  assert.match(app, /window\.addEventListener\('hashchange',async\(\)=>\{[\s\S]*?await ensureHashAssets\(\)/);
  assert.match(pub('route-assets.js'), /async function ensureRouteAssets\(page\)\{/);
});

test('首屏第四轮：imports.js 首次触发懒加载，weekly.js 路由直载 + 首页空闲补卡', () => {
  const app = pub('app.js');
  const ws = pub('workspace.js');
  const focus = pub('focus.js');
  // imports.js：入口统一先 ensureImportsLazy，再动态调用全局函数
  assert.match(app, /function ensureImportsLazy\(\)\{[\s\S]*?ensureRouteAssets\('imports'\)[\s\S]*?typeof importDialog==='function'&&typeof courseSettings==='function'&&typeof editPoint==='function'/);
  assert.match(app, /async function openImportsLazy\(kind,el,arg1,arg2\)\{[\s\S]*?if\(!\(await ensureImportsLazy\(\)\)\)return;[\s\S]*?if\(kind==='settings'\)return courseSettings\(arg1\);[\s\S]*?return importDialog\(!!arg1,arg2\);/);
  assert.match(app, /case 'new':return openImportsLazy\('settings',el\);/);
  assert.match(app, /case 'course-menu':return openImportsLazy\('settings',el,c\);/);
  assert.match(app, /case 'import':return openImportsLazy\('dialog',el\);/);
  assert.match(app, /case 'paste':return openImportsLazy\('dialog',el,true\);/);
  assert.match(app, /case 'add':return openImportsLazy\('dialog',el,false,c\);/);
  assert.match(app, /case 'edit-point':return p&&withStudyLoad\(el,\(\)=>ensurePointStudy\(c\.id,p\.id\)\s*\.then\(\(\)=>ensureImportsLazy\(\)[\s\S]*?if\(ok\)return editPoint\(c,p\)/);
  assert.ok(!/case 'import':return importDialog\(/.test(app), '不再直接调用可能尚未加载的 importDialog');
  assert.ok(!/case 'new':return courseSettings\(/.test(app), '不再直接调用可能尚未加载的 courseSettings');
  // weekly.js：首页占位槽 + 空闲补卡；专注模式同步补刷
  assert.match(ws, /<div id="weekly-slot">\$\{typeof weeklyCardHtml==='function'\?weeklyCardHtml\(computeWeekly\(state,dateKey\(\)\),\{href:'#weekly',compact:true\}\):''\}<\/div>/);
  assert.match(app, /function applyWeeklyLazy\(\)\{[\s\S]*?const slot=document\.getElementById\('weekly-slot'\);[\s\S]*?slot\.innerHTML=weeklyCardHtml\(computeWeekly\(state,dateKey\(\)\),\{href:'#weekly',compact:true\}\)/);
  assert.match(app, /function scheduleWeeklyLazy\(\)\{[\s\S]*?weeklyLazyScheduled[\s\S]*?requestIdleCallback\(run,\{timeout:1200\}\)/);
  assert.match(app, /if\(page==='home'\)scheduleWeeklyLazy\(\);/);
  assert.ok((app.match(/scheduleWeeklyLazy\(\);/g) || []).length >= 3, 'boot/retryBoot/render 均要能调度周航迹补载');
  assert.match(focus, /if \(typeof scheduleWeeklyLazy === 'function'\) scheduleWeeklyLazy\(\);/);
  // transfer.js / prism.js：同样走首次触发懒加载
  assert.match(app, /function ensureTransferLazy\(\)\{[\s\S]*?ensureRouteAssets\('transfer'\)[\s\S]*?typeof exportBackup==='function'&&typeof chooseRestore==='function'&&typeof shareCourse==='function'/);
  assert.match(app, /async function openTransferLazy\(kind,el,arg\)\{[\s\S]*?if\(kind==='backup'\)return exportBackup\(\);[\s\S]*?if\(kind==='restore'\)return chooseRestore\(\);[\s\S]*?return shareCourse\(arg\);/);
  assert.match(app, /case 'backup':return openTransferLazy\('backup',el\);/);
  assert.match(app, /case 'restore':return openTransferLazy\('restore',el\);/);
  assert.match(app, /case 'share':return openTransferLazy\('share',el,c\);/);
  assert.match(app, /async function openPrismLazy\(tid\)\{[\s\S]*?ensureRouteAssets\('prism'\)[\s\S]*?return openPrism\(tid\)/);
  assert.match(app, /case 'open-prism':return openPrismLazy\(d\.t\);/);
  assert.ok(!/case 'backup':return exportBackup\(/.test(app) && !/case 'open-prism':return openPrism\(/.test(app), '不再直接调用可能尚未加载的分享/棱镜入口');
  // 页面分支仍等待 route-assets 组加载完再渲染（hashchange/boot 不绕过 ensureHashAssets）
  assert.match(app, /page==='weekly'\?weeklyPageHtml\(/);
  assert.match(app, /window\.addEventListener\('hashchange',async\(\)=>\{[\s\S]*?await ensureHashAssets\(\)/);
});

test('首屏第五轮：focus 整组与 outbox.js 懒加载，补传延迟到模块到齐、apiWrite 有补载兜底', () => {
  const app = pub('app.js');
  const core = pub('core.js');
  const outbox = pub('outbox.js');
  const focus = pub('focus.js');
  assert.ok(outbox.includes('async function outboxPush(') && outbox.includes('async function outboxBoot(') && outbox.includes('function askPendingOutbox('), 'outbox.js 承接离线写队列全套');
  assert.ok(!/async function outboxPush\(/.test(core) && !/async function outboxBoot\(/.test(core) && !/function askPendingOutbox\(/.test(core), 'outbox 已从 core.js 拆出');
  assert.match(core, /async function ensureOutboxReady\(\)\{[\s\S]*?ensureRouteAssets\('outbox'\)[\s\S]*?typeof outboxPush==='function'/);
  assert.match(core, /if\(!\(await ensureOutboxReady\(\)\)\)throw e;/);
  assert.match(core, /if\(!\(await ensureOutboxReady\(\)\)\)\{const e=Error\(t\('离线队列尚未就绪，请稍后重试。'\)\)/);
  assert.match(core, /if\(typeof ensureOutboxReady==='function'\)await ensureOutboxReady\(\);/);
  assert.match(app, /function ensureOutboxLazy\(\)\{[\s\S]*?ensureRouteAssets\('outbox'\)[\s\S]*?typeof outboxBoot==='function'/);
  assert.match(app, /function bootOutbox\(\)\{[\s\S]*?ensureOutboxLazy\(\)\.then\(ok=>\{if\(ok&&typeof outboxBoot==='function'\)try\{outboxBoot\(\)\}catch\{\}\}\)/);
  assert.ok((app.match(/bootOutbox\(\);/g) || []).length >= 2, 'boot 与 retryBoot 均经 bootOutbox 触发补传');
  assert.ok((app.match(/ensureOutboxLazy\(\);/g) || []).length >= 2, 'boot 并行预取 outbox.js');
  assert.match(app, /if\(typeof ensureOutboxLazy==='function'&&!guest\)await ensureOutboxLazy\(\);/);
  // focus 整组懒加载：偏好已开 boot 先载；休闲模式空闲补载后补挂入口/套用专注
  assert.match(app, /async function ensureFocusForPref\(\)\{[\s\S]*?pref\('focus'\)==='1'[\s\S]*?ensureRouteAssets\('focus'\)/);
  assert.match(app, /function scheduleFocusLazy\(\)\{[\s\S]*?requestIdleCallback\(run,\{timeout:800\}\)/);
  assert.match(app, /if\(typeof pref==='function'&&pref\('focus'\)==='1'\)\{if\(typeof render==='function'\)render\(false\)\}\s*else if\(typeof header==='function'\)header\(\);/);
  assert.match(app, /ensureHashAssets\(\)\.catch\(err=>\{assetFailure=err\}\),ensureFocusForPref\(\)\]/);
  assert.match(app, /scheduleFocusLazy\(\);/);
  assert.ok(!focus.includes('focusSheet.media'), 'focus.js 不再依赖首屏 media=print 翻转变通');
});

test('首屏第八轮：离线快照层拆出 offline.js 按需加载，initDB/SWR/离线下载有补载兜底', () => {
  const app = pub('app.js');
  const core = pub('core.js');
  const offline = pub('offline.js');
  const html = pub('index.html');
  for (const token of ['function idbPairEntries(', 'function offlineMirrorStudy(', 'function offlineMirrorText(',
    'async function restoreOfflineStudy(', 'async function downloadCourseOffline(',
    'function swrCanSilentApply(', 'function swrScheduleRetry(', 'async function swrRevalidateWork(', 'function swrRevalidate(']) {
    assert.ok(offline.includes(token), 'offline.js 应承接 ' + token);
  }
  for (const gone of ['function idbPairEntries(', 'function offlineMirrorStudy(', 'function offlineMirrorText(',
    'async function restoreOfflineStudy(', 'async function downloadCourseOffline(',
    'function swrCanSilentApply(', 'function swrScheduleRetry(', 'async function swrRevalidateWork(', 'function swrRevalidate(']) {
    assert.ok(!core.includes(gone), gone + ' 已从 core.js 拆出');
  }
  // 公共底座留在首屏：IDB 壳、账号键、镜像写口、快照可读性判断、outbox 计数与白名单
  for (const keep of ['function openOffline(', 'function idbRun(', 'function idbPut(', 'function idbGet(', 'function idbDelPrefix(',
    'function mirrorGet(', 'function offlineDrop(', 'function outboxRows(', 'function swrSnapshotUsable(', 'async function swrLoadStale(', 'function outboxRoute(']) {
    assert.ok(core.includes(keep), keep + ' 应留在 core.js');
  }
  assert.match(core, /async function ensureOfflineReady\(\)\{[\s\S]*?ensureRouteAssets\('offline'\)[\s\S]*?typeof restoreOfflineStudy==='function'&&typeof downloadCourseOffline==='function'&&typeof swrRevalidate==='function'/);
  assert.ok((core.match(/if\(await ensureOfflineReady\(\)\)await restoreOfflineStudy\(\);/g) || []).length >= 2, 'initDB 的快照/离线分支先补载再回灌，失败跳过不挡快照渲染');
  assert.doesNotMatch(core, /\n\s+await restoreOfflineStudy\(\);/, 'core 的 restore 调用必须经 ensureOfflineReady 守卫');
  assert.match(app, /function ensureOfflineLazy\(\)\{[\s\S]*?ensureRouteAssets\('offline'\)[\s\S]*?typeof restoreOfflineStudy==='function'&&typeof downloadCourseOffline==='function'&&typeof swrRevalidate==='function'/);
  assert.ok((app.match(/ensureOfflineLazy\(\);/g) || []).length >= 2, 'boot 与 retryBoot 并行预取 offline.js');
  assert.match(app, /async function swrAfterRender\(\)\{[\s\S]*?if\(typeof swrPending==='undefined'\|\|!swrPending\)return;[\s\S]*?await ensureOfflineLazy\(\);[\s\S]*?swrRevalidate\(\)/);
  assert.match(app, /async function downloadOfflineLazy\(c\)\{[\s\S]*?await ensureOfflineReady\(\)[\s\S]*?return downloadCourseOffline\(c\);/);
  assert.ok(app.includes("case 'download-offline':return withStudyLoad(el,()=>downloadOfflineLazy(c),"), '离线下载入口先补载 offline.js');
  assert.ok(!/<script src="offline\.js"/.test(html), 'offline.js 不得进首屏脚本标签');
  assert.ok(!html.includes('offline.js'), 'index.html 不直链 offline.js');
});

test('tutor 拆分：AI 基础函数随首屏 ai-client.js，抽屉脚本只含助手与工具并按需加载', () => {
  const ai = pub('ai-client.js');
  const tutor = pub('tutor.js');
  for (const token of ['globalThis.aiAsk = ask;', 'globalThis.aiAskStream = askStream;',
    'globalThis.enrichPoint = async function enrichPoint(c, p) {',
    'globalThis.aiInterpretSource = async function interpretSource(c, s, pg, quote) {',
    'globalThis.variantFromReply = variantFromReply;',
    'globalThis.variantQuestion = async function variantQuestion(c, p, q) {']) {
    assert.ok(ai.includes(token), 'ai-client.js 导出缺失: ' + token);
  }
  for (const token of ["const ask = globalThis.aiAsk, askStream = globalThis.aiAskStream;", 'globalThis.openTutor = function openTutor(c, p) {']) {
    assert.ok(tutor.includes(token), 'tutor.js 缺少: ' + token);
  }
  for (const gone of ['async function ask(', 'async function askStream(', 'globalThis.aiInterpretSource', 'variantFromReply', 'variantQuestion']) {
    assert.ok(!tutor.includes(gone), '抽屉脚本不应再携带 AI 基础实现: ' + gone);
  }
  assert.ok(tutor.length < ai.length * 10, '体积异常：抽屉（懒加载）不应膨胀到 AI 基础客户端的 10 倍');
  for (const [file, token] of [['practice.js', 'globalThis.variantQuestion'], ['imports.js', 'await enrichPoint(c,p)'], ['sea.js', 'globalThis.aiAsk'], ['workbook.js', 'globalThis.variantQuestion']]) {
    assert.ok(pub(file).includes(token), file + ' 依赖 ai-client.js 导出 ' + token);
  }
  // 练习室按需组的组件仍被 practice.js 引用（组加载后可用）
  assert.ok(pub('practice.js').includes('compassView()'));
  assert.ok(pub('practice.js').includes('folioView(practice)'));
});

test('首屏图片体积上限：英雄图/焦点图/品牌图/星图已压缩，防回涨', () => {
  const size = f => fs.statSync(path.join(__dirname, '../public/assets/', f)).size;
  const limits = { 'coast.webp': 90 * 1024, 'voyage.webp': 48 * 1024, 'logo-mark.png': 16 * 1024, 'atlas-map.webp': 320 * 1024 };
  for (const [f, max] of Object.entries(limits)) {
    const bytes = size(f);
    assert.ok(bytes > 1024 && bytes <= max, f + ' 体积 ' + bytes + ' 超过上限 ' + max + '（请保持压缩后的版本）');
  }
  // 首页英雄区与焦点卡的背景图仍由 CSS 引用，且都在 SW 预缓存清单里
  assert.ok(pub('home.css').includes("assets/coast-1440.webp"));
  assert.ok(pub('home.css').includes("assets/coast-960.webp"));
  assert.ok(pub('focus.css').includes("assets/voyage.webp"));
  const sw = pub('sw.js');
  for (const f of ['assets/coast.webp', 'assets/voyage.webp', 'assets/atlas-map.webp', 'assets/logo-mark.png']) {
    assert.ok(sw.includes("'" + f + "'"), 'sw.js 预缓存缺少 ' + f);
  }
});

test('回访瞬时打开契约：SW 预缓存 cache-first、发布窗口退回网络、index 构建号与 CACHE 同步、启动走 SWR', () => {
  const sw = pub('sw.js');
  const html = pub('index.html');
  const cache = /const CACHE = '([^']+)';/.exec(sw);
  assert.ok(cache, 'sw.js 必须声明 CACHE');
  const build = /<meta name="zhiyu-build" content="([^"]+)">/.exec(html);
  assert.ok(build, 'index.html 必须声明 zhiyu-build 构建号（供 SW 判断发布窗口）');
  assert.equal(build[1], cache[1], 'index.html 的 zhiyu-build 必须与 sw.js CACHE 同名（发版滚号同步）');
  assert.match(sw, /const PRECACHED = new Set\(PRECACHE\.filter/, 'SW 必须由预缓存清单派生 cache-first 白名单');
  assert.match(sw, /if \(PRECACHED\.has\(url\.pathname\) && !shellStale\) \{\s*e\.respondWith\(caches\.match\(url\.pathname\)\.then\(hit => hit \|\| networkFirst\(e\.request\)\)\)/, '预缓存资源走 cache-first，缺失才回网络');
  assert.match(sw, /shellStale = !!\(m && m\[1\] !== CACHE\)/, '导航发现新构建号时置发布窗口标志，退回网络取新版');
  assert.match(sw, /if \(e\.request\.mode === 'navigate'\) \{\s*e\.respondWith\(handleNavigate\(e\.request\)\)/, '导航仍走 network-first');
  assert.match(sw, /if \(url\.pathname\.startsWith\('\/api\/'\)\) return;/, '/api 仍直通不进 SW 缓存');
  assert.ok(sw.includes("if (url.pathname === '/healthz') return;") && sw.includes("if (url.pathname === '/sw.js') return;"), '探活与 sw.js 仍直通');
  const app = pub('app.js');
  assert.ok(app.includes('function swrAfterRender(){'), 'app.js 需在首屏渲染后触发后台刷新');
  assert.ok((app.match(/initDB\(\{swr:true\}\)/g) || []).length >= 2, 'boot 与 retryBoot 都要开启快照优先');
  assert.ok((app.match(/swrAfterRender\(\);/g) || []).length >= 2, 'boot 与 retryBoot 渲染后都要调 swrAfterRender');
  assert.match(app, /async function swrAfterRender\(\)\{[\s\S]*?await ensureOfflineLazy\(\);[\s\S]*?swrRevalidate\(\)/, '后台刷新等 offline.js 到齐再触发');
});
