/* Local, extractive study cards. Keep each citation inside a single source page.
 * No generated explanations, network requests or markup rendering. */
(function (root) {
  'use strict';

  const cn = /[\u3400-\u9fff]/;
  const emphasis = /(?:重点|常考|必背|必会|必记|高频|易错|考点|★|⭐)/;
  const ignore = /^(?:目录|前言|本页内容|本章目标|学习目标|参考文献|谢谢(?:大家|观看|聆听)?|课程名称|授课教师|授课老师|主讲人?|学校|姓名|学号|班级|考试时间|考试日期|考核方式|页码|章节|题目|关键词|名词解释|选择题|简答题|填空题|判断题|思考题|复习题|内容提要|练习题|备注|copyright|contents|slide\s*\d+|page\s*\d+|https?:\/\/|第\s*\d+\s*页)(?:[：:!！.。／/\s]|$)/i;
  const weak = /^(?:这|那|这些|那些|它|其|他们|我们|你们|一个|一种|一个人|本章|本节|这里|其中|所以|因为|如果|假设|当|可以|需要|主要|就是|为了|通过|定义|概念|原理|公式|特点|应用|例子|步骤|内容|分类|答案|解析|说明|原因|意义|作用|条件|注意事项?|总结|小结|结论|方法|结果|问题|解答|例如|重要|重点|考点|记住|了解|理解|掌握|知道|包括|以及|用于|能够|称为|具有|对于|由于|根据|得到|进行|发生|之间|不同|相同|非常|可能|一般|其他|然后|首先|最后|同时|还有|关键|两个|三个|以下|以上|如下|分别|理论|知识点|正确|错误|方面|方式|情况|过程|没有|关系|chapter|the|a|an|this|that|with|from|then|when|which|there|also|used|only|what|each|have|will|must|more|your|their|into|using|can|and|are|about|through|they|where|some|first|second|example|definition|answer|question)$/i;
  const marker = /^(?:【|\[|（|\()?(?:重点(?:内容|考点)?|考点|知识点|易错点?|必背|高频(?:考点)?|常考(?:考点)?|必会|注意|名词解释|定义|例题|例|题目|问|问题|Q|记住)(?:\s*[一二三四五六七八九十\d]+)?(?:】|\]|）|\)|[.、:：\s])[\s:：]*/i;
  const serial = /^(?:[-+](?=\s)|[*•·○●◆◇▪◦‣▶►→※★☆⭐✓➤]+|\d{1,3}(?:\.\d+)*[、．)）]|\d{1,3}\.(?!\d)|[一二三四五六七八九十]+[、.．]|[（(][\d一二三四五六七八九十]+[)）]|[①-⑳])\s*/;
  const heading = /^(?:第\s*[一二三四五六七八九十百\d]+\s*(?:[章节篇讲课]|单元|部分)|(?:chapter|unit|lesson|part|week)\s+\d+|\d+(?:\.\d+){1,3}\s+|[一二三四五六七八九十]+[、．])/i;
  const answerLead = /(?:^|\s|[？?。！!])(?:【|\[)?(?:参考答案|正确答案|标准答案|答案|答|解答|解|Answer|A)(?:】|\])?\s*[:：]\s*/i;
  const compact = s => s.trim().replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, ' ');
  const canon = s => s.normalize('NFKC').toLowerCase().replace(/[\s，,。;；：:、!！?？“”"'「」‘’]/g, '');
  const stripEnd = s => s.replace(/[，,、；;。.!！:：\s]+$/, '').trim();
  const shorten = (s, n = 32) => s.length <= n ? s : s.slice(0, n - 1).trim() + '…';
  const format = s => compact(s.replace(/^\s*(?:#{1,6}\s*|>\s*)/, '').replace(/\*\*|__([^_]+)__|[～~]{2}|[`]/g, '$1'));
  const clean = s => format(s).replace(serial, '').replace(marker, '').replace(serial, '').trim();
  const term = s => stripEnd(s).replace(/^[“‘「《【"]|[”’」》】"]$/g, '').trim();
  const valid = s => (s.length >= 2 || /^[栈堆树图表力功熵能场热酸碱盐酶肽糖核质点集环群域根类位值解税法权]$/.test(s))
    && s.length <= 35 && /[A-Za-z\u3400-\u9fff]/.test(s)
    && !weak.test(s) && !ignore.test(s) && !/^(?:\d+[年月日页]|第[一二三四五六七八九十\d]+[题页章节]|[一二三四五六七八九十]+[种个点条类])$/.test(s);
  const acronym = s => /^[A-Z][A-Z\d_-]{1,9}$/.test(s);
  const titleLike = s => s.length <= 36 && /[A-Za-z\u3400-\u9fff]/.test(s)
    && !/[，,。？?：:；;!=＝是]|称为|指的是|表示|包括|分为|叫做|等于|用于|意味着|定义为/.test(s);

  // Use full words for unstructured prose. Never cut an arbitrary number of characters.
  let segmenter;
  function keyword(s) {
    const marked = s.match(/[“「《【"]([^“”「」《》【】"]{2,22})[”」》】"]/);
    if (marked && valid(marked[1])) return marked[1];
    if (typeof Intl !== 'undefined' && Intl.Segmenter && !segmenter) {
      segmenter = new Intl.Segmenter('zh', { granularity: 'word' });
    }
    const words = segmenter && cn.test(s)
      ? Array.from(segmenter.segment(s), part => part.segment)
      : s.match(/[A-Za-z][A-Za-z'-]+|[\u3400-\u9fff]{2,8}/g) || [];
    let best = '', bestScore = 0;
    for (const word of words) {
      if (word.length < 2 || !valid(word) || (!cn.test(word) && !acronym(word) && word.length < 4)) continue;
      if (/^(?:即使|则有|便有|及时|经过|此时|全新|仍然|称作|往往|两者|这一|重要|依据|都是|直接|这时|当时|作为|就是|其他|任何|若干|每个|不再|至少|一个|通过|还有|可能|只有|之间|一种|应该|通常|关于|然后|已知|常用|完成|又称|开始|相关|具体)$/.test(word)) continue;
      if (/^([A-Za-z\u3400-\u9fff])\1+$/.test(word) || /^[一二三四五六七八九十百千万\d]+$/.test(word)) continue;
      const score = Math.min(word.length, cn.test(word) ? 5 : 9) * (cn.test(word) ? 2 : 0.8)
        + (/(?:理论|结构|技术|系统|主义|方程|模型|机制|性质|效率|定律|函数|法则|方法|概率|速度|率|性|力|能|化|值|量|度|论|律|式|法|数|学|权|图|表)$/.test(word) ? 2 : 0)
        + (acronym(word) ? 4 : 0);
      if (score > bestScore) { best = word; bestScore = score; }
    }
    return best;
  }

  function cloze(body, key) {
    return body.split(key).join('____');
  }
  function record(title, body, question, answer, blank, key, group, kind, choices = []) {
    return { title: shorten(title), body, question, answer, blank, key, group, kind, choices };
  }

  // Answered exam questions only. An answer letter alone has no study value.
  function qa(body, match) {
    const q = body.slice(0, match.index + (/^[？?。！!]/.test(match[0]) ? 1 : 0)).trim();
    const a = body.slice(match.index + match[0].length).trim();
    if (!q || !a) return null;
    const solution = stripEnd(a.split(/\s*(?:【?解析】?|解题思路)\s*[：:]/)[0]);
    // A key for several numbered questions must never answer the nearest stem.
    if (/^(?:略|省略|见(?:附录|答案|教材|课本|解析)|答案略|开放作答|酌情给分)$/.test(solution)
      || /^\s*\d{1,3}\s*[.．、)）:-]?\s*[A-H√×对错]{1,8}[\s，,、;；.]+\d{1,3}\s*[.．、)）:-]?\s*[A-H√×对错]/i.test(solution)) return null;
    const options = q.split(/(?:^|\s|(?<=[？?）)。]))[A-F][.．、)）]\s*/);
    const letter = solution.match(/^([A-F])(?:[.、。，：:\s]|$)/i);
    if (letter && options.length >= 3) {
      const choices = options.slice(1).map(stripEnd);
      const key = choices[letter[1].toUpperCase().charCodeAt(0) - 65];
      const question = options[0].trim();
      if (!key || !question || choices.some(c => !c) || new Set(choices).size !== choices.length) return null;
      const blank = /_{2,}|[（(]\s*[）)]/.test(question)
        ? question.replace(/_{2,}|[（(]\s*[）)]/, '____') : question + ' ____';
      return record(question, body, q, solution.length === 1 ? key + '（' + solution + '）' + a.slice(1) : a,
        blank, key, '', '原题', choices);
    }
    if (!solution || /^[A-F]{1,6}$/i.test(solution)) return null;
    const title = stripEnd(q.replace(/^(?:什么是|简述|请说明|请解释|解释|请简述|试述|说明)/, '').replace(/[？?]$/, '')) || q;
    if (solution.length <= (cn.test(solution) ? 10 : 28) && !q.includes(solution)) {
      const blank = /_{2,}|[（(]\s*[）)]/.test(q) ? q.replace(/_{2,}|[（(]\s*[）)]/, '____') : q + ' ____';
      return record(title, body, q, a, blank, solution, '', '原题');
    }
    const key = keyword(solution);
    const stem = q.replace(/_{2,}/g, '（填空）');
    return key ? record(title, body, q, a, cloze(stem + '\n' + solution, key), key, '', '原题') : null;
  }

  function formula(body, section) {
    const eq = body.match(/(?:^|[，,：:。；;\s])([^，,：:。；;\n=＝]{1,55}?)\s*[=＝]\s*([^，,。；;=＝]{1,84})(?![=＝])/);
    if (!eq || /(?:==|=>|<=|>=|!=)/.test(body)) return null;
    let left = eq[1].trim().replace(/^(?:则|故|所以|有)\s*/, '');
    const key = stripEnd(eq[2]).split(/\s+(?:其中|式中|where\b)/i)[0].trim();
    if (!left || !key || key === left || /^[\d.]+$/.test(left) || /^(?:当|若|如果|取|设|令|在)/.test(left)) return null;
    const prefix = left.match(/^(.{1,22}?[\u3400-\u9fff])\s*([A-Za-zΑ-ω∑∫Δ].*)$/);
    if (prefix) left = prefix[2].trim();
    let title = term(body.slice(0, eq.index).split(/[，,。]/)[0]) || (prefix && prefix[1]) || left;
    if (/^(?:当|若|如果|取|设|令|在)/.test(title) || title.length > 22) {
      title = section ? section + ' · ' + left : left;
    }
    if (cn.test(key) && /(?:时[，、。]|则|求解|所以|因此)/.test(key)) return null;
    if (left.length < 3 && title === left) title = section ? section + ' · ' + left : left + ' 的表达式';
    const at = eq.index + eq[0].indexOf(eq[2], eq[0].search(/[＝=]/) + 1) + eq[2].indexOf(key);
    if (at < 0 || !body.startsWith(key, at)) return null;
    const blank = body.slice(0, at) + '____' + body.slice(at + key.length);
    return record(title, body, (title !== left && !title.endsWith('的表达式') ? '「' + title + '」中，' : '') + left + ' 等于什么？',
      body, blank, key, '', '公式');
  }


  // Classify the document's scaffolding separately from its contents. Match
  // field names at the start of a value, never a word anywhere in a fact.
  // The compact copy is only for detection (PDFs often space out CJK glyphs).
  const field = /^(?:页眉|页脚|课程性质|考场号|课后作业|作业要求|学习要求|提交方式|提交时间|截止日期|老师微信|公众号|微信公众号|本题得分|(?:命题人|阅卷人|评卷人)(?:签名|签字)|学校|院校|学院|院系|专业|年级|班级|姓名|学号|座位号|考号|准考证号|考场|任课教师|授课教师|主讲(?:人|教师|老师)?|授课老师|任课老师|课程负责人|命题(?:人|教师|老师)|出题人|审题人|课程(?:编号|代码|名称|学分|学时|群|QQ群)|适用(?:对象|专业|年级|班级)|(?:上课|授课|考试|答疑)(?:时间|日期|地点|科目|形式|时长|方式|安排|对象|班级)|考核(?:方式|形式|比例|要求)|成绩构成|教材版本|联系方式?|联系电话|电话|手机(?:号)?|电子邮(?:箱|件)|邮箱|QQ(?:群)?|微信(?:号|群)?|officehours|instructor|e-?mail|tel|phone|编制人|制作者|汇报人|汇报时间|指导教师|作者|来源|资料来源|图片来源|图源|课件下载|下载(?:地址|链接)|提取码|教学目标|学习目标|教学安排|参考(?:文献|书目|教材|资料|书)|温馨提示|考生须知|作答(?:说明|要求)|答题(?:说明|要求)|注意事项|题号|分值|总分|满分|得分|评卷人|阅卷人|评分人|试卷编号|页码|打印时间|文件名|附件)$/i;
  const sectionLabel = /^(?:目录|前言|本页内容|本章目标|学习目标|教学目标|内容提要|参考文献|考生须知|注意事项|答题说明|复习要求|教学安排|装订线|密封线|(?:单[项选]?|多[项选]?|不定项|单项|多项)?选择题|单选题|多选题|填空题|判断题|简答题|计算题|论述题|名词解释|案例分析题|综合题|(?:参考|标准|正确)?答案(?:及解析)?|得分|评卷人|阅卷人|参考书目|contents|tableofcontents)$/i;
  // Keep rules narrow and anchored. For long paragraphs check each sentence
  // separately; do not reject a whole page just because the cover was first.
  function coverOrFooter(raw, s) {
    if (s.length > 180) return false;
    const pair = raw.match(/^(\S{2,12})\s+(.+)$/);
    if (pair && cn.test(pair[1]) && field.test(pair[1]) && !/^(?:是|为|的|指|表示|包括|分为|用于|[A-Za-z -]+$)/.test(pair[2])) return true;
    return /^(?:.{2,20}(?:大学|学院)(?:.{1,16}(?:学院|系|教研室))?|.{1,35}(?:期中|期末|考前)(?:考试)?(?:复习资料|模拟卷|试卷|复习提纲|试题汇编|复习讲义|复习重点)(?:\([一二三四上下AB]\))?)$/.test(s)
      || /^(?:\d{4}(?:[-—~至/]\d{4})?学年[度]?(?:第[一二三四12]学期)?|\d{4}[-./年]\d{1,2}[-./月]\d{1,2}日?(?:星期[一二三四五六日天])?)$/.test(s)
      || /^(?:考试(?:时间|时长)(?:为|共|是)?\d+(?:分钟|小时)|(?:总评|课程|期末|平时|综合|最终)成绩(?:为|占|=|:).{0,40}(?:成绩|%|考试|考勤))/.test(s)
      || /^(?:本?(?:课件|资料|文档|讲义|作品|文件|内容)(?:版权归|由.{1,32}(?:制作|整理|提供|上传|分享|发布)|仅供|请勿)|(?:如有疑问|有问题)[,请].{0,10}(?:联系|咨询|提问))/.test(s)
      || /^(?:(?:获取)?更多(?:学习|复习)?资料|(?:微信)?扫码(?:进群|领取|下载|关注)|百度文库|豆丁网|道客巴巴|(?:由)?扫描全能王(?:扫描|创建)|scannedwithcamscanner)/i.test(s)
      || /^(?:请同学们|请大家).{0,18}(?:预习|复习|作业|提交|签到|上交|按时|课后|提前)/.test(s)
      || /^(?:谢谢|感谢)(?:各位|大家|同学们|老师们).{0,12}(?:聆听|指导|观看|支持|参与)[!。]*$/.test(s);
  }

  function examDirections(s) {
    if (s.length > 160) return false;
    return /^(?:考生注意|考场纪律|答题须知|参考答案与解析|评分标准|评卷说明)[:。!]?$/.test(s)
      || /^(?:考生|考试时|考试结束|交卷时|考试前|开考前|答题时|答题前|请用|答卷时).{0,36}(?:学生证|监考|试卷|填涂|签字笔|准考证|答题卡|交卷|交回)/.test(s)
      || /^(?:请(?:根据|简要|仔细|阅读|认真|按)|根据所给|仔细阅读).{0,25}(?:回答|完成|阅读)(?:以下|下面|下列|各|相关)(?:的)?(?:问题|[各小试]?题|材料)[。:]*$/.test(s)
      || /^(?:以下各题|每个?(?:小)?题|各(?:小)?题|各题均|每道题|每一小题|四个选项中|选出|请选出|将正确答案).{0,48}(?:符合题意|一个选项|填入|正确的|正确答案|只有一项|正确选项|选项中)/.test(s)
      || /^(?:\(?共\d+(?:小题|道题|题)|(?:单项|多项|不定项)选择|判断题|是非题|选择题)(?:\(|,|每|共|正确|对的|错的).{0,36}(?:\d+分|每小题|正确|打[√×]|小题)/.test(s)
      || /^(?:说明:)?(?:本)?(?:参考)?答案仅供参考|^(?:得分|签名|评卷人|核分人|阅卷人){2,}$/.test(s);
  }

  function documentLine(value) {
    const raw = value.normalize('NFKC').trim().replace(/^[【\[]([^】\]]{1,14})[】\]]\s*:?/, '$1:');
    const s = raw.replace(/\s+/g, '');
    const label = s.split(/[:=]/, 1)[0];
    if (label.length < s.length && field.test(label)
      && !(/^(?:e-?mail|phone|tel)$/i.test(label) && !/[@0-9]/.test(s))) return true;
    if (sectionLabel.test(s.replace(/[:。!]+$/, ''))) return true;
    if (/^(?:参考答案|答案|正确答案|解析|答|解答|answer):/i.test(s)) return true; // standalone, after QA matching
    if (/^(?:https?:\/\/|www\.|(?:[\w.+-]+@[\w.-]+\.\w+)$|©|copyright\b)/i.test(raw)
      || /^(?:\S{0,8}(?:电话|手机|QQ群?|微信|邮箱|电子邮件)|tel|e-?mail)\s*[:：\s]\s*(?:\+?[\d(]|[\w.+-]+@)/i.test(raw)
      || /^(?:page|slide)\d+(?:of|\/)?\d*$/i.test(s)
      || /^(?:(?:第)?\d+页[\/,，]?共\d+页|共\d+页|第\d+\/\d+页|[-—]*\d+\/\d+[-—]*)$/.test(s)
      || /(?:\.{3,}|·{3,}|…{2,}|_{4,})\d{1,4}$/.test(s)) return true;
    // References, publisher boilerplate, watermarks and prompts to download.
    if (/^(?:\[\d{1,3}\])?.{1,100}\[(?:[JMDNCRSP]|EB\/OL|J\/OL)\][.,，。]/i.test(s)
      || /^(?:本(?:资料|课件|文件|文档|讲义))?(?:仅供(?:学习|个人|教学|内部|同学|参考)|未经(?:同意|授权|许可)|版权所有|严禁转载|禁止转载|侵权必究|如有侵权|请勿(?:外传|转载)|本文档由)/.test(s)
      || /^(?:请|欢迎|长按|微信)?(?:扫描?|识别|关注|搜索|点击|扫码|添加).{0,16}(?:二维码|公众号|获取更多|下载资料|加入群聊)/.test(s)
      || /^(?:谢谢(?:大家|观看|聆听|收看)?|感谢(?:大家|各位)?(?:的)?(?:观看|聆听|收看|倾听)|thank(?:s|you)(?:for(?:listening|watching))?)[!。,.]*$/i.test(s)) return true;
    // Anchor to the beginning: "考试效应是…" and real problems about
    // scoring, e-mail or phone numbers still carry instructional content.
    if (/[?？]|(?:参考答案|答案|答):/.test(s) && !/^(?:请将|请在|考生|考试结束)/.test(s)) return false;
    if (coverOrFooter(raw, s) || examDirections(s)) return true;
    if (/^.{0,58}(?:学年|学期|大学|学院|课程|期末|期中|模拟|考试).{0,24}(?:试卷|考试卷|试题|考试)(?:[（(]?[A-D甲乙丙丁]卷?[)）]?|[（(]?闭卷[)）]?|[（(]?开卷[)）]?)?$/i.test(s)
      || /^(?:本(?:试卷|卷|试题|大题|题|部分|套试卷)|全卷|试卷)(?:[共分含满总有包]|考试时间|包括).{0,60}(?:页|小题|大题|分|分钟|部分)/.test(s)
      || /^(?:.{0,12}(?:选择题|单选题|多选题|填空题|判断题|简答题|问答题|计算题|论述题|名词解释|案例分析题|综合题|解答题|辨析题)|本大题|共\d+小题|每(?:小)?题|答对一题).{0,35}(?:每(?:小)?题|共\d+|[0-9一二三四五六七八九十]+分|小题|不得分|正确答案)/.test(s)
      || /^(?:请|考生|答题前|考试结束|务必|必须|请考生|所有答案|全部答案|答案应|答案须|在|将|用).{0,32}(?:答题卡|密封线|装订线|准考证|填写姓名|试卷和答题|答题纸|答题区域|黑色签字笔|一并交回|不得分)/.test(s)
      || /^(?:密封线|装订线|请勿在此|多选[、,]|少选[、,]|错选[、,]|漏选[、,]|不选[、,]|不得分[。!]|得分评卷|题号[一二三四])/.test(s)) return true;
    return false;
  }

  // Repeated headers/footers are only evidence against a weak free-prose
  // cloze, never against an actual definition, formula, term or answered exam.
  function repeatedEdges(pages) {
    const seen = new Set(), repeated = new Set();
    if (pages.length < 2) return repeated;
    for (const page of pages) {
      if (typeof page?.text !== 'string') continue;
      const lines = page.text.split(/[\r\n]+/).map(s => s.trim()).filter(Boolean);
      if (lines.length < 3) continue;
      for (const edge of new Set([lines[0], lines[lines.length - 1]])) {
        if (edge.length > 80 || /[。；！？?!]$/.test(edge)) continue;
        const key = clean(edge);
        if (seen.has(key)) repeated.add(key);
        seen.add(key);
      }
    }
    return repeated;
  }

  function analyze(sentence, section) {
    const body = clean(sentence);
    if (!body || !/[a-zA-Z\u3400-\u9fffΑ-ω]/.test(body) || ignore.test(body) || documentLine(body)
      || /^(?:不考|不要求|略过|略读|不作要求|无需掌握)|(?:本次)?(?:考试)?不考[。！\s]*$/.test(body)) return null;
    const answerMatch = answerLead.exec(body);
    if (answerMatch) return qa(body, answerMatch);
    if (/[?？]|_{2,}|[（(]\s*[）)]|^(?:试述|试求|简述|请问|试证明|请简述|求证|下列|以下哪|为什么|如何|什么是|填空|选择正确|[A-F][.．、)）])/.test(body)) return null;
    if (/[=＝]/.test(body)) {
      const card = formula(body, section);
      if (card) return card;
    }
    const s = stripEnd(body);
    const word = s.match(/^([A-Za-z][A-Za-z'-]*(?: [A-Za-z][A-Za-z'-]*){0,5}?)(?:\s*(?:[:：·—–]|\s-\s)\s*|\s+)(?:(?:\/[^/]{1,50}\/|\[[^\]]{1,50}\])\s*)?(?:(?:adj|adv|prep|conj|pron|vi|vt|v|n|num|int|phr)\.\s*)?([\u3400-\u9fff][\s\S]*)$/i);
    if (word && valid(word[1]) && !/^(?:是|表示|指|包括|由|的|[\u3400-\u9fff]{1,10}(?:是|指的是|定义为))/.test(word[2])) {
      return record(word[1], body, '“' + word[1] + '” 的中文含义是什么？', word[2],
        cloze(body, word[1]), word[1], 'word', '词汇');
    }
    const reverse = s.match(/^([\u3400-\u9fff]{1,14})(?:\s*[:：·—–(（]\s*|\s+-\s+|\s+)([A-Za-z][A-Za-z'-]*(?: [A-Za-z][A-Za-z'-]*){0,5})[)）]?$/);
    if (reverse && valid(reverse[2]) && !/(?:指|为|是|表示|叫做|等于|即|英文|对应)$/.test(reverse[1])) {
      return record(reverse[2], body, '“' + reverse[2] + '” 的中文含义是什么？', reverse[1],
        cloze(body, reverse[2]), reverse[2], 'word', '词汇');
    }
    const named = s.match(/^(.{5,}?)\s*(?:被称为|称为|称作|叫作|叫做|叫|简称为|简称)\s*([^，,。；;：:]{2,24})$/);
    if (named) {
      const name = term(named[2]);
      if (valid(name) && !named[1].includes(name))
        return record(name, body, '什么是「' + name + '」？', body, cloze(body, name), name, 'term', '概念');
    }
    const def = s.match(/^([^，,。；;：:]{1,35}?)\s*(是指|指的是|定义为|指(?=[\u3400-\u9fff])|是|表示|意味着|分为|可分为|包括|包含|具有|由(?=.{1,100}(?:组成|构成|决定))|用于|等于|又称为?|即|又叫|[：:]|\s+[—–-]\s+|\s+(?:is defined as|refers to|means|is|are)\s+)\s*(.+)$/i);
    if (def) {
      const name = term(def[1].replace(/(?:的定义|的概念)$/, ''));
      const detail = def[3].trim();
      if (valid(name) && detail.length >= 2 && !/^(?:指令|指标|指数|指针|指导|指定|指向|指出)/.test(def[2] + detail)
        && !/^(?:当|如果|因为|因此|由于|如何|其中|一般来说|例如|比如|记住|我们|它的|本章|下面|以上|以下|特别|这里|可以|回答|第\d+题)/.test(name)
        && !/(?:就|都|则|仍|主要|分别|通常|一般|的|不|还|也|可能|并非)$/.test(name)) {
        const list = /(?:分为|包括|包含)/.test(def[2]) || /(?:组成|构成)$/.test(detail)
          || (/[、，,]/.test(detail) && /(?:类型|分类|要素|特点|特征|特性|条件|步骤|阶段|种类|[一二三四五六七八九十\d]+[种项类])$/.test(name));
        const attr = /的(?:含义|意义|原因|作用|条件|内容|核心|方法|关键|特点|要点|定义|阶段|单位|特点|功能|本质|类型|目的|原则|结果|影响)$/.test(name);
        let key = name;
        if (list || attr || name.length > 18) {
          const elements = detail.replace(/(?:组成|构成)$/, '');
          const pieces = elements.split(/[、，,]/.test(elements) ? /[、，,]/ : /以及|和|与/).map(term);
          key = pieces.length > 1 ? pieces.find(item => valid(item) && !name.includes(item)) : null;
          key ||= detail.length <= 20 && !name.includes(detail) ? detail : keyword(detail);
        }
        if (key && body.includes(key) && canon(key) !== canon(body)) {
          const prompt = list ? '请列出「' + name + '」的要点。' : attr ? name + '是什么？'
            : /^(?:是指|指的是|指|是|定义为|即|is|means|refers to|is defined as|are|[：:])$/i.test(def[2].trim())
              ? '什么是「' + name + '」？' : '「' + name + '」' + ({
                表示: '表示什么？', 用于: '有什么用途？', 等于: '等于什么？', 由: '由什么决定？',
                又称: '还叫什么？', 又称为: '还叫什么？', 又叫: '还叫什么？', 具有: '有什么特征？'
              }[def[2]] || '指的是什么？');
          return record(name, body, prompt, body, cloze(body, key), key, key === name ? 'term' : '', list ? '列举' : '概念');
        }
      }
    }
    if (canon(body).length < (cn.test(body) ? 9 : 25)) return null;
    const key = keyword(s);
    if (!key || canon(s.split(key).join('')).length < 5) return null;
    const blank = cloze(body, key);
    return record(key, body, '补全这句话\n' + blank, body, blank, key, '', '要点');
  }

  // Preserve offsets across physical lines, including CRLF. Reflow a wrapped
  // sentence only when a continuation is visible or the line ends mid-phrase.
  function readPage(raw, state, emit) {
    const lines = [];
    let tagged = false;
    for (const m of raw.matchAll(/[^\r\n]+/g)) {
      const text = m[0].trim();
      if (!text) continue;
      const start = m.index + m[0].indexOf(text);
      const first = clean(text);
      lines.push({ text, first, start, end: start + text.length, skip: ignore.test(first) || documentLine(first) });
    }
    function process(text, quote) {
      const candidate = analyze(text, state.section);
      if (candidate?.kind === '要点' && state.edges.has(candidate.body)) return;
      if (candidate) emit(candidate, quote.trim(), state.section, tagged);
    }
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const text = line.text;
      const first = line.first;
      if (emphasis.test(text) && !first) { tagged = true; continue; }
      if (!first || /^[-=_*|\s:]+$/.test(first) || !/[A-Za-z\u3400-\u9fffΑ-ω]/.test(first)) continue;
      if (line.skip) {
        // Some PDF extractors collapse a field and the next fact onto one line.
        // Keep the independently delimited sentences in that case.
        const tail = text.split(/(?<=[。！？；;])/).slice(1);
        for (const part of tail) if (part.trim() && part.length <= 380) process(part, part);
        continue;
      }
      // A short title and the paragraph immediately under it form one card.
      // Avoid treating a common heading for several bullets as their definition.
      const nextLine = lines[i + 1];
      const separated = !i || /[\n\r]\s*[\n\r]/.test(raw.slice(lines[i - 1].end, line.start).replace(/\r\n/g, '\n'));
      const paragraph = nextLine && (i + 2 >= lines.length ||
        /[\n\r]\s*[\n\r]/.test(raw.slice(nextLine.end, lines[i + 2].start).replace(/\r\n/g, '\n')));
      if (nextLine && !nextLine.skip && nextLine.start - line.end <= 3 && nextLine.text.length >= 10 && nextLine.text.length <= 250
        && valid(first) && titleLike(first) && first.length <= 28 && !heading.test(text) && !/^#/.test(text)
        && !/[，,。；;]\s*$/.test(text)
        && !/[:：?？=＝]/.test(nextLine.text) && !heading.test(nextLine.text) && !serial.test(nextLine.text)
        && !/^(?:问|答|试述|简述|请|下列|【|#)/.test(nextLine.text)
        && (nextLine.text.startsWith(first)
          || (separated && paragraph && /[。.]\s*$/.test(nextLine.text) &&
            (nextLine.text.includes(first) || /[·]/.test(first) || emphasis.test(text)))
          || (emphasis.test(text) && !/^.{1,20}(?:是|包括|分为|指的是)/.test(nextLine.text)))) {
        const quote = raw.slice(line.start, nextLine.end);
        const explanation = clean(nextLine.text);
        const vocabulary = analyze(first, state.section);
        if (vocabulary?.group === 'word') {
          vocabulary.body += '\n' + explanation;
          vocabulary.answer += '\n' + explanation;
          emit(vocabulary, quote, state.section, tagged);
        } else if (explanation.includes(first)) {
          emit(record(first, explanation, '什么是「' + first + '」？', explanation, cloze(explanation, first),
            first, 'term', '概念'), quote, state.section, tagged);
        } else process(first + '：' + nextLine.text, quote);
        i++;
        continue;
      }
      if ((heading.test(text) && first.length <= 40 && !/[，。?？=＝；]|是指|定义为|包括/.test(first))
        || (titleLike(first) && (/^#{1,6}\s*/.test(text) || /^\s*【[^】]+】\s*$/.test(text)
        || (i === 0 && lines.length > 1 && (state.slides || (!state.section && first.length <= 8 && cn.test(first)))
          && first.length <= 24 && !serial.test(text)
          && !/[·–—]|\s-\s|[a-z]\s+[\u3400-\u9fff]|^[\u3400-\u9fff]+(?:\s+|[（(])[a-z]/i.test(first))))) {
        state.section = format(text).replace(/^【|】$/g, '');
        tagged = false;
        continue;
      }
      if (text.startsWith('|') && text.endsWith('|')) {
        const cells = text.slice(1, -1).split('|').map(v => v.trim());
        if (cells.length >= 2 && !/^(?:概念|名词|术语|单词|英文|名称|考点|知识点|序号|词汇)$/.test(cells[0])) {
          process(cells[0] + '：' + cells.slice(1).join('，'), text);
        }
        continue;
      }
      let last = i;
      const question = /[？?]|_{2,}|[（(]\s*[）)]|^(?:[Q问][:：]|简述|试述|下列|什么是|如何|解释|请|计算(?!机)|试求)/i.test(first);
      if (question && !answerLead.test(first)) {
        for (let j = i + 1; j < Math.min(i + 9, lines.length) && lines[j].end - line.start < 1250; j++) {
          // An inline answer on a new question belongs to that question.
          if (answerLead.exec(lines[j].text)?.index === 0) { last = j; break; }
          if (!/^[A-F][.．、)）]/.test(lines[j].text)) break;
        }
      }
      if (!question && !answerLead.test(first)) {
        const next = lines[i + 1];
        if (next && !next.skip && /(?:[:：]|是指|指的是|包括|是|分为|指|称为|[=＝]|[，、]|(?:\S{16,})[的与和在为])$/.test(first)
          && !heading.test(next.text) && !/^#|[?？]/.test(next.text)) {
          last = i + 1;
          if (serial.test(next.text)) {
            while (last + 1 < lines.length && !lines[last + 1].skip && serial.test(lines[last + 1].text)
              && lines[last + 1].end - line.start < 260 && !/[：:。？?]/.test(lines[last + 1].text)) last++;
            const parts = lines.slice(i + 1, last + 1).map(v => clean(v.text));
            process(text + parts.join('、'), raw.slice(line.start, lines[last].end));
            i = last;
            continue;
          }
        }
        // PDF line wrapping. Do not merge adjacent bullet items or new definitions.
        while (last + 1 < lines.length && !lines[last + 1].skip && lines[last + 1].end - line.start < 340
          && !/[。！？?!.；;]$/.test(lines[last].text)
          && lines[last].text.length >= 20 && cn.test(lines[last].text)
          && !serial.test(lines[last + 1].text) && !heading.test(lines[last + 1].text)
          && !/[：:=＝]|^(?:#|答|问|【)/.test(lines[last + 1].text)
          && !/^[^，,。]{1,18}(?:是|指的是|包括|称为|分为|表示)/.test(lines[last + 1].text)
          && /[。；，、]/.test(lines[last + 1].text)) last++;
      }
      const quote = raw.slice(line.start, lines[last].end);
      if (last !== i || answerLead.test(first)) {
        if (quote.length < 1600) process(question ? quote : quote.replace(/([\u3400-\u9fff])\s*[\r\n]+\s*(?=[\u3400-\u9fff])/g, '$1'), quote);
        i = last;
        continue;
      }
      // Avoid splitting at English abbreviations, decimals or symbols in formulae.
      const vocab = /^[A-Za-z][a-zA-Z '-]{0,40}(?:(?:\/[^/]{1,50}\/|\[[^\]]{1,50}\])\s*)?(?:(?:adj|adv|prep|conj|pron|vi|vt|v|n|num|int|phr)\.)?\s+[\u3400-\u9fff]/.test(first);
      const parts = vocab && !/[。！？]/.test(first) ? [text] : text.split(/(?<=[。！？；;])|(?<=[.?!])\s+(?=[A-Z][a-z]{2,}\s)/);
      for (const part of parts) {
        if (part.length <= 380) process(part, part);
        else for (const clause of part.split(/(?<=[，,])/)) {
          if (clause.length <= 380) process(clause, clause);
        }
      }
    }
  }

  function options(item, pool) {
    if (item.choices.length || !item.group || item.key.length > 18) return;
    const candidates = [];
    const key = canon(item.key);
    const used = new Set();
    const prompt = canon(item.body);
    const clue = canon(item.blank);
    for (const other of pool) {
      if (other.group !== item.group || cn.test(other.key) !== cn.test(item.key) || other.key.length > 18) continue;
      if (item.section !== other.section || canon(other.blank) === clue) continue;
      if (Math.abs(item.key.length - other.key.length) > Math.max(3, item.key.length * .65)) continue;
      const alt = canon(other.key);
      if (used.has(alt) || key.includes(alt) || alt.includes(key) || prompt.includes(alt) || canon(other.body).includes(key)) continue;
      used.add(alt);
      candidates.push(other);
    }
    if (candidates.length < 2) return;
    candidates.sort((a, b) => Number(b.section === item.section) - Number(a.section === item.section)
      || Math.abs(a.key.length - item.key.length) - Math.abs(b.key.length - item.key.length));
    const choices = [item.key, ...candidates.slice(0, 3).map(o => o.key)];
    let seed = 5381;
    for (const c of item.body) seed = (Math.imul(seed, 33) ^ c.charCodeAt(0)) >>> 0;
    for (let i = choices.length - 1; i > 0; i--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const j = seed % (i + 1);
      [choices[i], choices[j]] = [choices[j], choices[i]];
    }
    item.choices = choices;
  }

  function extract(sources) {
    const found = new Map();
    if (!Array.isArray(sources)) return [];
    for (const source of sources) {
      if (!source || !Array.isArray(source.pages)) continue;
      const state = { section: '', slides: source.type === 'slides', edges: repeatedEdges(source.pages) };
      const sourceId = String(source.id ?? '');
      source.pages.forEach((page, index) => {
        if (typeof page?.text !== 'string' || !page.text.trim()) return;
        readPage(page.text, state, (card, quote, section, flagged) => {
          const tagged = flagged || emphasis.test(quote) || emphasis.test(section);
          const primary = source.type === 'focus' ? '重点资料' : source.type === 'exam' ? '试卷材料' : tagged ? '重点标注' : '';
          const score = (primary ? 6 : 0) + (card.kind === '原题' ? 4 : card.kind === '要点' ? 0 : 2);
          const sig = card.group && card.title === card.key ? 'term:' + canon(card.title) : 'body:' + canon(card.body);
          const prior = found.get(sig);
          const ids = prior?.ids || new Set();
          ids.add(sourceId);
          if (prior && prior.score >= score) return;
          const chapter = section || String(source.name || '').replace(/\.[a-z0-9]{1,6}$/i, '') || '未分章';
          found.set(sig, { ...card, sourceId, page: index, section: shorten(chapter, 50), quote, ids, primary, score });
        });
      });
    }
    const cards = Array.from(found.values());
    for (const item of cards) {
      const count = item.ids.size;
      item.priority = item.primary || count > 1 ? 3 : item.kind === '要点' ? 1 : 2;
      const hint = { 词汇: '词义对照', 概念: '概念说明', 公式: '公式关系', 列举: '分项要点', 要点: '正文摘录', 原题: '附答案的题目' }[item.kind];
      item.reason = [item.primary, count > 1 ? count + ' 份资料重复提及' : hint].filter(Boolean).join(' · ');
    }
    const selected = cards.sort((a, b) => b.priority - a.priority || b.ids.size - a.ids.size || b.score - a.score).slice(0, 200);
    for (const item of selected) options(item, selected);
    return selected.map(({ group, kind, ids, primary, score, ...card }) => card);
  }

  const api = Object.freeze({ extract });
  root.StudyEngine = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
