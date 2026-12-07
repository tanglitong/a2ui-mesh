# 对话生成式 UI 架构决策 v1

**状态：** Accepted（仅设计方向）  
**决策日期：** 2026-08-15  
**Beads 根 Epic：** `a2m-on6` / `A2M-CGUI-V1`  
**实现授权：** 未授权；任何 Runtime、SDK、Gateway、Renderer 或 Demo 代码修改必须等待独立 Beads 授权 Gate

> **仓库裁剪说明（2026-12）**：本文保留 2026-08 决策时点的包清单与 Gate 表；其中 `production-runtime`、`gateway-core`、`apps/wire-*` 等已从当前仓库移除，现行能力以 `pnpm verify` 与代码为准。

## 1. 结论

A2UI Mesh 的默认产品路径由“入口选择固定 Scenario，按固定或有限 Recipe 渲染页面”调整为：

> **用户从 Chatbox 自由对话开始；Agent 在已注册业务 Tool、语义 Catalog、Binding、Action 和业务状态约束内，动态生成或更新 A2UI Surface。**

本决策不是让模型生成 React/Vue 代码，也不是开放任意 HTML、CSS、JavaScript 或组件库原生 Props。模型只产生不可信的 `GenerativeUiPlanCandidate`；服务端完成 Tool 授权、候选规范化、策略校验、稳定 ID 分配和 A2UI 编译。业务系统继续拥有权限、事务、价格、库存、审批、订单、支付和其他最终真相。

旧架构不是整体废弃。AG-UI/A2UI、Checkpoint、Renderer、Catalog Runtime、Business Port、Action Guard、Command Runtime、生产恢复和数据治理继续作为新主链的安全底座。被替换的是产品入口、UI 规划抽象、Agent/Tool 执行闭环以及“整页固定”的默认策略。

## 2. 为什么必须调整

当前实现能够证明固定 Surface 的协议、渲染、Action 和恢复，但不能提供目标交互：

- Host Gateway 只有 open/action/close，没有消息发送、事件订阅、取消生成和历史同步。
- Agent Runtime 当前不开放 Tool Calling，也没有真实 Provider Transport。
- 通用 UiPlan Validator/Compiler 只存在于设计，代码中仍是各 Demo 场景自己的 Compiler。
- 基础 React/Vue Catalog 只有 Text、Column、Button，无法覆盖表单、表格、筛选、卡片和分页。
- Demo 通过路由选择场景，查询只匹配冻结语句，客户资料通过按钮填入示例。
- 当前 `constrained_dynamic` 只允许预注册 Recipe 的有限 option；它是受控配置，不是对话生成式 UI。

如果继续沿用该主链，接入方仍需为每种业务结果预写页面或 Recipe，平台价值会退化为静态页面 Runtime。

## 3. 继承与废止边界

### 3.1 保留并继续加强

- 标准 AG-UI Run/Event 与 A2UI v0.9 wire；不 fork 上游协议。
- 完整累计 Checkpoint、Schema/Catalog/Graph/Binding 校验、staging/commit/LKG。
- React + Ant Design、Vue + Element Plus 的 Renderer Adapter 和 Host Component Extension。
- Business Port、项目 BFF、授权结果、Model Data Policy 和 ViewData/ModelData 分离。
- ActionDefinition、Action Guard、幂等 COMMAND、对账、TrustedExecutionHost。
- Conversation/tenant/registration 隔离、生产持久化、恢复、预算、审计和退场。
- 模型输入最小化、候选隔离、Output Policy 和 fail-closed。

### 3.2 改造

- `HostGatewayPort` 扩展为 Conversation Transport：message、action、sync、cancel、resume 和事件订阅。
- `AgentRuntimePort` 增加受控 Tool Loop、真实 Provider Transport 和多步执行证据。
- `ScenarioRuntime` 从“每个场景唯一页面控制器”调整为可选 `WorkflowGuard`；查询和展示不必预先建立完整状态机。
- `UiPlan` 从 Recipe 选择器升级为 Catalog 约束下的语义组件图。
- `PresentationHost` 从单 Surface 挂载器扩展为消息时间线中的 Surface Activity，并保留可选 Workspace 所有权转移。
- Catalog 从 Wire 最小三组件扩展到可生成真实业务 UI 的语义能力集合。

### 3.3 降级为辅助能力

