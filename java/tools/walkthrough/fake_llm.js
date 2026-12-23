'use strict';
// Deterministic OpenAI-compatible fake model for the Java walkthrough (task 5.1).
// Every quote it returns is a verbatim slice of the chunk text in the prompt,
// mirroring tests/test_integration.py make_long_provider.
const http = require('node:http');

const port = Number(process.argv[2] || 11434);

const strip = s => String(s).trim();
const quoteFrom = s => strip(s).slice(0, 24).trim();

function reply(system, user) {
  let data;
  try { data = JSON.parse(user.split('\n\n上一次输出')[0]); } catch { return '{}'; }
  if (system.startsWith('你是大学课程的期末复习助手，负责整理老师提供的资料片段')) {
    const q = quoteFrom(data.text);
    return JSON.stringify({
      concepts: [{ name: strip(data.text).slice(0, 12), summary: '要点摘要', quote: q }],
      key_sentences: [q],
      exam_hints: [],
    });
  }
  if (system.startsWith('你是大学课程的期末复习助手，负责根据整门课程各资料片段的摘要')) {
    const sums = data.summaries;
    const chosen = [sums[0], sums[Math.floor(sums.length / 2)], sums[sums.length - 1]];
    const points = chosen.map((s, i) => ({
      key: 'k' + i,
      title: '知识点' + (i + 1) + '：' + s.summary.concepts[0].name,
      chapter: i < 2 ? '第 1 章 基本概念' : '第 2 章 应用',
      summary: '第 ' + (i + 1) + ' 个知识点的说明',
      importance: 5 - i,
      priority: i === 0 ? 3 : 2,
      reason: i === 0 ? '资料标注重点' : '原文正文要点',
      prerequisites: i ? ['k' + (i - 1)] : [],
      chunks: [s.chunk_id],
      quotes: [{ chunk_id: s.chunk_id, quote: s.summary.key_sentences[0] }],
    }));
    return JSON.stringify({ chapters: ['第 1 章 基本概念', '第 2 章 应用'], points });
  }
  const chunk = data.chunks[0];
  const q = quoteFrom(chunk.text);
  const title = data.point.title;
  const cite = { chunk_id: chunk.chunk_id, quote: q };
  return JSON.stringify({
    explanation: '「' + title + '」的通俗讲解，说明其含义与用法。',
    examples: ['一个具体例子'],
    misconceptions: ['一个常见误区'],
    questions: [
      Object.assign({
        type: 'single', stem: '下列关于本知识点的说法，哪一项正确？',
        options: ['与原文一致的说法', '凭空捏造的说法', '与原文相反的说法'],
        answer: '与原文一致的说法', key_points: [], explanation: '对照原文。', difficulty: 1,
      }, cite),
      Object.assign({
        type: 'judge', stem: '本知识点来自课程资料。', options: [],
        answer: '正确', key_points: [], explanation: '资料可查。', difficulty: 1,
      }, cite),
      Object.assign({
        type: 'multi', stem: '关于本知识点，下列说法正确的有？',
        options: ['与原文一致的说法', '符合资料的说法', '凭空捏造的说法'],
        answer: ['与原文一致的说法', '符合资料的说法'], key_points: [], explanation: '逐项对照。', difficulty: 2,
      }, cite),
      Object.assign({
        type: 'short', stem: '简述「' + title + '」的要点。', options: [], answer: q,
        key_points: ['要点一', '要点二'], explanation: '按要点给分。', difficulty: 2,
      }, cite),
    ],
    flashcards: [Object.assign({ front: '什么是「' + title + '」？', back: q }, cite)],
  });
}

const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', d => body += d);
  req.on('end', () => {
    let system = '';
    let user = '';
    try {
      const parsed = JSON.parse(body);
      for (const m of parsed.messages) {
        if (m.role === 'system') system = m.content;
        if (m.role === 'user') user = m.content;
      }
    } catch {}
    const content = reply(system, user);
    const payload = JSON.stringify({
      choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }],
    });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(payload);
  });
});
server.listen(port, '127.0.0.1', () => console.log('fake-llm ' + port));
