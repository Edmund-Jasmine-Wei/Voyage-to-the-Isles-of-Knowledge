const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SITE = path.join(__dirname, '..', 'site');
const zhHtml = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8');
const enHtml = fs.readFileSync(path.join(SITE, 'en', 'index.html'), 'utf8');
const CJK = /[\u4e00-\u9fff]/;

test('官网中英双语切换与 hreflang 互指：中文页文案保留，入口进 /en/', () => {
  assert.match(zhHtml, /<html lang="zh-CN">/);
  assert.match(zhHtml, /class="lang" href="\/en\/" hreflang="en" lang="en"/);
  assert.match(zhHtml, /hreflang="zh-CN" href="https:\/\/www\.zhiyuxingzhou\.online\/"/);
  assert.match(zhHtml, /hreflang="en" href="https:\/\/www\.zhiyuxingzhou\.online\/en\/"/);
  assert.match(zhHtml, /hreflang="x-default" href="https:\/\/www\.zhiyuxingzhou\.online\/"/);
  // 既有中文文案保持原样（只增切换入口与 hreflang，不改写内容）
  for (const text of [
    '把资料读成一条<br><em>能被你辩护</em>的航线。',
    '一条主线，六个环节',
    '三条不破的规矩',
    '30 秒跑起来',
    '它是怎么长到这里的',
    '你可能会问',
  ]) {
    assert.ok(zhHtml.includes(text), '中文页原有文案不得改动：' + text);
  }
});

test('官网英文版：/en/ 自洽页面、语言切回中文、资源与锚点全部有效', () => {
  assert.match(enHtml, /<html lang="en">/);
  assert.match(enHtml, /<link rel="canonical" href="https:\/\/www\.zhiyuxingzhou\.online\/en\/">/);
  assert.match(enHtml, /<meta property="og:url" content="https:\/\/www\.zhiyuxingzhou\.online\/en\/">/);
  assert.match(enHtml, /<meta property="og:locale" content="en_US">/);
  assert.match(enHtml, /class="lang" href="\/" hreflang="zh-CN" lang="zh-CN" aria-label="Switch to Chinese">中文<\/a>/);
  assert.match(enHtml, /<h1>Turn your materials into<br><em>a route you can defend\.<\/em><\/h1>/);

  // 英文页只允许两处有意中文：本机可执行文件名 启动知屿行舟.cmd 与语言开关的「中文」
  const stripped = enHtml
    .replaceAll('启动知屿行舟.cmd', '')
    .replaceAll('>中文</a>', '></a>');
  assert.equal(CJK.test(stripped), false, '英文官网不得残留未翻译中文');

  // 锚点导航都有落点
  const ids = new Set([...enHtml.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
  for (const [, anchor] of enHtml.matchAll(/href="#([^"]+)"/g)) {
    assert.ok(ids.has(anchor), '英文页锚点无落点：#' + anchor);
  }

  // 站内相对资源都存在（../site.css、../assets/*）
  for (const [, ref] of enHtml.matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (/^(?:https?:|data:|#|\/)/.test(ref)) continue;
    const target = path.resolve(SITE, 'en', ref.split(/[?#]/)[0]);
    assert.ok(fs.existsSync(target), '英文页引用不存在的本地资源：' + ref);
  }
});

test('官网样式：移动端保留语言切换入口，英文排版使用独立字体栈防 CJK 字体回退', () => {
  const css = fs.readFileSync(path.join(SITE, 'site.css'), 'utf8');
  assert.match(css, /\.nav a:not\(\.gh\):not\(\.lang\)\{display:none\}/);
  assert.match(css, /html\[lang="en"\]\{--serif:/);
  assert.match(css, /\.nav \.lang\{/);
  assert.match(css, /html\[lang="en"\] \.faq summary:before\{content:"Q"\}/, '英文页 FAQ 徽标不残留中文「问」');
});