- 固定 Recipe：只用于安全 fallback、恢复、不可用状态和接入方主动选择的强一致模板。
- Demo Scenario 路由：只保留开发调试入口，不再是用户的默认入口。
- 三个 Demo Compiler：迁移后删除或仅保留 Fixture 生成器，不再承担平台主编译职责。

### 3.4 明确废止

- “模型最多只能选择 Recipe/slot/variant”作为全平台默认限制。
- “COMMAND、确认、成功、失败必须固定整张页面”的规则。
- “Scenario 状态机是所有交互唯一控制者”的全局规则。
- 通过 Prompt 直接生成 React/Vue/AntD/Element Props 或任意代码。

## 4. 新产品交互

### 4.1 默认体验

1. 宿主挂载 Chatbox；用户不需要先选择业务页面。
2. 用户输入自然语言消息。
3. Conversation Gateway 建立标准 AG-UI Run，并向 Agent Orchestrator 提供已授权历史和能力清单。
4. Agent 可以输出文本、请求 READ Tool、提出受控 COMMAND 候选，或生成 `GenerativeUiPlanCandidate`。
5. Tool Gateway 独立校验并执行已注册业务能力；结果经 Model Data Policy 和 UI Data Projection 分别进入模型与 UI 路径。
6. UI Planner 根据用户意图、Tool 结果、当前 Surface 和可用 Catalog 生成组件图候选。
7. Validator/Normalizer 注入权威字段，检查风险、Binding、Action、资源和无障碍约束。
8. Deterministic Compiler 生成完整 A2UI Checkpoint，通过 AG-UI Activity 发布。
9. Surface 以内联消息呈现；复杂任务可由 Presentation Policy 转移到 Workspace，但只有一个可操作副本。
10. 后续对话更新同一 Surface 或创建新的 Turn Surface；历史与 Surface revision 保持可恢复关联。

### 4.2 三种示例如何变化

- **业务查询：** 任意自然语言条件 → Query Tool → 动态选择筛选器、统计卡、表格、列表或空态；后续消息可增删条件和列。
- **客户创建/编辑：** Agent 根据业务 input schema 和用户意图生成可编辑表单；用户可通过控件或对话补字段；保存必须走已注册 COMMAND。
- **订餐：** 对话进入订餐能力，菜单和定制 UI 动态生成；WorkflowGuard 确保口味、份数、报价、订单和支付顺序。模型可以改变展示，不能跳过业务前置条件。

三个场景继续只属于私有 Demo，不成为平台预设模式。真实项目可以注册完全不同的 Tool、WorkflowGuard、Catalog Extension 和策略。

## 5. 组合模型

### 5.1 三种模式

| 模式 | 用途 | UI 结构 | 业务权限 |
|---|---|---|---|
| `generative_catalog` | 查询、展示、表单、草稿、低风险交互；默认模式 | 模型可从当前认证语义 Catalog 生成有界组件图 | 只能引用当前 Allowlist 中的 READ/TRANSITION/COMMAND 候选；不能自行授权 |
| `guarded_workflow` | 订餐、审批、订单、支付等有业务顺序的任务 | 展示结构仍可动态；WorkflowGuard 决定状态、必填语义、可用 Action 和转换 | COMMAND/Trusted Host 必须经现有 Action/Command 边界 |
| `fixed_fallback` | 模型、校验、Catalog、网络或恢复失败 | 使用内容寻址安全模板或纯文本/LKG/宿主 fallback | 不增加新能力 |

`constrained_dynamic` 和 `fixed_recipe` 作为旧契约输入在迁移期可读取，但新 Release 必须映射到上述模式；迁移完成后不再作为默认 Authoring API。

### 5.2 GenerativeUiPlanCandidate

候选只允许表达：

- `intent` 与当前 Turn/Surface 更新意图；
- 语义 `componentCapabilityId`；
- 有界的 parent/child 关系和稳定的候选 local key；
- 从已验证 UI Data Projection 到语义 Props 的 Binding；
- 当前 Action Allowlist 中的 `actionDefinitionId`；
- 语义 variant、布局 role、priority、responsive hint 和 presentation hint；
- 空态、加载、错误和可访问性文案引用。

候选禁止表达：

- catalogId、runtime plugin、renderer profile、协议版本和最终组件 ID；
- React/Vue 类型、AntD/Element Props、HTML、CSS、脚本或 URL；
- SQL、任意 Tool 名称、endpoint、credential 或 Secret；
- 权限结论、价格、库存、审批、订单、支付或写入成功；
- 未注册 Action、未认证 Host Component、运行时代码下载；
- 超出节点、深度、数据、重复、文本、附件或生成预算的内容。

