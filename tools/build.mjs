// 知屿行舟 · 生产构建脚本（minify + 内容哈希 + immutable 长缓存就绪）
// 用法：在仓库根目录执行  node tools/build.mjs [--build zhiyu-static-vNN]
//   源码：public/（可读、无哈希、tests 语义断言的对象）
//   产物：dist/（全部静态资源内容哈希命名；index.html / sw.js / 404.html / admin.html /
//         privacy.html / manifest.webmanifest 保持原名，作为「切换文件」）
//   版本：默认读源 index.html 的 zhiyu-static-vN 并自动 +1；--build 可显式指定。
//   门禁：构建末尾做引用完整性双向校验（漏引用 / 孤儿文件 / PRECACHE 缺项），
//         任一不过即以非零码退出，禁止部署。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const esbuild = require(path.resolve('node_modules/esbuild'));
const ROOT = process.cwd();
const SRC = path.join(ROOT, 'public');
const OUT = path.join(ROOT, 'dist');
const KEEP_NAMES = new Set(['index.html', 'sw.js', '404.html', 'admin.html', 'privacy.html', 'manifest.webmanifest']);
// og-cover.png 保留原名：社交平台（og:image）对完整 URL 有自己的缓存策略，哈希反而复杂化
// sail.svg 无任何引用（随目录携带），同样保留原名
const KEEP_ASSETS = new Set(['assets/og-cover.png', 'assets/sail.svg']);

const argv = process.argv.slice(2);
const buildArg = argv.includes('--build') ? argv[argv.indexOf('--build') + 1] : null;

const walk = (dir, rel = '') => fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).flatMap(d => {
  const r = rel ? rel + '/' + d.name : d.name;
  return d.isDirectory() ? walk(dir, r) : [r];
});

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const files = walk(SRC).filter(f => !f.endsWith('DEPLOY-NOTES.md'));
const codeFiles = files.filter(f => /\.(js|css)$/.test(f) && f !== 'sw.js');
const hashAssets = files.filter(f => /\.(png|webp|svg|ico|woff2?)$/.test(f) && !KEEP_ASSETS.has(f));
const map = {};      // 源相对路径 -> 产物相对路径（哈希名）
const report = {};   // 体积统计

// 构建版本：源 index.html 的 zhiyu-static-vN 自动 +1
const srcIndex = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
const m0 = /content="zhiyu-static-v(\d+)"/.exec(srcIndex);
if (!m0) throw new Error('index.html 缺少 zhiyu-build 版本号');
const BUILD = buildArg || `zhiyu-static-v${Number(m0[1]) + 1}`;

// 1) CSS/JS：esbuild minify（先不落盘；引用重写后再按最终字节算哈希，避免 immutable 长缓存撞旧内容）
const codeOut = {};
for (const rel of codeFiles) {
  const ext = path.extname(rel).slice(1);
  const src = fs.readFileSync(path.join(SRC, rel), 'utf8');
  const res = esbuild.transformSync(src, {
    loader: ext,
    minify: true,
    charset: 'utf8',
    target: ext === 'js' ? 'es2020' : undefined,
    legalComments: 'none',
  });
  codeOut[rel] = res.code;
  report[rel] = { raw: Buffer.byteLength(src), min: Buffer.byteLength(res.code), gzip: zlib.gzipSync(res.code, { level: 9 }).length };
}

// 2) 图片/图标：内容哈希（字节级，未压缩）——先入 map，供 CSS/JS 引用重写使用
for (const rel of hashAssets) {
  const buf = fs.readFileSync(path.join(SRC, rel));
  const hash = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 8);
  const dir = path.dirname(rel);
  const ext = path.extname(rel);
  const base = path.basename(rel, ext);
  const outRel = (dir === '.' ? '' : dir + '/') + `${base}.${hash}${ext}`;
  map[rel] = outRel;
  report[rel] = { out: outRel, raw: buf.length, min: buf.length, gzip: zlib.gzipSync(buf, { level: 9 }).length };
  fs.mkdirSync(path.join(OUT, path.dirname(outRel)), { recursive: true });
  fs.writeFileSync(path.join(OUT, outRel), buf);
}

