# 来源血缘与取舍

本次从 27 条原始 skill 候选出发，读取 27 份 skill 正文和 9 份补充资料。全文由 AIOPC 的 Gemini 按领域方法重写，另开新会话独立复查。正文可独立使用，原文用于追溯。

原文保留原作者文字和署名，不覆盖、不翻译；中文方法是重新组织后的表达。上游大多使用会变化的 HEAD，实际版本以快照和 SHA-256 标识，未声称固定了 Git commit。

每条方法保留起草时的取舍；独立复查进一步收紧或修正的部分以当前正文为准，相关修改编号也列在方法下。修改前后的精确片段保存在复查记录的 applied 数组（从 1 编号）。

## 原始 skill 的采用决定

| 来源 | 处理 | 原文 | 采用或舍弃的理由 |
| --- | --- | --- | --- |
| [ai-inventory](https://github.com/anthropics/claude-for-legal/blob/HEAD/ai-governance-legal/skills/ai-inventory/SKILL.md) | 未合并 | [快照](../provenance/upstream/ai-inventory-s-d6632162656c2994/120267d371a5487e396dc25ecf6241d586069ea8afeb6293793cd2aa01ba83d0.txt) | 领域错配：欧盟 AI 法案法务合规登记册，非业务运营。 |
| [vendor-ai-review](https://github.com/anthropics/claude-for-legal/blob/HEAD/ai-governance-legal/skills/vendor-ai-review/SKILL.md) | 未合并 | [快照](../provenance/upstream/vendor-ai-review-s-4a99c5703bc9f3f6/32506aea8fba97213f305f487445736960b381357305dd88c4d2c0ca6a5daade.txt) | 领域错配：法务专项供应商 AI 合同条款红线审阅，超出业务运营职责。 |
| [vendor-agreement-review](https://github.com/anthropics/claude-for-legal/blob/HEAD/commercial-legal/skills/vendor-agreement-review/SKILL.md) | 未合并 | [快照](../provenance/upstream/vendor-agreement-review-s-c602f7a112420fd3/d26de70c87fe7061fd4832ced5bce2c90ea078abe3f9d3a9982ed09a48c0d0e4.txt) | 领域错配：商业法务供应商主协议（MSA）逐条审阅与红线谈判。 |
| [vendor-check](https://github.com/anthropics/knowledge-work-plugins/blob/HEAD/legal/skills/vendor-check/SKILL.md) | 改写采用 | [快照](../provenance/upstream/vendor-check-s-5ca6016ee8ded627/38be57a5e9e959874d2cb78e8493211664bc452e6225cb5bdbb8b12e6f444d2e.txt) | 核心采用：跨系统既有供应商协议状态、自动续约到期预警、文件缺口检查与无连接降级。 |
| [capacity-plan](https://github.com/anthropics/knowledge-work-plugins/blob/HEAD/operations/skills/capacity-plan/SKILL.md) | 改写采用 | [快照](../provenance/upstream/capacity-plan-s-bbddf8d6d5487258/3b8f1379471eae19e5be26c750681ad0c6054f4c8cdbf79c94309fcf46957ea8.txt) | 核心采用：团队产能规划（人/预算/时间维度、留白缓冲原则、需求缺口与情景推演）。 |
| [change-request](https://github.com/anthropics/knowledge-work-plugins/blob/HEAD/operations/skills/change-request/SKILL.md) | 改写采用 | [快照](../provenance/upstream/change-request-s-79b859ea7d5ec2a9/b1ee71cc1fecb22c7d27e2e00171f5d62fb54c405095b51098dacfea0447d8d7.txt) | 核心采用：变更管理四步法、具体化影响分析、沟通计划与强制回滚预案。 |
| [compliance-tracking](https://github.com/anthropics/knowledge-work-plugins/blob/HEAD/operations/skills/compliance-tracking/SKILL.md) | 未合并 | [快照](../provenance/upstream/compliance-tracking-s-353e15a65439f3ea/644d393abdfddc8c37f7a7804f601e7bbd476e95571e6dcb4d916e478ba8ebd5.txt) | 领域偏离且内容单薄：聚焦 SOC 2/ISO/GDPR 合规框架概念清单，缺乏可独立执行的运营方法。 |
| [process-doc](https://github.com/anthropics/knowledge-work-plugins/blob/HEAD/operations/skills/process-doc/SKILL.md) | 改写采用 | [快照](../provenance/upstream/process-doc-s-7aaa3a470b73b932/fceeeddb363e813ba831f9f2de1adb4c7e45ad179366bbb9ea9e40377abe96a9.txt) | 核心采用：业务流程文档化框架（目的、范围、RACI、流程图、异常清单与指标）。 |
| [process-optimization](https://github.com/anthropics/knowledge-work-plugins/blob/HEAD/operations/skills/process-optimization/SKILL.md) | 改写采用 | [快照](../provenance/upstream/process-optimization-s-02920d1872b1496a/14099838fdbfca24057e934fc22ed17f94629c5e9c9cec470f32e3063d0575f9.txt) | 核心采用：流程优化四步法（现状映射、五类浪费识别、未来态去瓶颈、效果度量）。 |
| [risk-assessment](https://github.com/anthropics/knowledge-work-plugins/blob/HEAD/operations/skills/risk-assessment/SKILL.md) | 改写采用 | [快照](../provenance/upstream/risk-assessment-s-0e7982b16548a1c2/82e29810a762c396a56f92bbd5c5afd252f7a07c6be69a246c28f7b82c4086d9.txt) | 核心采用：运营风险评估矩阵（可能性×影响）、六大风险分类与标准风险台账。 |
| [runbook](https://github.com/anthropics/knowledge-work-plugins/blob/HEAD/operations/skills/runbook/SKILL.md) | 改写采用 | [快照](../provenance/upstream/runbook-s-d99ccbeaf0948f2f/c5c3eaa4c22fff96ec7239ce67eb3e100661b20a2818749e2f7ee21787233185.txt) | 核心采用：高频值守 Runbook 结构（权限前置、精确动作、失败分支、排障表、回滚与升级人）。 |
| [status-report](https://github.com/anthropics/knowledge-work-plugins/blob/HEAD/operations/skills/status-report/SKILL.md) | 改写采用 | [快照](../provenance/upstream/status-report-s-53c554568c8f61bc/8c3a21075294a5c5b7a1a7930613e53f0afbdbc12cf9e05d4bd08e6950c0a0d9.txt) | 核心采用：周期性运营状态报告（结论先行、红黄绿健康度、KPI 趋势、风险与待决策事项）。 |
| [vendor-review](https://github.com/anthropics/knowledge-work-plugins/blob/HEAD/operations/skills/vendor-review/SKILL.md) | 改写采用 | [快照](../provenance/upstream/vendor-review-s-d9deccde32744393/c2a959a7ed068e34a83984cf223754062e6819deb0ba1ca33eb747b4cc808d5e.txt) | 核心采用：供应商 TCO 核算、风险与绩效维度、横向对比矩阵及谈判杠杆。 |
| [inventory-planner](https://github.com/anthropics/knowledge-work-plugins/blob/HEAD/small-business/skills/inventory-planner/SKILL.md) | 改写采用 | [快照](../provenance/upstream/inventory-planner-s-1019f817a21d8c65/e7a1b6955c2a992f7d688f9976400face8993ce2573a18bd1aa5f6a834b1cb8a.txt) | 核心采用：双窗口动销、保守缺货预测、扣在途补货、滞销现金盘点、季节性门槛与采购审批门禁。 |
| [build-game-inventory](https://github.com/mengto/skills/blob/HEAD/agent-skills/game-development/build-game-inventory/SKILL.md) | 未合并 | [快照](../provenance/upstream/build-game-inventory-s-b22740e8d54f9a50/361fed9d464173899301651ea3e1313ce17f28472a236edcb0e022763bb945ee.txt) | 关键词错配：游戏开发背包/装备/掉落系统设计与持久化测试。 |
| [support-operations](https://github.com/ncklrs/startup-os-skills/blob/HEAD/skills/support-operations/SKILL.md) | 改写采用 | [快照](../provenance/upstream/support-operations-s-394fda87b5f32eb0/049623b9efa3d59b8f05fcaff479d9d46bb8ad844f72fbfd63d8a907977fb3f1.txt) | 核心采用：L0-L3 分层支持、严重度分级升级、人力测算公式与反模式；剥离无证据固定阈值。 |
| [shopify-inventory-management](https://github.com/nexscope-ai/ecommerce-skills/blob/HEAD/shopify-inventory-management/SKILL.md) | 未合并 | [快照](../provenance/upstream/shopify-inventory-management-s-ecedb07a2619c80a/963972295d749457c8b7a9da6a1a9573751206f6daff4736e1d7f88e12978429.txt) | 无实质内容：第三方电商工具宣传与安装介绍页。 |
| [supply-chain-optimization-shopify](https://github.com/nexscope-ai/ecommerce-skills/blob/HEAD/supply-chain-optimization/supply-chain-optimization-shopify/SKILL.md) | 改写采用 | [快照](../provenance/upstream/supply-chain-optimization-shopify-s-f49cc1e091e47703/da1dde82e43d238206425ead18aeaccf985dddc57bcb747e74a230905b77f40a.txt) | 部分采用：提取履约成本拆解与瓶颈诊断逻辑；剥离硬编码费率与行业基准，改为按账单核验。 |
| [supply-chain-optimization-tiktok](https://github.com/nexscope-ai/ecommerce-skills/blob/HEAD/supply-chain-optimization/supply-chain-optimization-tiktok/SKILL.md) | 边界参考 | [快照](../provenance/upstream/supply-chain-optimization-tiktok-s-9239d8d228653221/f58d0618033ba185f6ca9b1813c2926369bd1a66b30a79456cc27372f6d273f9.txt) | 多渠道背景：补充内容电商达人佣金、高退货率与短爆款周期对库存周转的影响，不照搬硬编码数字。 |
| [supply-chain-optimization-walmart](https://github.com/nexscope-ai/ecommerce-skills/blob/HEAD/supply-chain-optimization/supply-chain-optimization-walmart/SKILL.md) | 边界参考 | [快照](../provenance/upstream/supply-chain-optimization-walmart-s-35f4b862042a077f/637c02dfbb542e5b0f390ac3423ff4f8e6db95ea92a822233b3b9ae07ecad3ed.txt) | 多渠道背景：补充不同平台仓储费与长期仓储罚金差异对清库存策略的影响，不照搬硬编码费率。 |
| [tiktok-shop-inventory](https://github.com/nexscope-ai/ecommerce-skills/blob/HEAD/tiktok-shop-inventory/SKILL.md) | 未合并 | [快照](../provenance/upstream/tiktok-shop-inventory-s-ea9d0a0b7d1448ba/51cc08897680d046ab8b8505efc9f12749e92cd2f19e139a99da251c67b5b292.txt) | 无实质内容：第三方电商工具宣传与安装介绍页。 |
| [sop-creator](https://github.com/ognjengt/founder-skills/blob/HEAD/skills/sop-creator/SKILL.md) | 改写采用 | [快照](../provenance/upstream/sop-creator-s-9529a3bbf4e03338/b81b345419db1835a2e64ab2480b1921c939210e4b7bef8df49c27bcf65b5f36.txt) | 核心采用：面向零基础执行者的 SOP 编写规范（单步单动作、动词开头、预期结果、前置警告与质检）。 |
| [scheduling-and-queue](https://github.com/social-media-skills/skills/blob/HEAD/skills/scheduling-and-queue/SKILL.md) | 未合并 | [快照](../provenance/upstream/scheduling-and-queue-s-de267197c1a0d775/e3fbb6ab88abe92777440b61661c9da9ddee142f96e15007ba225dba1c0b6e6a.txt) | 领域错配：社交媒体内容排期与发布工具（WoopSocial）操作。 |
| [gitops-workflow](https://github.com/wshobson/agents/blob/HEAD/plugins/kubernetes-operations/skills/gitops-workflow/SKILL.md) | 未合并 | [快照](../provenance/upstream/gitops-workflow-s-caec6e941a8e02c1/f9f620a4a4beb07c160794ecc0d471960a1aa98a18910d9096be018ffb34ec28.txt) | 关键词错配：Kubernetes GitOps（ArgoCD/Flux）基础设施工艺。 |
| [helm-chart-scaffolding](https://github.com/wshobson/agents/blob/HEAD/plugins/kubernetes-operations/skills/helm-chart-scaffolding/SKILL.md) | 未合并 | [快照](../provenance/upstream/helm-chart-scaffolding-s-79a297e1bcdd7001/d277c3d3a1b669e4fb8bcd3a36fdec7d7ad1becc2f2ff908c841ddf306e622ed.txt) | 关键词错配：Kubernetes Helm Chart 打包与模板开发。 |
| [k8s-manifest-generator](https://github.com/wshobson/agents/blob/HEAD/plugins/kubernetes-operations/skills/k8s-manifest-generator/SKILL.md) | 未合并 | [快照](../provenance/upstream/k8s-manifest-generator-s-0c665e16656e512a/489acd7b8fef07286a9b7d37879252e340e297f51a718d1e4ff30cfaf3b5f262.txt) | 关键词错配：Kubernetes YAML 资源清单生成。 |
| [k8s-security-policies](https://github.com/wshobson/agents/blob/HEAD/plugins/kubernetes-operations/skills/k8s-security-policies/SKILL.md) | 未合并 | [快照](../provenance/upstream/k8s-security-policies-s-54b8362f4c985a16/13c693f24c8b8a6a23b4441e6f7528b18e735b8da4b9b5a642fef5b6969445a7.txt) | 关键词错配：Kubernetes 集群安全策略（NetworkPolicy/RBAC/OPA）。 |

## 方法血缘

### 业务运营四类场景分流与职责边界

来源性质：本次编辑补充，非上游实证结论。

编辑整合：在主文建立“订单补货/供应商/例行标准与产能/变更与异常”四分支入口，明确对外采购、发信、系统变更需用户确认，法务条款红线与底层 IT 运维及时移交。

正文位置：[SKILL.md](../SKILL.md)。

该方法所在章节的后续修订：5, 6, 7，见 [复查精确修改](../provenance/review-2026-11-21.json)。

### 双窗口动销测算、保守缺货预测与补货量计算

来源：[s-1019f817a21d8c65](../provenance/upstream/inventory-planner-s-1019f817a21d8c65/e7a1b6955c2a992f7d688f9976400face8993ce2573a18bd1aa5f6a834b1cb8a.txt) 的「Step 2 — Compute velocity, both windows」；[s-1019f817a21d8c65](../provenance/upstream/inventory-planner-s-1019f817a21d8c65/e7a1b6955c2a992f7d688f9976400face8993ce2573a18bd1aa5f6a834b1cb8a.txt) 的「Step 3 — Project stockout dates, conservatively」；[s-1019f817a21d8c65](../provenance/upstream/inventory-planner-s-1019f817a21d8c65/e7a1b6955c2a992f7d688f9976400face8993ce2573a18bd1aa5f6a834b1cb8a.txt) 的「Step 4 — Size the reorder」。

7天/28天双窗口区分短期波动与稳态需求；缺货日按较高速率保守算，补货量按28天稳态速率（目标覆盖+交期-现有-在途）并按箱规/MOQ取整；排除缺货期零销量误判，历史不足直接标明。

正文位置：[SKILL.md](../SKILL.md)、[references/order-inventory-and-replenishment.md](order-inventory-and-replenishment.md)。

该方法所在章节的后续修订：5, 6, 7, 8, 9, 10，见 [复查精确修改](../provenance/review-2026-11-21.json)。

### 滞销/积压现金盘点、季节性门槛与采购审批门禁

来源：[s-1019f817a21d8c65](../provenance/upstream/inventory-planner-s-1019f817a21d8c65/e7a1b6955c2a992f7d688f9976400face8993ce2573a18bd1aa5f6a834b1cb8a.txt) 的「Step 5 — Handle the items that are not moving」；[s-1019f817a21d8c65](../provenance/upstream/inventory-planner-s-1019f817a21d8c65/e7a1b6955c2a992f7d688f9976400face8993ce2573a18bd1aa5f6a834b1cb8a.txt) 的「Step 6 — Apply seasonality only where history supports it」；[s-1019f817a21d8c65](../provenance/upstream/inventory-planner-s-1019f817a21d8c65/e7a1b6955c2a992f7d688f9976400face8993ce2573a18bd1aa5f6a834b1cb8a.txt) 的「Step 8 — Draft POs and vendor emails, with approval」。

零动销与积压货单列并汇总占压现金，严禁算可售天数或建议补货；历史不足一年禁用季节性系数，改向负责人确认；PO 与供应商邮件须列明金额并获用户确认后发出。

正文位置：[references/order-inventory-and-replenishment.md](order-inventory-and-replenishment.md)。

该方法所在章节的后续修订：8, 9, 10，见 [复查精确修改](../provenance/review-2026-11-21.json)。

### 多渠道履约与供应链成本结构拆解

来源：[s-f49cc1e091e47703](../provenance/upstream/supply-chain-optimization-shopify-s-f49cc1e091e47703/da1dde82e43d238206425ead18aeaccf985dddc57bcb747e74a230905b77f40a.txt) 的「Cost Structure (Shopify/DTC)」；[s-9239d8d228653221](../provenance/upstream/supply-chain-optimization-tiktok-s-9239d8d228653221/f58d0618033ba185f6ca9b1813c2926369bd1a66b30a79456cc27372f6d273f9.txt) 的「Bottleneck Diagnosis Focus」；[s-35f4b862042a077f](../provenance/upstream/supply-chain-optimization-walmart-s-35f4b862042a077f/637c02dfbb542e5b0f390ac3423ff4f8e6db95ea92a822233b3b9ae07ecad3ed.txt) 的「Cost Structure (Walmart)」。

剥离原文所有硬编码费率与毛利阈值，改写为通用单笔履约成本拆解（货值、头程、仓配、尾程、渠道费、退货损耗与资金占用），并给出按实际账单核验的瓶颈检查清单。

正文位置：[references/order-inventory-and-replenishment.md](order-inventory-and-replenishment.md)。

该方法所在章节的后续修订：8, 9, 10，见 [复查精确修改](../provenance/review-2026-11-21.json)。

### 供应商总拥有成本（TCO）与风险综合评估

来源：[s-d9deccde32744393](../provenance/upstream/vendor-review-s-d9deccde32744393/c2a959a7ed068e34a83984cf223754062e6819deb0ba1ca33eb747b4cc808d5e.txt) 的「Evaluation Framework」；[s-d9deccde32744393](../provenance/upstream/vendor-review-s-d9deccde32744393/c2a959a7ed068e34a83984cf223754062e6819deb0ba1ca33eb747b4cc808d5e.txt) 的「Output」。

覆盖新引入、续约与多方比选：除报价外强制核算实施、迁移、运维与退出成本，评估单点依赖与连续性风险，输出推进/谈判/放弃结论与谈判杠杆。

正文位置：[SKILL.md](../SKILL.md)、[references/vendor-lifecycle-and-review.md](vendor-lifecycle-and-review.md)。

该方法所在章节的后续修订：4, 5, 6, 7, 11，见 [复查精确修改](../provenance/review-2026-11-21.json)。

### 供应商既有协议盘点、到期预警与法务移交

来源：[s-5ca6016ee8ded627](../provenance/upstream/vendor-check-s-5ca6016ee8ded627/38be57a5e9e959874d2cb78e8493211664bc452e6225cb5bdbb8b12e6f444d2e.txt) 的「Workflow」；[s-5ca6016ee8ded627](../provenance/upstream/vendor-check-s-5ca6016ee8ded627/38be57a5e9e959874d2cb78e8493211664bc452e6225cb5bdbb8b12e6f444d2e.txt) 的「Step 4: Gap Analysis」；[s-5ca6016ee8ded627](../provenance/upstream/vendor-check-s-5ca6016ee8ded627/38be57a5e9e959874d2cb78e8493211664bc452e6225cb5bdbb8b12e6f444d2e.txt) 的「Step 6: Handle Missing Sources」。

按合同系统→CRM→邮件→文档库→聊天记录顺序盘点并归并别名；检查 NDA/MSA/DPA/SLA/保险齐套性与自动续约通知期；未接入系统如实声明范围，条款红线修订移交法务。

正文位置：[references/vendor-lifecycle-and-review.md](vendor-lifecycle-and-review.md)。

该方法所在章节的后续修订：4, 11，见 [复查精确修改](../provenance/review-2026-11-21.json)。

### 业务 SOP 与高频操作手册（Runbook）双轨编写

来源：[s-7aaa3a470b73b932](../provenance/upstream/process-doc-s-7aaa3a470b73b932/fceeeddb363e813ba831f9f2de1adb4c7e45ad179366bbb9ea9e40377abe96a9.txt) 的「Output」；[s-9529a3bbf4e03338](../provenance/upstream/sop-creator-s-9529a3bbf4e03338/b81b345419db1835a2e64ab2480b1921c939210e4b7bef8df49c27bcf65b5f36.txt) 的「Writing Rules」；[s-d99ccbeaf0948f2f](../provenance/upstream/runbook-s-d99ccbeaf0948f2f/c5c3eaa4c22fff96ec7239ce67eb3e100661b20a2818749e2f7ee21787233185.txt) 的「Output」。

合并三篇文档技能并消重：SOP 侧重跨角色协同与新人上手（RACI、单步单动作、预期结果、可量化质检），Runbook 侧重值守与重复操作（权限前置、精确步骤、失败分支、回滚与升级人）。

正文位置：[SKILL.md](../SKILL.md)、[references/routine-ops-sop-and-capacity.md](routine-ops-sop-and-capacity.md)。

该方法所在章节的后续修订：5, 6, 7，见 [复查精确修改](../provenance/review-2026-11-21.json)。

### 流程现状映射、五类浪费识别与去瓶颈重构

来源：[s-02920d1872b1496a](../provenance/upstream/process-optimization-s-02920d1872b1496a/14099838fdbfca24057e934fc22ed17f94629c5e9c9cec470f32e3063d0575f9.txt) 的「Analysis Framework」。

将原文提纲扩展为可操作步骤：还原现状耗时与交接点，按等待/返工/多余交接/过度加工/重复手工打标，未来态优先删步骤、并行化、改串联审批为轻量检查点，并定义前后对比指标。

正文位置：[references/routine-ops-sop-and-capacity.md](routine-ops-sop-and-capacity.md)。

### 留白式产能规划与结论先行状态汇报

来源：[s-bbddf8d6d5487258](../provenance/upstream/capacity-plan-s-bbddf8d6d5487258/3b8f1379471eae19e5be26c750681ad0c6054f4c8cdbf79c94309fcf46957ea8.txt) 的「Utilization Targets」；[s-bbddf8d6d5487258](../provenance/upstream/capacity-plan-s-bbddf8d6d5487258/3b8f1379471eae19e5be26c750681ad0c6054f4c8cdbf79c94309fcf46957ea8.txt) 的「Output」；[s-53c554568c8f61bc](../provenance/upstream/status-report-s-53c554568c8f61bc/8c3a21075294a5c5b7a1a7930613e53f0afbdbc12cf9e05d4bd08e6950c0a0d9.txt) 的「Output」。

产能测算扣除会议、休假与突发支撑，禁止按 100% 排满，原文岗位利用率区间改为参考起点而非硬指标，配合多情景推演；状态汇报以红黄绿健康度与 3 句摘要开头，把待决策事项附上建议方案。

正文位置：[references/routine-ops-sop-and-capacity.md](routine-ops-sop-and-capacity.md)。

### 四步变更管理、强制回滚与运营风险台账

来源：[s-79b859ea7d5ec2a9](../provenance/upstream/change-request-s-79b859ea7d5ec2a9/b1ee71cc1fecb22c7d27e2e00171f5d62fb54c405095b51098dacfea0447d8d7.txt) 的「Change Management Framework」；[s-79b859ea7d5ec2a9](../provenance/upstream/change-request-s-79b859ea7d5ec2a9/b1ee71cc1fecb22c7d27e2e00171f5d62fb54c405095b51098dacfea0447d8d7.txt) 的「Output」；[s-0e7982b16548a1c2](../provenance/upstream/risk-assessment-s-0e7982b16548a1c2/82e29810a762c396a56f92bbd5c5afd252f7a07c6be69a246c28f7b82c4086d9.txt) 的「Risk Assessment Matrix」；[s-0e7982b16548a1c2](../provenance/upstream/risk-assessment-s-0e7982b16548a1c2/82e29810a762c396a56f92bbd5c5afd252f7a07c6be69a246c28f7b82c4086d9.txt) 的「Risk Register Format」。

把变更申请与风险台账打通：变更影响必须量化到具体人群与流程（禁止写“影响所有人”），先讲原因再讲动作，强制附带回滚触发条件与验证步骤；风险按可能性×影响分级并指定唯一责任人。

正文位置：[SKILL.md](../SKILL.md)、[references/change-risk-and-exception-handling.md](change-risk-and-exception-handling.md)。

该方法所在章节的后续修订：5, 6, 7，见 [复查精确修改](../provenance/review-2026-11-21.json)。

### 异常与工单分层响应（L0-L3）、严重度升级与反模式纠偏

来源：[s-394fda87b5f32eb0](../provenance/upstream/support-operations-s-394fda87b5f32eb0/049623b9efa3d59b8f05fcaff479d9d46bb8ad844f72fbfd63d8a907977fb3f1.txt) 的「The Support Tier Model」；[s-394fda87b5f32eb0](../provenance/upstream/support-operations-s-394fda87b5f32eb0/049623b9efa3d59b8f05fcaff479d9d46bb8ad844f72fbfd63d8a907977fb3f1.txt) 的「Severity Levels」；[s-394fda87b5f32eb0](../provenance/upstream/support-operations-s-394fda87b5f32eb0/049623b9efa3d59b8f05fcaff479d9d46bb8ad844f72fbfd63d8a907977fb3f1.txt) 的「Anti-Patterns」。

提炼 L0 自助→L1 一线→L2 专家→L3 研发/管理层的分层承接与带上下文升级机制，保留人力测算公式结构；剥离原文硬编码的 CSAT/FRT/单票成本绝对值，改为团队自定 SLA 基线；吸收“防踢皮球、防为指标提前关单”等反模式。

正文位置：[references/change-risk-and-exception-handling.md](change-risk-and-exception-handling.md)。

### 虚构全链路案例“青禾家居”与即用交付模板集

来源性质：本次编辑补充，非上游实证结论。

编辑原创虚构案例：以虚构家居品牌“青禾家居”为例，完整演示旺季前补货测算与滞销现金盘点、3PL 续约 TCO 评估与协议缺口检查、发运 SOP 变更回滚及爆单异常升级，并配套可直接复用的中文交付模板。

正文位置：[references/templates-and-worked-example.md](templates-and-worked-example.md)。

该方法所在章节的后续修订：1, 2, 3, 12, 13，见 [复查精确修改](../provenance/review-2026-11-21.json)。

## 冲突与取舍

- 流程文档存在三份重叠来源（process-doc 偏流程与 RACI、sop-creator 偏极简分步写作、runbook 偏值守与故障回滚）：取舍为按用途双轨合一——跨角色协同与新人上手用 SOP，高频值守与应急处置用 Runbook，避免维护两套重复文档。
- 多份电商供应链与客服原文（supply-chain-optimization-*、support-operations）包含大量硬编码费率、毛利红线、CSAT/SLA 与单票成本数字：一律剥离为“需按企业实际账单与合同核验的诊断维度”，不冒充通用真理。
- 原始资料混入法务合同红线审阅（vendor-ai-review、vendor-agreement-review、ai-inventory）与游戏/K8s/社媒排期技能：明确排除错领域材料，仅在供应商管理中保留“协议齐套盘点”与“发现条款风险时移交法务”的边界。

## 补充资料快照

| 原始文件 | 原文快照 |
| --- | --- |
| [skills/scheduling-and-queue/references/examples.md](https://github.com/social-media-skills/skills/blob/HEAD/skills/scheduling-and-queue/references/examples.md) | [s-e32ca67dea7e70da](../provenance/upstream/examples-s-e32ca67dea7e70da/23bb7773284974d8077d18ac0d9423feca4d77ddd8e2da1f85e05807d4d8e9d4.txt) |
| [skills/scheduling-and-queue/references/platform-publishing.md](https://github.com/social-media-skills/skills/blob/HEAD/skills/scheduling-and-queue/references/platform-publishing.md) | [s-4e435c6bf90d21ba](../provenance/upstream/platform-publishing-s-4e435c6bf90d21ba/1774f8aefb8fe670e6b72a45b12875f3df3c6de3d04811dbd129c8bf14ac1858.txt) |
| [skills/scheduling-and-queue/references/safety-and-confirmation.md](https://github.com/social-media-skills/skills/blob/HEAD/skills/scheduling-and-queue/references/safety-and-confirmation.md) | [s-e379259f24067543](../provenance/upstream/safety-and-confirmation-s-e379259f24067543/d87452ea308e57e0388551bc60abf97c6637e3eec8dc67e78c9bceafcf243345.txt) |
| [skills/scheduling-and-queue/references/scheduling-workflow.md](https://github.com/social-media-skills/skills/blob/HEAD/skills/scheduling-and-queue/references/scheduling-workflow.md) | [s-535e6137ab2be1d8](../provenance/upstream/scheduling-workflow-s-535e6137ab2be1d8/6ef9f74366966a691d8487da787f8020051ba093874c5339ab7b61efa1072011.txt) |
| [plugins/kubernetes-operations/skills/gitops-workflow/references/argocd-setup.md](https://github.com/wshobson/agents/blob/HEAD/plugins/kubernetes-operations/skills/gitops-workflow/references/argocd-setup.md) | [s-31eda5453370af69](../provenance/upstream/argocd-setup-s-31eda5453370af69/a3c40bac1613b7453856e01be9a263c05a83e24a2da709da8a4e147887f5385d.txt) |
| [plugins/kubernetes-operations/skills/gitops-workflow/references/sync-policies.md](https://github.com/wshobson/agents/blob/HEAD/plugins/kubernetes-operations/skills/gitops-workflow/references/sync-policies.md) | [s-871c0713c84bdacf](../provenance/upstream/sync-policies-s-871c0713c84bdacf/abd386160b2e8c4d25ceea1e8a8bf142cae72f5587ddcb7c62851c9c6aaa81c7.txt) |
| [plugins/kubernetes-operations/skills/helm-chart-scaffolding/references/details.md](https://github.com/wshobson/agents/blob/HEAD/plugins/kubernetes-operations/skills/helm-chart-scaffolding/references/details.md) | [s-37679cf832b678e0](../provenance/upstream/details-s-37679cf832b678e0/ff0511db5366f0cea3dfa98800e2d921bab2e22f423d5c331853826b54dd39b6.txt) |
| [plugins/kubernetes-operations/skills/k8s-manifest-generator/references/details.md](https://github.com/wshobson/agents/blob/HEAD/plugins/kubernetes-operations/skills/k8s-manifest-generator/references/details.md) | [s-4b25517cbe60cd19](../provenance/upstream/details-s-4b25517cbe60cd19/69bf500ff981ab6b5aeb9c7bdb34a461c49f8bfd665e03c1311dafe9aa4b91b1.txt) |
| [plugins/kubernetes-operations/skills/k8s-security-policies/references/rbac-patterns.md](https://github.com/wshobson/agents/blob/HEAD/plugins/kubernetes-operations/skills/k8s-security-policies/references/rbac-patterns.md) | [s-cf7b0493d82519e2](../provenance/upstream/rbac-patterns-s-cf7b0493d82519e2/0b63b0f25e81e5b941a4eec3415e63ebd931d88402f0278c155550b635ab7010.txt) |

## 许可与核对记录

| 仓库 | 许可记录 |
| --- | --- |
| anthropics/claude-for-legal | [已取得的许可文本](../provenance/licenses/anthropics--claude-for-legal/cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30.txt) |
| anthropics/knowledge-work-plugins | [已取得的许可文本](../provenance/licenses/anthropics--knowledge-work-plugins/a6946284993aeec75c7d75906064b66210c46051e562077efb30eb6dcfe72e26.txt) |
| mengto/skills | [已取得的许可文本](../provenance/licenses/mengto--skills/b2a071ba22fefd803f4e9d1f5c777dd79c62d191695586a1a73fd4d0ebd051c6.txt) |
| ncklrs/startup-os-skills | 未取得，保持未知 |
| nexscope-ai/ecommerce-skills | [已取得的许可文本](../provenance/licenses/nexscope-ai--ecommerce-skills/ea4c0fa8d65010101a252d82ac6ac399a5000dcaaa5d6bc116383b6f5488bfbf.txt) |
| ognjengt/founder-skills | [已取得的许可文本](../provenance/licenses/ognjengt--founder-skills/1b52399c913f9c98cd64bcb0e73e3564e3de5afba0568ebf162739adde08d375.txt) |
| social-media-skills/skills | [已取得的许可文本](../provenance/licenses/social-media-skills--skills/0da5befdfbe93f4dd08098d43fcd115c8455ae4fef7672f800e761e843727c13.txt) |
| wshobson/agents | [已取得的许可文本](../provenance/licenses/wshobson--agents/f89abb55d9f073f38f1703e4518f0613c788c6174be7f13b8dfe48a1c076c746.txt) |

仓库许可不替代对第三方嵌入材料的权利核对。原文的权利仍归上游作者，中文重写不改变原文归属。

[完整血缘记录](../provenance/lineage.json) · [独立反思与离线试用](../provenance/review-2026-11-21.md) · [维护说明](../provenance/README.md)