服务端 `GenerativeUiPlanNormalizer` 根据当前 Release、Client Capability、Catalog、Tool/Action Manifest、WorkflowGuard 和资源策略生成 `ValidatedGenerativeUiPlan`。Compiler 只接受内容寻址的 `ValidatedGenerativeCompileInput`，相同规范化输入必须产生相同 A2UI 与稳定组件 ID。

### 5.3 COMMAND 不固定整页

新规则固定的是命令语义，不是整张页面：

- 当前状态允许的 COMMAND、context schema、业务对象版本和幂等键固定；
- 必须展示的确认字段、风险文案和取消/返回能力固定；
- 受信能力、支付入口和业务结果来源固定；
- 模型可以在满足上述必备语义后选择布局、摘要、说明和辅助 READ 内容；
- Validator 必须证明 required semantic roles 恰好满足，危险 Action 不得被隐藏、改名或降级强调；
- 无法证明时使用 `fixed_fallback`，绝不渲染部分候选。

## 6. Agent 与 Tool Loop

### 6.1 Agent Orchestrator

Agent Runtime 不成为业务真相或第二个工作流引擎。一次 Run 可以在预算内执行：

```text
model request
→ text / tool candidate / UI plan candidate
→ candidate policy
→ READ Tool execution（如需要）
→ authorized result projection
→ next model step
→ accepted text + validated UI plan
→ terminal Run
```

`COMMAND` 不允许由模型自动执行。模型只能提出候选；客户端必须展示符合策略的确认语义，用户 Action 再进入 Action Gateway。是否允许某类无副作用自动 READ 由 Registration 与 Tool Policy 决定。

### 6.2 Provider Adapter

继续保留 `AgentRuntimePort` 可拔插边界。首个实现应同时提供：

- `DeterministicProviderTransport`：测试与离线 Demo；
- `OpenAICompatibleProviderTransport`：覆盖 OpenAI、DeepSeek 等兼容 Chat/Responses 风格端点，由部署注入 base URL、model、credentialRef 和区域策略；
- 可选框架 Adapter（Mastra/CopilotKit 等）只能位于 Adapter 层，不进入业务、UiPlan、Host SDK 和 Wire Contract。

不得让 Provider SDK 绕过 `ModelEgressTransport`、预算、DLP、Receipt 和 Output Policy。

### 6.3 Conversation History

- User、Assistant、Tool、UI Activity 都绑定同一 `ConversationScope + threadId + platformRunId`。
- Chat Timeline 保存可公开消息和 Surface Activity 引用，不把完整业务 UI Data 自动复制进模型历史。
- 每次模型请求只读取已提交 History Head 和经当前授权重新投影的数据。
- 同一 Turn 的文本与 UI 可以共同提交，也可以只有其一；终态前不得公开未经策略接受的内容。

### 6.4 传统业务 API 与参数闭包

业务系统继续提供普通 REST、RPC 或 GraphQL API；Agent、A2UI 组件和 Renderer 都不能直接选择 URL、method、credential 或任意请求字段。新实现必须按以下不可绕过的证据链执行：

```text
Agent Tool Candidate
→ a2m-on6.3.6：解析当前 Tool/Integration Set，unknown-first 校验参数并生成 NormalizedReadToolInvocation
→ a2m-on6.3.7：按 BusinessPortContract/Binding 确定性映射 path/query/header/body，执行 READ，校验响应并生成 ReadExecutionReceipt
→ a2m-on6.4.7：从已验证 Receipt 生成独立 UI Data Projection、Model Data Projection 和 Binding Evidence
→ a2m-on6.4.3：只消费已授权 UI Projection 的 GenerativeUiPlan Compiler
```

用户填写与写入走另一条链：

```text
Generated Input Component
→ Local Draft
→ Explicit A2UI Action
→ a2m-on6.5.7：重验 Surface/Action/Context，确定性投影 Command Input，注入 businessCommandId/业务版本
→ Certified BusinessPortBinding
→ 普通业务 API
→ Output Schema / error union / unknown-outcome reconciliation
```

客户端校验只改善交互；Gateway 必须把 Tool 参数、Action Context 和业务响应重新视为 `unknown`。业务系统仍需复验权限、库存、价格、审批、唯一性等最终规则。Schema 正确、授权正确和业务正确是三层不同保证，任何一层都不能由模型替代。