// 3) 引用重写：每键三种形态——引号裸名 'key' / "key"、绝对路径 "/key"（html 常见）、
//    以及 CSS url("key") / url('key')（引号裸名已覆盖）。按长度倒序防子串误伤。
const keys = [...codeFiles, ...hashAssets].sort((a, b) => b.length - a.length);
function rewriteRefs(text, table) {
  for (const key of keys) {
    const to = table[key];
    if (!to) continue;
    text = text.split("'" + key + "'").join("'" + to + "'");
    text = text.split('"' + key + '"').join('"' + to + '"');
    text = text.split('"/' + key + '"').join('"/' + to + '"');
    text = text.split("'/" + key + "'").join("'/" + to + "'");
  }
  // esbuild 会剥掉 CSS 的 url('…') 引号：引号替换后再用词边界正则兜底一轮（仅限 assets 路径，防误伤）
  for (const key of keys) {
    if (!key.startsWith('assets/')) continue;
    const to = table[key];
    if (!to) continue;
    const esc = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    text = text.replace(new RegExp('(?<![\\w./-])' + esc + '(?![\\w.-])', 'g'), to);
  }
  return text;
}
// 代码文件可能引用彼此（route-assets.js 引用各页 CSS/JS、CSS 引用图片），按最终重写内容反复算名直到稳定。
const assetMap = { ...map };
let codeMap = {}, finalCode = {};
for (let pass = 0; pass < 8; pass++) {
  const table = { ...assetMap, ...codeMap };
  const nextMap = {}, nextCode = {};
  for (const rel of codeFiles) {
    const text = rewriteRefs(codeOut[rel], table);
    nextCode[rel] = text;
    const ext = path.extname(rel).slice(1);
    const hash = crypto.createHash('sha1').update(text).digest('hex').slice(0, 8);
    const dir = path.dirname(rel);
    const base = path.basename(rel, '.' + ext);
    nextMap[rel] = (dir === '.' ? '' : dir + '/') + `${base}.${hash}.${ext}`;
  }
  const stable = codeFiles.every(rel => nextMap[rel] === codeMap[rel]);
  codeMap = nextMap; finalCode = nextCode;
  if (stable) break;
}
Object.assign(map, codeMap);
for (const rel of codeFiles) {
  const outRel = map[rel];
  report[rel].out = outRel;
  fs.mkdirSync(path.join(OUT, path.dirname(outRel)), { recursive: true });
  fs.writeFileSync(path.join(OUT, outRel), finalCode[rel]);
}

// 4) HTML 入口（原名保留）：index/404/admin/privacy —— 引用重写 + index 构建号
for (const rel of ['index.html', '404.html', 'admin.html', 'privacy.html']) {
  if (!fs.existsSync(path.join(SRC, rel))) continue;
  let html = fs.readFileSync(path.join(SRC, rel), 'utf8');
  html = html.replace(/(href|src)="([^"]+)"/g, (full, attr, val) => {
    const bare = val.startsWith('/') ? val.slice(1) : val;
    return map[bare] ? `${attr}="${val.startsWith('/') ? '/' : ''}${map[bare]}"` : full;
  });
  if (rel === 'index.html') html = html.replace(/content="zhiyu-static-v\d+"/, `content="${BUILD}"`);
  fs.writeFileSync(path.join(OUT, rel), html);
}

// 5) sw.js：PRECACHE 清单同步哈希 + CACHE 桶滚到构建版本，然后压缩
let sw = fs.readFileSync(path.join(SRC, 'sw.js'), 'utf8');
sw = sw.replace(/'([^']+)'/g, (full, val) => (map[val] ? "'" + map[val] + "'" : full));
sw = sw.replace(/const CACHE = 'zhiyu-static-v\d+';/, `const CACHE = '${BUILD}';`);
sw = esbuild.transformSync(sw, { loader: 'js', minify: true, charset: 'utf8', target: 'es2020', legalComments: 'none' }).code;
fs.writeFileSync(path.join(OUT, 'sw.js'), sw);

// 6) manifest.webmanifest：icons 绝对路径重写（原名保留）
let mf = fs.readFileSync(path.join(SRC, 'manifest.webmanifest'), 'utf8');
mf = rewriteRefs(mf, map);
fs.writeFileSync(path.join(OUT, 'manifest.webmanifest'), mf);

// 7) 其余文件原样复制（KEEP_ASSETS 等）
for (const rel of files) {
  if (map[rel] || KEEP_NAMES.has(rel)) continue;
  const dest = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(path.join(SRC, rel), dest);
}

