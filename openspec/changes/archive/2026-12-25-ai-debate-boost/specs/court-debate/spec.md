# Spec Delta: court-debate

## MODIFIED Requirements


### Requirement: 关键词提示可选且记档
系统 SHALL 提供"请求提示"动作：点击后展示从该回合对应碎片原文本地抽取的关键词 chips；提示的每次使用 MUST 计入本场答辩记录；关键词仅可插入为【】参考词，MUST NOT 自动填充整句答案。开启 AI 增强时，提示 chips 可额外附一枚模型给出的候选词，同样标注来源且记档。

#### Scenario: 使用提示
- **WHEN** 用户点击"请求提示"并插入一枚关键词
- **THEN** 作答框出现该词的【】包裹形态，判决书中"借助提示"计数 +1

#### Scenario: 不用提示
- **WHEN** 用户全程未点提示
- **THEN** 判决书显示"借助提示 0 次"