## 7. Host/Gateway 契约变化

`HostGatewayPort` 将由请求/响应式 Scenario API 扩展为以下最小能力：

- `openConversation`：返回 Conversation 身份、历史 cursor 和可选初始 Activity，不再强制初始业务 Checkpoint；
- `sendMessage`：提交用户消息和幂等 message ID；
- `subscribeEvents` 或标准 AG-UI transport：接收 Run、文本、Tool 状态和 A2UI Activity；
- `dispatchAction`：保留现有 Action authority；
- `syncConversation`：断线重连后恢复 committed history 与 active Surface；
- `cancelRun`：取消当前生成但不伪造业务撤销；
- `resumeInterrupt`：只在实际激活的 Adapter/Profile 支持时开放；
- `closeConversation`：释放所有权和本地资源。

React/Vue Host SDK 增加框架级 Conversation Store；Chatbox UI 可以由 Mesh 提供默认实现，也允许宿主替换外壳，但消息/Activity/Action 状态机不能由自定义外壳重写。

## 8. Catalog 与 Renderer

### 8.1 基础语义能力

首个生成式 Catalog 至少覆盖：

- layout：Stack、Row、Grid、Divider、Tabs；
- content：Text、Heading、Markdown、Image、Badge、Alert、Card、Statistic；
- data：List、DescriptionList、Table、Pagination、Empty、Loading；
- input：TextInput、TextArea、NumberInput、Select、MultiSelect、RadioGroup、Checkbox、Switch、DateInput；
- action：Button、ActionGroup、ConfirmationSummary；
- form：Form、Field、FieldGroup、ValidationSummary。

语义 Schema 必须由同一 Authoring Source 生成 React/AntD、Vue/Element、Prompt capability description、Validator 和 Fixtures。Prompt 不出现组件库名称。项目自定义组件继续通过构建期 Host Component Extension 安装，不允许运行时下载代码。

### 8.2 Renderer 保持愚钝

Renderer 只解释已验证 A2UI Checkpoint，不调用模型、业务 API 或 Tool，不推断权限，也不修复非法图。React/Vue 可以有不同 DOM 和组件库实现，但必须通过同一语义 Fixture 和 Action/Binding/a11y conformance。

## 9. 包迁移图

| 包/应用 | 处置 | 主要变化 |
|---|---|---|
| `packages/contracts` | 扩展 | Conversation message/event、GenerativeUiPlan、Tool Loop、Catalog capability、compile evidence |
| `packages/gateway-core` | 扩展 | 从 fixed fixture builder 扩展为通用 A2UI candidate validation/publication；保留 wire validator |
| `packages/platform-gateway` | 重大改造 | message ingress、AG-UI Run、history、sync/cancel、Agent/Tool/UI orchestration |
| `packages/agent-runtime` | 重大改造 | Tool Calling、多步 Run、真实 Provider Transport、UI candidate 输出 |
| `packages/scenario-runtime` | 重构 | 保留隔离、CAS、Action Guard；抽出可选 WorkflowGuard，取消所有任务必须固定 Scenario 页面 |
| `packages/business-runtime` | 扩展 | 提供可供 Tool Loop 使用的认证 READ/COMMAND facade；不向模型暴露原始 Port |
| `packages/react-antd` / `vue-element` | 扩展 | 语义 Catalog 从 3 个组件扩展到生成式基础能力 |
| `packages/react-host-sdk` / `vue-host-sdk` | 重大改造 | Conversation Store、消息提交、事件流和 Activity 生命周期 |
| `packages/presentation-host` | 扩展 | Chat Timeline Surface 与 Workspace 所有权；保留单 writer |
| `packages/project-integration` | 扩展 | Tool/Workflow/UI policy/Host extension Registration 闭包 |
| `packages/command-runtime` | 保留 | 仅对新 Action/Workflow evidence 做适配 |
| `packages/production-runtime` | 基本保留 | 接入新 history/run/tool records；不进入首个动态垂直切片 |
| `apps/react-demo` | 重写交互层 | Chatbox 主入口；三个场景改为 Tool/Workflow/Policy 示例，不再路由固定页面 |
| `apps/wire-*` | 保留历史 + 新 Fixture | 旧 T0-A 固定 Recipe 证据不可反向扩大；新增独立 Generative Wire Gate |

旧包不得先删除。迁移采用扩展契约、双路径 Fixture、Demo 切流、删除旧主路径的顺序；任何阶段都必须保持现有安全回归可运行。

