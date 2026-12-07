# 架构

一页说明当前状态。英文版见 [`ARCHITECTURE.en.md`](ARCHITECTURE.en.md)；长篇设计推演见 [`design/`](design/)。

## 1. 定位

a2ui-mesh 是"对话式 Agent"与"业务 UI"之间的服务端层：

- **输入**：一条用户消息，或一个标准 A2UI Action。
- **输出**：一个累计的 A2UI v0.9 Checkpoint，作为 Activity 发布到会话时间线。
- **永远不产出**：由模型给出的 HTML/CSS/JS、组件库 Props、endpoint、凭证、权限结论、价格或业务成功结论。

业务系统保留自己的 REST/RPC 接口、授权、事务、幂等与最终真相。组件从不直接调用业务 API。

## 2. 分层

| 层 | 包 | 负责 | 不得 |
|---|---|---|---|
| 协议 | `contracts` | 协议类型、Checkpoint 校验、`{ref, payloadDigest}` 身份 | 依赖 Node、React、Gateway |
| 会话 | `conversation-runtime` | 规范历史、Run、事件、Surface 所有权、sync/cancel、幂等 | 知道 Provider、业务端口或渲染器 |
| Agent | `agent-runtime` | 受信 Prompt、模型出境回执、Tool 候选、READ 循环、输出策略 | 执行 COMMAND、导入渲染器 |
| 业务 | `business-runtime` | 端口绑定、授权、输出 Schema、READ 回执 | 导入渲染器或模型代码 |
| 投影 | `ui-data-projection` | UI Data 与 Model Data 分离 | 让两侧字段互相泄露 |
| UI 规划 | `platform-gateway` | 候选生产、表单约束、发布、修复与降级 | 信任候选 |
| 编译 | `generative-ui-core` | 计划 Schema、Catalog/Binding/Action/图/预算校验、确定性 A2UI | 调模型或业务 API |
| 渲染 | `react-antd`、`vue-element` | 语义能力 → 宿主组件、草稿、本地校验、Action 发射 | 推断权限或调业务 API |
| 宿主 | `react-host-sdk`、`vue-host-sdk` | Chatbox、会话仓库、传输、Surface 生命周期 | 持有模型 Key 或业务地址 |

依赖方向由 `pnpm deps:check` 强制。能力包永不依赖 Gateway；Gateway 负责组装。

## 3. 会话 Wire

`platform-gateway` 实现 `HostConversationGatewayPort`，对外暴露：

```
GET    /health
POST   /v1/conversations                          开启
DELETE /v1/conversations/:id                      关闭
POST   /v1/conversations/:id/messages             发消息 → Run
GET    /v1/conversations/:id/events               SSE 事件流
POST   /v1/conversations/:id/actions              派发标准 Action
POST   /v1/conversations/:id/sync                 断线重连恢复
POST   /v1/conversations/:id/runs/:runId/cancel   取消生成
```

所有状态都以 `{organizationId, projectId, tenantId, environment}` + `registrationId` + `threadId` + `conversationId` 为隔离键，没有任何 Map 只用 `threadId` 做键。

## 4. 一轮对话

```
消息
→ ConversationRuntime.admit（cursor CAS，按 messageId 去重）
→ conversationResponder（由部署侧 Composition 注入）
    → 模型决策候选（文本 / READ Tool / UI 计划）
    → READ Tool：注册表 → 输入 Schema → 授权 → REST 调用
                 → unknown-first 输出 Schema → READ 回执
    → UI Data 投影 + Binding 证据 + Action 清单
    → 语义计划候选
    → GenerativeUiCompiler：Catalog、Binding、Action、图、预算、摘要
    → 发布协调器（一次修复机会，否则 fixed_fallback）
→ 历史提交 + AG-UI Run 事件 + Activity 快照（Checkpoint）
→ SSE 投递
```

校验失败绝不部分渲染。降级只有三种：文本回答、上一个已知良好 Checkpoint、固定模板。

## 5. 编译规则

候选可以表达：意图、`capabilityId`、父子边、稳定 local key、指向已验证 UI Data 的 Binding、白名单内的 `actionDefinitionId`、variant 与表现提示。

候选**不可以**表达：`catalogId`、渲染器 profile、协议版本、最终组件 ID、原生 Props、HTML/CSS/URL、SQL、Tool 名称、endpoint、凭证、权限结论、价格、库存、审批或订单状态。

硬预算（`G3_RESOURCE_BUDGET`）：80 节点、深度 8、12 个 Action、64 个 Binding、100 个重复项、计划 128 KB、文本 32 KB。

## 6. Catalog

`packages/contracts/src/generative-semantic-catalog-v2.json` 是权威；`semantic-catalog` 把它变成 React/Vue 共用的单一可执行 Zod API；漂移测试拒绝两端分叉。

22 个能力：`Button`、`Card`、`CheckBox`、`ChoicePicker`、`Column`、`DataTable`、`List`、`Metric`、`Row`、`StatusBadge`、`Text`、`TextField`、`Alert`、`Descriptions`、`Divider`、`EmptyState`、`Grid`、`Image`、`Money`、`NumberStepper`、`Progress`、`Result`。

Catalog 是"允许的能力集合"，不是"固定页面集合"。业务顺序（例如 定制 → 报价 → 确认 → 支付）由 WorkflowGuard 保证，而不是冻结布局。

## 7. 三种模式

| 模式 | 用途 | UI 结构 | 权限来源 |
|---|---|---|---|
| `generative_catalog` | 查询、展示、表单、低风险交互（默认） | 模型在允许能力内自由组合 | 仅 READ / 状态迁移候选 |
| `guarded_workflow` | 订餐、审批、支付 | 布局仍动态，但必备语义角色被固定 | WorkflowGuard + Action/COMMAND 边界 |
| `fixed_fallback` | 模型、校验、Catalog 或网络失败 | 文本、上一个已知良好 Checkpoint、模板 | 不增加任何能力 |

## 8. 不变量

1. 模型输出、业务响应、持久化状态与客户端输入一律先当作 `unknown`，通过 Schema 与策略后才进入领域代码。
2. 编译是确定性的、内容寻址的；相同的合法输入产出相同的输出。
3. 失败必须 fail closed，并给出稳定 reason code，绝不静默部分渲染。
4. 三件事不能互相替代：Schema 正确、授权正确、业务正确。
5. 渲染器是"愚钝"的：只解释已验证的 Checkpoint，不修复非法图。
6. 无运行时代码下载、无租户代码上传、发布包中无 Secret。