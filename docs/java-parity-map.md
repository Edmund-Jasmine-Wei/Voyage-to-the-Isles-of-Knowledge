# Python → Java 对等映射

迁移期记录：每个 Python 测试域在 Java 侧的对应位置，以及经确认的行为偏差。
删除 Python 后端（任务 5.4）前，本文件是唯一的行为对照总账。

## 测试映射（完成）

| Python | Java | 状态 |
|---|---|---|
| tests/test_server.py Routes.test_root_and_traversal | RoutesTest.traversalRejected | 部分（见偏差 1） |
| tests/test_server.py Routes.test_origin_and_host | RoutesTest.originAndHost | ✓ |
| tests/test_server.py Routes.test_offline_status... | RoutesTest.offlineStatusAndUnknownApi | ✓ |
| tests/test_server.py Materials（解析类） | com.zhiyu.parse.MaterialsTest（5 项全转，含 tiny_pdf 对拍） | ✓ |
| tests/test_server.py Routes.test_local_ai / test_mock_remote... | AiRoutesTest（本地 http mock，禁重定向、密钥不落响应） | ✓ |
| tests/test_server.py Routes.test_parse_route | AiRoutesTest.parseRouteOverHttp | ✓ |
| tests/test_store.py | com.zhiyu.store.StoreTest（8 项全转） | ✓ |
| tests/test_generator.py | GeneratorUnitTest（12 项）+ JobExecutionTest（6 项） | ✓ |
| （3.2 字节对拍） | ParityFixturesTest：python 生成的 constants/hashes/prompt_payloads ↔ Java 输出逐字节相等 | ✓ |
| （4.4 跨实现对拍） | CrossImplementationParityTest：python 写的 fixture.db → Java 导出逐字节相等、缓存键可重算命中、中断任务续跑结果与 python 续跑一致（scripts/dump_parity_db.py 可再生） | ✓ |
| tests/test_server.py Launch（批处理/启动） | com.zhiyu.cli.ConfigureCliTest（6 项：流程/校验/密钥不泄露/running 探测/batch 不变量） | ✓ |
| tests/engine.test.js / frontend.test.js | 保持 Node 运行，不迁移 | ✓ |

## 行为偏差（经批准保留）

1. **编码/点段穿越路径在 HTTP 连接器层拒绝（400，Tomcat 默认页）**
   - Python：`/../server.py`、`/%2e%2e/...`、`/..%5C...`、`/%2f...` 进应用层，统一 404 + `{"error": ...}` JSON。
   - Java：Tomcat 10.1 在连接器解析阶段直接回 400，**早于且严于**应用层校验；不泄漏任何文件内容，不进入路由。
   - 前端永远不会请求这类路径；应用层自身的规则（`.` 段、`:`、`\`、控制字符 → 404 路径无效。）仍然逐字保留，`/index.html:secret` 实测 404 JSON。
   - 判定：保留。安全语义等价（拒绝），状态码仅影响构造的非法请求。

2. **Office 解析实现方式调整（无行为偏差）**
   - design.md 原计划用 Apache POI；实测发现 python 版是纯 zipfile+ElementTree 手工解析（段落遍历、幻灯片按 presentation.xml 顺序、XML 守卫）。为保证行为逐字对等，Java 侧同样用 ZipFile+DOM 移植，**移除 poi-ooxml 依赖**。PDF 用 PDFBox（对应 pypdf），tiny_pdf 夹具双端提取一致。

3. **6.2 真实 key 复验**（用户侧待办）：Java 后端 + 假模型已全流程验证（CrossImplementationParityTest：12 页资料、引用逐字、缓存 0 调用、断点续跑）。上线真实 DeepSeek/Ollama 前建议手工跑一门课复核提示词实际效果。
4. **python 后端已退役**（5.4）：server.py/store.py/generator.py/launch.py/tests/test_*.py 从工作区删除；全部行为由 Java 测试 + 已提交夹具接管。生成端 python 可从 git 历史（删除提交的父版本）找回。

## 6.3 行为需求复验结论

- ai-course-generation 主规格 11 条 + 本变更新增 1 条：全部由 JUnit 对等测试与无头浏览器走查覆盖（见上表映射），无未验证项。