## 10. 实施 Gate

Beads 数据库是执行顺序的机器权威；下表只提供人读索引。任何叶子即使进入 `ready`，也必须先满足其父 Gate 的授权决策，不能凭本表直接开始编码。

| Gate | Beads Epic / 决策 | 主要交付 |
|---|---|---|
| G0 | `a2m-on6.1` / `a2m-on6.1.1` | 本 ADR、同步文档、迁移边界和完整任务图 |
| G1 授权 | `a2m-on6.1.2` | 用户明确授权、Charter、ActivatedContractSet、Activation |
| G1 | `a2m-on6.2` | Conversation Wire、Gateway 消息流、React Chatbox |
| G2 | `a2m-on6.3` | Provider、Tool Input、传统 READ API 映射/响应校验、Tool Loop 与历史证据 |
| G3 | `a2m-on6.4` | UI/Model Data 分离、Binding 证据、生成式 Catalog/Compiler 与查询切片 |
| G4 | `a2m-on6.5` | 动态表单、Action→COMMAND API 映射、客户/订餐 WorkflowGuard |
| G5 | `a2m-on6.6` | Vue 同语义实现、生产适配、质量矩阵和迁移收口 |

### G0：设计与任务图

- 本决策、主架构、MVP 地图、工程规范和 Beads 图一致。
- 旧结论被标记为历史实现证据，不再代表当前产品主链完成。
- 无产品代码修改。

### G1：Conversation Wire

- Chatbox 可发送消息并收到标准 AG-UI Run/Text/A2UI Activity。
- History、sync、cancel、Surface ownership 和错误恢复可执行。
- 使用 Deterministic Agent 和基础 Catalog，不接真实 Business Port。

### G2：Agent Tool Loop

- 受控 READ Tool Calling、真实 OpenAI-compatible Provider、传统 API 请求映射、响应 Schema、预算/Receipt/Output Policy 闭合。
- 模型不能执行 COMMAND，不能绕过 Model Data Policy。

### G3：Generative UI Core

- 业务响应只能经授权 UI Data Projection/Binding Evidence 进入生成式编译；Model Data 独立最小化。
- GenerativeUiPlan Schema/Validator/Normalizer/Compiler 与动态 Graph Fixture 闭合。
- 扩展 React Catalog，查询垂直切片实现任意合法条件和动态结果布局。

### G4：Editable UI 与 Guarded Workflow

- 动态表单、本地 Draft、Binding、校验和客户保存闭合。
- Action Context → Command Input → 普通业务 API 请求/响应必须逐层 Schema 校验并可追踪。
- 订餐 WorkflowGuard 证明 UI 动态但业务步骤不可跳过。

### G5：Cross-renderer 与 Production Regression

- Vue/Element 同语义 conformance。
- production history/run/tool/outbox/预算/恢复适配。
- 浏览器主旅程、a11y、性能和失败矩阵通过。

每个 Gate 都需要独立 `GateExecutionCharter + ActivatedContractSet + GateActivationRecord` 或等价 Beads 授权记录。G0 通过不自动授权 G1。

## 11. 规模与停止条件

预计保留 60%–70% 现有基础代码，涉及 8–10 个包，新增或重构约 12,000–20,000 行代码与测试。可信本地版本预计 6–10 个工程周；生产级回归另计。该估算用于任务上限，不是交付承诺。

出现以下任一情况必须停止并重新评审：

- 为实现动态 UI 开放任意 HTML/CSS/JS、原生 Props 或运行时代码下载；
- Agent 必须绕过 Tool/Action Registry 才能完成核心旅程；
- 模型输出未经完整验证即可进入 Renderer、Tool 或 Canonical History；
- 查询、表单、订餐三个切片都需要业务专属平台分支；
- React 与 Vue 需要不同 UiPlan 或业务契约；
- 生成式链路无法在冻结资源预算内达到可接受延迟和成功率；
- 新架构使现有 COMMAND、支付、隔离或恢复保证退化。

## 12. 当前授权边界

本决策及新的 Beads 图可以被评审和封存，但不授权修改 `packages/`、`apps/` 或 `tests/` 中的产品实现。下一步只有在用户明确授权 G1 后，才创建或激活可领取的实现叶子。CopilotKit Playground 仅作为交互参考；是否采用其 React 外壳或 Agent 集成必须在 G1 的依赖/维护/许可 Spike 中决定，不能由本决策默认引入。