// 8) 引用完整性双向门禁：任一失败 → 非零退出，禁止部署
const distFiles = new Set(walk(OUT));
const problems = [];
// 哈希文件名必须与落盘内容（引用重写后）逐字节一致，杜绝 immutable 长缓存下的同名异内容
for (const rel of [...codeFiles, ...hashAssets]) {
  const outRel = map[rel];
  const hash = crypto.createHash('sha1').update(fs.readFileSync(path.join(OUT, outRel))).digest('hex').slice(0, 8);
  if (!outRel.includes('.' + hash + '.')) problems.push(`${outRel}: 哈希名与产物内容不一致（应为 ${hash}）`);
}
const REF_RE = /['"(]((?:\/)?(?:assets\/|lang\/)?[\w./@-]+\.(?:js|css|webp|png|svg|ico|woff2?|webmanifest))['")]/g;
for (const rel of walk(OUT)) {
  if (rel === 'build-manifest.json') continue;
  if (!/\.(html|css|js)$/.test(rel) && rel !== 'manifest.webmanifest') continue;
  const txt = fs.readFileSync(path.join(OUT, rel), 'utf8');
  for (const m of txt.matchAll(REF_RE)) {
    const ref = m[1].replace(/^\//, '').split('?')[0];
    if (ref.startsWith('http') || ref.startsWith('data:')) continue;
    if (!distFiles.has(ref)) problems.push(`${rel}: 引用不存在 ${ref}`);
  }
}
// 孤儿文件：dist 中未被任何文本引用（切换文件与报告天然豁免）
const referenced = new Set();
for (const rel of walk(OUT)) {
  if (rel === 'build-manifest.json') continue;
  if (!/\.(html|css|js)$/.test(rel) && rel !== 'manifest.webmanifest') continue;
  const txt = fs.readFileSync(path.join(OUT, rel), 'utf8');
  for (const m of txt.matchAll(REF_RE)) {
    const ref = m[1].replace(/^\//, '').split('?')[0];
    if (!ref.startsWith('http') && !ref.startsWith('data:')) referenced.add(ref);
  }
}
const exempt = new Set(['index.html', 'sw.js', '404.html', 'admin.html', 'privacy.html', 'manifest.webmanifest', 'build-manifest.json', 'robots.txt', 'sitemap.xml', '.well-known/assetlinks.json', 'assets/og-cover.png', 'assets/sail.svg']);
for (const rel of distFiles) {
  if (exempt.has(rel) || referenced.has(rel)) continue;
  problems.push(`dist: 孤儿文件 ${rel}`);
}
// PRECACHE 每项存在
const swOut = fs.readFileSync(path.join(OUT, 'sw.js'), 'utf8');
const precache = [...swOut.matchAll(/['"](\/?[\w./@-]+\.(?:js|css|webp|png|svg|ico|woff2?|webmanifest))['"]/g)].map(x => x[1].replace(/^\//, ''));
for (const ref of new Set(precache)) {
  if (!distFiles.has(ref)) problems.push(`sw.js PRECACHE 缺项: ${ref}`);
}
// 动态拼接文件名门禁：产物中禁止再出现被 ${...} 截断的 assets 路径（如 assets/book${i}.svg），
// 这类写法静态替换抓不到，会在运行时请求原名导致 404。必须改成完整字面量数组再按下标取。
const DYN_RE = /(?:\/?assets\/)[\w./-]*\$\{/g;
for (const rel of walk(OUT)) {
  if (!/\.(html|css|js)$/.test(rel)) continue;
  const txt = fs.readFileSync(path.join(OUT, rel), 'utf8');
  const hits = [...txt.matchAll(DYN_RE)].map(m => m[0]);
  if (hits.length) problems.push(`${rel}: 动态拼接资源路径未字面量化（${hits[0]}…）`);
}
// 进应用后切页保障：route-assets GROUPS / LANG_GROUPS 全部按需 CSS/JS 必须在 PRECACHE 中，
// 切页时由 SW cache-first 瞬时命中（哈希名不变内容，缓存永久有效且发版不串旧）。
const precacheSet = new Set(precache.map(r => r.replace(/^\//, '')));
const raSrc = fs.readFileSync(path.join(SRC, 'route-assets.js'), 'utf8');
const raBody = raSrc.slice(0, raSrc.indexOf('const cssCache'));
for (const m of raBody.matchAll(/'([^']+\.(?:css|js))'/g)) {
  if (!map[m[1]]) problems.push(`route-assets 引用未映射文件: ${m[1]}`);
  const hashed = map[m[1]];
  if (hashed && !precacheSet.has(hashed)) problems.push(`route-assets 按需资源未进 PRECACHE（切页缓存一致性风险）: ${m[1]}`);
}
if (problems.length) {
  console.error('INTEGRITY FAILED:\n' + problems.map(p => ' - ' + p).join('\n'));
  process.exit(1);
}

// 9) 报告
const sum = (k) => Object.values(report).reduce((a, x) => a + x[k], 0);
fs.writeFileSync(path.join(OUT, 'build-manifest.json'), JSON.stringify({
  summary: { build: BUILD, cssJs: codeFiles.length, hashedAssets: hashAssets.length, rawKB: +(sum('raw') / 1024).toFixed(1), minKB: +(sum('min') / 1024).toFixed(1), gzipKB: +(sum('gzip') / 1024).toFixed(1), map },
  manifest: report,
}, null, 1));
console.log(`BUILD ${BUILD} | css/js ${codeFiles.length} + hashed assets ${hashAssets.length} | raw ${+(sum('raw') / 1024).toFixed(1)}KB -> min ${+(sum('min') / 1024).toFixed(1)}KB -> gzip ${+(sum('gzip') / 1024).toFixed(1)}KB | integrity: OK (${distFiles.size} files)`);
