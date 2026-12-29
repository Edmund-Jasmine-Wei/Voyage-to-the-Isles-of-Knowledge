/* 行海：以本课考点和资料为证据，生成可解释、可重复计算的短学习路径。 */
(function (root) {
  'use strict';

  // 词表兜底：测试/Node 沙箱未载 core.js 时原样返回中文并自行填占位（与 t() 同语义）。
  const tf = (s, vars) => typeof t === 'function' ? t(s, vars)
    : String(s).replace(/\{(\w+)\}/g, (m0, k) => vars && Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m0);

  const clean = s => String(s ?? '').trim().replace(/\s+/g, ' ');
  const normal = s => clean(s).normalize('NFKC').toLowerCase();
  const brief = (s, n = 22) => s.length <= n ? s : s.slice(0, n - 1) + '…';
  const generic = new Set(
    ('重点 考点 内容 材料 原文 分析 作用 公式 定义 含义 知识点 课堂 笔记 概念 名词解释 ' +
    '思考 问题 举例 基本 常用 理解 表示 描述 主要 之间 其他 以及 其中 一种 这个 如果 ' +
    '就是 应当 指出 方法 通过 进行 因为 条件 常见 答案 题目 参考 正确 错误 结果 解析 ' +
    '可以 不同 相同 以下 情况 例如 特点 可能 在内 左右 重要 体现 程度 认为 列出 所需 完成 ' +
    '同时 对应 具有 过程 实际 活动 这些 那些 相关 之一 需要 时候 常常 这种 直接 通常 ' +
    '对于 关于 由于 及其 什么 怎么 如何 为什么 一个 一些 不能 不会 还有 或者 但是 ' +
    '因此 所以 虽然 然后 于是 并且 甚至 尤其 至少 大约 比如 称作 称为 是指 属于 ' +
    '包括 包含 分为 叫做 使用 采用 有时 部分 整体 方面 角度 所谓 即指 ' +
    '讲解 条目 资料 摘录 教材 复习 练习 文档 介绍 学习 课程 输入 章节 未命名 未命名考点 ' +
    'the that when than then and with this for from are into over about have will which also their').split(' ')
  );
  const useful = s => !generic.has(s) && (/[\p{Script=Han}]{2}/u.test(s) || /[a-z]{3}/i.test(s) || /^[a-z]{2}$/i.test(s));
  const names = p => [p.title, ...p.title.split(/\s*[·•｜|（()）]\s*/)].map(normal)
    .filter(s => s.length <= 48 && useful(s));
  const word = ch => !!ch && /[a-z0-9_]/i.test(ch);
  const strength = { prerequisite: 4, mention: 3, keyword: 2, context: 1 };
  const keywordPrefix = '两处内容都出现了';

  // A bounded title trie scans each text once. Ambiguous aliases (two different
  // concepts with the same abbreviation) must not imply a unique reference.
  function lookup(rows) {
    const trie = new Map();
    for (const row of rows) {
      for (const alias of new Set(names(row))) {
        let branch = trie;
        for (let k = 0; k < alias.length; k++) {
          if (!branch.has(alias[k])) branch.set(alias[k], new Map());
          branch = branch.get(alias[k]);
        }
        branch.hit = branch.hit === undefined ? row : null;
      }
    }
    return (str, self, emit) => {
      const normalized = normal(str);
      for (let start = 0; start < normalized.length; start++) {
        if (word(normalized[start]) && word(normalized[start - 1])) continue;
        let branch = trie, hit, end = 0;
        for (let i = start; i < normalized.length; i++) {
          branch = branch.get(normalized[i]);
          if (!branch) break;
          if (branch.hit && !(word(normalized[i]) && word(normalized[i + 1]))) {
            hit = branch.hit;
            end = i + 1;
          }
        }
        if (!hit) continue;
        // A long name such as “air draught” wins over a nested “draught”.
        if (hit !== self) emit(hit, normalized.slice(start, end));
        start = end - 1;
      }
    };
  }

  // Index uncommon terms instead of comparing every pair of paragraphs.
  // Segmenter is local to the browser. On older engines skip uncertain Chinese
  // splits and keep full words, title matches and source context.
  const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter
    ? new Intl.Segmenter('zh', { granularity: 'word' }) : null;
  function terms(text) {
    const words = new Set();
    for (const part of normal(text).match(/[\p{Script=Han}]+|[a-z]+/gu) || []) {
      if (part.length > 3 && segmenter && /\p{Script=Han}/u.test(part)) {
        for (const { segment } of segmenter.segment(part)) {
          if (useful(segment)) words.add(segment);
          if (words.size >= 40) break;
        }
      } else if (part.length <= 24 && useful(part) && !/^[a-z]{2,3}$/.test(part)) {
        words.add(part);
      }
      if (words.size >= 40) break;
    }
    return words;
  }

  function addTextLinks(rows, link) {
    const match = lookup(rows), index = new Map();
    for (const row of rows) {
      const fields = [['摘录', row.p.quote], ['讲解', row.p.explanation], ['正文', row.p.body]];
      const seen = new Set(), references = new Set();
      for (const [where, value] of fields) {
        if (!value || seen.has(value)) continue;
        seen.add(value);
        match(value, row, (hit, name) => {
          if (references.has(hit) || references.size >= 6) return;
          references.add(hit);
          const literal = normal(hit.title) === name ? hit.short : name;
          link(hit, row, 'mention', tf('「{from}」的{where}提到了「{to}」', { from: row.short, where: tf(where), to: literal }));
        });
      }
      row.keywords = terms(row.title + ' ' + [...seen].join(' ').slice(0, 900));
      for (const token of row.keywords) {
        if (!index.has(token)) index.set(token, []);
        index.get(token).push(row);
      }
    }
    // Prefer shared title terms and discard ubiquitous classroom vocabulary.
    const limit = Math.max(3, Math.min(24, Math.ceil(rows.length * .24)));
    for (const row of rows) {
      const best = new Map();
      for (const token of row.keywords) {
        const owners = index.get(token);
        if (owners.length > limit) continue;
        for (const other of owners) {
          if (other === row || row.links.has(other)) continue;
          const inTitle = Number(row.label.includes(token)) + Number(other.label.includes(token));
          const item = best.get(other) || { score: 0, terms: [] };
          const weight = (1 + Math.min(5, token.length) + 3 * inTitle) / Math.sqrt(owners.length);
          item.score += weight;
          item.terms.push({ token, weight, inTitle });
          best.set(other, item);
        }
      }
      const ranked = [...best].filter(([other, x]) => x.terms.length >= 2 ||
        x.terms.some(tm => tm.token.length >= 4 || tm.inTitle === 2 || (tm.inTitle && row.family === other.family)));
      ranked.sort((a, b) => b[1].score - a[1].score);
      for (const [other, item] of ranked.slice(0, 2)) {
        const shared = item.terms.sort((a, b) => b.weight - a.weight).slice(0, 2).map(tm => '「' + tm.token + '」').join('、');
        link(row, other, 'keyword', tf('两处内容都出现了{terms}', { terms: shared }));
      }
    }
  }

  // Iterative DFS avoids stack overflow on long prerequisite chains. Ignore
  // back edges for ordering only. Retain them in the graph with a warning.
  function orderPrerequisites(rows) {
    const seen = new Set(), active = new Set(), order = [];
    for (const row of rows) {
      if (seen.has(row)) continue;
      const stack = [{ row, next: 0 }];
      active.add(row);
      while (stack.length) {
        const frame = stack[stack.length - 1], node = frame.row;
        const dependency = node.before[frame.next++];
        if (!dependency) {
          active.delete(node);
          seen.add(node);
          order.push(node);
          stack.pop();
        } else if (active.has(dependency.pre)) {
          dependency.edge.reason += tf('（存在循环，请对照原文）');
        } else if (!seen.has(dependency.pre)) {
          active.add(dependency.pre);
          stack.push({ row: dependency.pre, next: 0 });
        }
      }
    }
    order.forEach((row, n) => { row.rank = n; });
    return order;
  }

  function contextReason(a, b) {
    if (a.source && a.source === b.source && a.page != null && a.page === b.page)
      return tf('选自同一份资料的{page}', { page: a.pageLabel || tf('第 {n} 页', { n: Number(a.page) + 1 }) });
    if (a.section && a.section === b.section) return tf('同属「{section}」', { section: brief(a.section, 30) });
    if (a.source && a.source === b.source) return tf('来自同一份资料，可对照原文串读');
    return '';
  }

  // One neighbour per page is enough to preserve page context without
  // turning a page containing many fragments into an all-to-all graph.
  function linkPages(rows, link) {
    const previous = new Map();
    for (const row of rows) {
      if (!row.source || row.page == null) continue;
      const key = JSON.stringify([row.source, row.page]), prev = previous.get(key);
      if (prev && !prev.links.has(row)) link(prev, row, 'context', contextReason(prev, row));
      previous.set(key, row);
    }
  }

  function describe(group) {
    const first = group[0];
    if (group.length === 1) return tf('从「{name}」开始，回到原文确认它的含义与用法。', { name: first.short });
    const member = new Set(group);
    let strongest, pair;
    for (const a of group) for (const [b, edge] of a.links) {
      if (member.has(b) && (!strongest || strength[edge.kind] > strength[strongest.kind])) {
        strongest = edge;
        pair = tf('「{a}」和「{b}」', { a: a.short, b: b.short });
      }
    }
    const last = group[group.length - 1];
    if (strongest?.kind === 'keyword') {
      const lead = tf(keywordPrefix);
      const terms = strongest.reason.startsWith(lead) ? strongest.reason.slice(lead.length) : strongest.reason;
      return tf('对照{pair}，比较{terms}在两处的用法。', { pair, terms });
    }
    if (strongest?.kind === 'mention') return tf('{reason}，试着用自己的话说明两者的联系。', { reason: strongest.reason });
    if (strongest?.kind === 'prerequisite') return strongest.reason + tf('。');
    return tf('从「{first}」读到「{last}」，对照原文理清各自的用法。', { first: first.short, last: last.short });
  }

  function paths(order, link) {
    const ready = new Set(), groups = [];
    const available = p => { ready.add(p); p.family.ready.add(p); };
    for (const p of order) {
      const pre = p.before.map(d => d.pre).filter(a => a.rank < p.rank);
      p.pending = pre.length;
      for (const a of pre) a.unlock.push(p);
      if (!pre.length) available(p);
    }
    let cursor = 0;
    while (ready.size) {
      while (!ready.has(order[cursor])) cursor++;
      const start = order[cursor], group = [], family = start.family;
      const goal = family.size === 1 ? 6 : Math.ceil(family.left / Math.ceil(family.left / 6));
      let node = start;
      while (node && group.length < goal) {
        group.push(node);
        ready.delete(node);
        node.family.ready.delete(node);
        node.family.left--;
        for (const next of node.unlock) if (--next.pending === 0) available(next);
        if (group.length >= goal) break;
        const tail = node;
        let next = tail.family === family ? family.ready.values().next().value : null;
        let score = next ? 10 : -1;
        for (const member of group) for (const [candidate, edge] of member.links) {
          if (!ready.has(candidate) || (tail.family !== family && member !== tail)) continue;
          const local = candidate.family === family;
          // Cross sections only along a real link between singletons or to
          // advance a chain of prerequisites blocking the rest of this section.
          if (!local) {
            const singles = family.size === 1 && candidate.family.size === 1;
            const blocked = family.left && !family.ready.size && edge.kind === 'prerequisite';
            if (member !== tail || (!singles && !blocked)) continue;
          }
          const value = (local ? 10 : 0) + strength[edge.kind] + (member === tail ? .5 : 0);
          if (value > score) { score = value; next = candidate; }
        }
        if (next && !tail.links.has(next)) {
          const reason = contextReason(tail, next);
          if (reason) link(tail, next, 'context', reason);
        }
        node = next;
      }
      if (family.tail && !family.tail.links.has(start)) {
        const reason = contextReason(family.tail, start);
        if (reason) link(family.tail, start, 'context', reason);
      }
      family.tail = [...group].reverse().find(p => p.family === family);
      groups.push(group);
    }
    return groups.map(group => {
      const first = group[0], last = group[group.length - 1];
      const section = first.section;
      const distinct = group.every(p => p.family === first.family);
      let title = first.short;
      if (section && distinct) {
        title = first.family.size === group.length ? section : brief(section, 17) + ' · ' + brief(first.title, 15);
      } else if (group.length > 1) {
        title = brief(first.title, 14) + tf('与') + brief(last.title, 14);
      }
      return { id: 'path-' + first.id, title, ids: group.map(p => p.id), summary: describe(group) };
    });
  }

  function build(course) {
    const sources = new Map((course?.sources || []).map(s => [s.id, s]));
    const rows = [], byId = new Map(), families = new Map(), edges = [];
    for (const p of course?.points || []) {
      if (!p?.id || byId.has(p.id)) continue;
      const source = p.sourceId, section = clean(p.section), title = clean(p.title) || tf('未命名考点');
      const bucket = section || source ? JSON.stringify([source || '', section]) : 'isolated-' + p.id;
      if (!families.has(bucket)) families.set(bucket, { ready: new Set(), left: 0, size: 0 });
      const family = families.get(bucket);
      family.left++; family.size++;
      const row = { p, id: p.id, title, label: normal(title), short: brief(title), section, source, family,
        page: p.page, pageLabel: clean(sources.get(source)?.pages?.[p.page]?.label),
        links: new Map(), before: [], unlock: [] };
      rows.push(row);
      byId.set(p.id, row);
    }
    const link = (a, b, kind, reason) => {
      if (!a || !b || a === b) return;
      const prior = a.links.get(b);
      if (prior && (kind !== 'prerequisite' || prior.from === a.id)) return;
      const edge = { from: a.id, to: b.id, kind, reason };
      edges.push(edge);
      a.links.set(b, edge);
      b.links.set(a, edge);
      if (kind === 'prerequisite') b.before.push({ pre: a, edge });
    };
    for (const b of rows) for (const id of new Set(b.p.prerequisites || [])) {
      const a = byId.get(id);
      if (a && a !== b) link(a, b, 'prerequisite', tf('「{target}」的前置知识列出了「{source}」', { target: b.short, source: a.short }));
    }
    addTextLinks(rows, link);
    linkPages(rows, link);
    const topics = paths(orderPrerequisites(rows), link);
    return { topics, edges };
  }

  root.SeaGraph = Object.freeze({ build });
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SeaGraph;
})(globalThis);
