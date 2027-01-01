# Proposal

## Why
对照 suxue.pro（育星速学）的三处高性价比借鉴点，且都贴合我们"诚实优先、宁缺毋滥"的宪法：① AI 交互面缺少同级可见免责声明（AI 可能出错，请对照原文）——目前只有原文解读一处有；② 新用户首次进入缺一次性的三步上手引导；③ 错题重练只有"原题再来"，没有"同考点变式"——答错之后换个问法/情境再练一题才叫真补漏。

## What Changes
- **AI 免责声明**：学习助手对话框（online）、AI 生成考点面板、法庭 AI 增强改写处，各显示一句可见的「AI 可能出错，请对照原文核查」；原文解读已有，保持统一措辞。
- **新手教程**：首页一次性「三步开始」引导卡（① 上传资料 → ② 知屿逐考点学 → ③ 开始复习），每账户/设备只出现一次，点「知道了」后不再出现；不阻塞操作。
- **错题变式重练**：错题本答错结果页新增「变式一练」按钮：接入模型时向 AI 要一道同考点变式单选（换情境/换问法，严格校验后才用）；未接入或 AI 失败时本地模板兜底（同考点另一道题 → 挖空变式）；都没有则中文提示、不假装成功。

## Capabilities
### New Capabilities
- `study-aids`: AI 交互的可见免责声明、首次三步上手引导（一次性、账户隔离）、错题变式重练（AI + 本地兜底）。

### Modified Capabilities
（无）

## Impact
public/tutor.js（免责声明 + variantQuestion）、public/generate.js（免责声明）、public/boost.js（免责声明）、public/workspace.js + public/app.js（新手引导）、public/workbook.js（变式一练）、public/lang/en.core.js（新词条）、public/home.css（引导卡样式）、public/sw.js（滚号 v15→v16）、tests/study-aids.test.js（新）；零 Java 改动。
