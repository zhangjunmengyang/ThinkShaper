# AI质量评测、延迟与成本控制

解决AI产品上线前后的质量评测体系、延迟与交互体验权衡、单位API可变成本核算，以及模型链路追踪（Model Trace Capture）的隐私边界与QA验收。

## 配套成果

- [AI推荐画布模板](../../assets/templates/ai/AI推荐画布模板.md)
- [AI产品形态评估矩阵模板](../../assets/templates/ai/AI产品形态评估矩阵模板.md)
- [AI评测与模型追踪规格模板](../../assets/templates/ai/AI评测与模型追踪规格模板.md)
- [AI推荐画布示例-SaaS账单催款](../../assets/examples/ai/AI推荐画布示例-SaaS账单催款.md)
- [AI推荐画布示例-强监管临床试验](../../assets/examples/ai/AI推荐画布示例-强监管临床试验.md)
- [AI功能做前风险评审示例-会议纪要](../../assets/examples/ai/AI功能做前风险评审示例-会议纪要.md)


## measure-instrumentation-spec - Version History

在 AI 产品的埋点与隐私设计中，采集模型链路数据时需重点把握以下判断：
1. 模型链路追踪（Model Trace Capture）首先是隐私决策，而非可观测性决策：传统埋点事件（Event）携带预先选定的结构化属性，而模型 Trace 携带用户自由输入的文本、模型输出、检索上下文（retrieval context）和工具调用（tool call），可能包含任何未预料到的敏感数据；即使没有直接用户输入，功能也可能把租户文档写入 Trace 存储。此外 Trace 是嵌套运行拓扑，扁平的事件清单（Event Inventory）无法承载，因此应扩展“PII 与隐私考量”而非硬塞进事件表。
2. 触发条件：只要采集任何模型输入、输出、检索上下文或工具调用，就必须明确 Trace 采集规则与数据分类（data classes）。
3. 双边界最小化与失败即阻断（fail-closed）：脱敏/最小化必须在两个边界分别决策——出站前（pre-egress，离开当前进程发往外部采集器之前）和存储前（pre-storage），且每个边界都要声明脱敏失败时的阻断行为（fail-closed），避免原始租户内容在脱敏前就流出到外部采集器。
4. 保留与删除穿透：保留策略不仅要说明保存多久和由什么机制删除，还必须回答“用户的删除请求如何触达已被复制到评测集（evaluation set）中的 Trace”。
5. 采样策略：均匀随机采样（uniform sample）不适合发现罕见故障；用于诊断不良输出的 Trace 应对已被检查机制标记（flagged）的异常样本进行过采样（oversample），同时明确访问权限（谁可读、读取是否记日志）与用户退出机制（opt-out）。
6. Trace 采集的测试验收原则：在 PRD/埋点规格阶段，应说明“必须证明什么”，而不是替 QA 编排具体的测试脚本（因为规格编写时并不了解采集器拓扑和故障注入机制）。要求 Trace 表的每一行都有 QA 负责、且可能失败的真实测试，覆盖正常路径与故障/降级路径（如证明脱敏失败时原始 Trace 不会越过任一边界），记录测试位置与负责人，未测项必须显式标为未测而不能省略。
