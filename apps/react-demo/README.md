# A2UI Mesh React Demo

这是仓库内唯一的私有体验应用。它使用真实 `ReactHostSdk`、HTTP/SSE Conversation Port、
React/AntD Renderer、Binding 与 Action 流程。浏览器不读取模型 Key，也不直接调用业务 API。

## 启动

在仓库根目录安装依赖后运行：

```bash
pnpm demo:dev
```

打开 `http://127.0.0.1:4173/`。根地址只有一个自由 Chatbox；快捷提示只发送文本，不选择场景或 Recipe。模型可以在同一会话内选择查询、订餐或澄清。

当前体验重点：查询结果可在同一授权数据上动态切换表格、卡片、列表和统计；订餐的菜单、定制和报价
由模型在 Catalog/Binding/Action 白名单内组合，订单确认、提交、支付和结果则由固定安全界面接管。后者
不是动态能力不足，而是为了防止模型伪造业务写入或支付结果。

验证命令：

```bash
pnpm demo:check
pnpm demo:test:e2e
pnpm verify:react-demo-scaffold
```

`demo:check` 构建并探测三服务；`demo:test:e2e` 执行 Gateway、Business API 和 React 的确定性测试。全仓门禁仍为
`pnpm verify`。

## Chatbox 替换层级

`@a2ui-mesh/react-host-sdk` 同时提供三种宿主接法：直接使用默认 `ConversationChatbox`；通过
`header`、`textTurn`、`pendingIndicator`、`composer` 与 `activityRenderer` 插槽替换局部展示；或直接
订阅 Headless `ReactConversationStore` 实现完整业务外壳。三种方式都复用 Store 的发送、取消、失败
重试、历史恢复和 Action 分发，业务自定义 UI 不持有 Gateway，也不重写协议状态机。

## 目录与数据流

| 位置                                             | 职责                                                            |
| ------------------------------------------------ | --------------------------------------------------------------- |
| `src/main.tsx`                                   | 创建 HTTP Gateway Port 并挂载 React                             |
| `src/app/App.tsx`                                | 挂载单一自由 Chatbox                                            |
| `src/components/DynamicConversationSurface.tsx`  | 打开统一 Conversation Store，并将 A2UI Activity 嵌入消息时间线  |
| `src/components/ConversationActivitySurface.tsx` | 使用正式 Presentation Host 渲染经过验证的累计 Checkpoint        |
| `../demo-gateway`                                | 模型决策、授权 Tool、Projection、UI Planning、Compiler、COMMAND |
| `../demo-business-api`                           | 传统查询、菜单、报价、订单与支付真相 REST API                   |

```mermaid
sequenceDiagram
  participant U as User
  participant H as React Host
  participant S as ReactHostSdk
  participant G as Demo Gateway :8787
  participant B as Business API :8788
  participant V as React/AntD Renderer

  U->>H: send free text / operate component
  H->>S: openConversationStore(entrypointId) / send / dispatch(action)
  S->>G: Host Gateway contract call
  G->>B: authorized READ or explicit COMMAND
  B-->>G: traditional JSON business result
  G-->>S: AG-UI text + validated Checkpoint + Action authority
  S->>V: validate, stage, commit
  V-->>U: interactive semantic components
```

组件不直接访问 Business Port；Gateway Orchestrator 是任务状态和 Action 的唯一控制者；Compiler
只接收已验证 ViewData；Renderer 只解释已登记 Catalog。浏览器物理依赖中不包含 Business Runtime、
Command Runtime、Scenario Runtime、模型 Runtime 或业务 API 实现。

## Demo Registration 从哪里读

- 订餐 READ、Guard 与 COMMAND：`apps/demo-gateway/src/food-*`；
- 查询 Tool Schema 与真实数据：`apps/demo-gateway/src/main.ts`、`apps/demo-business-api/src/business-search.ts`；
- 两阶段模型主链：`apps/demo-gateway/src/decision-runtime.ts`、`conversational-orchestrator.ts`。

React Demo 不保存任何场景 Handler、查询 Planner、业务 Mock Port 或模型适配器；订餐和查询仅是
Demo Gateway 的 Registration，不是平台预设模式。

## 与真实接入的区别

这个 Demo 只用于本地体验，不是部署模板：进程重启会丢失内存命令记录和演示数据，也不证明真实
身份、数据库、支付或生产可用。真实项目仍需部署产品 Gateway，并让 Gateway 通过版本化 Business
Port/项目 BFF 调用业务 API；业务系统继续负责权限、事务、幂等和最终真相。Demo 中的查询与订餐
能力不是平台模式上限，接入项目可以定义完全不同的 Tool、工作流和语义组件。

## 注释与评审规则

- 非测试模块顶部说明责任和主要数据流；
- 导出的 contract、函数、Hook、类和组件使用 TSDoc 说明边界；
- 状态转换、安全、幂等、恢复与生命周期只解释不明显的原因；
- 不用注释掩盖过大函数，注释必须与代码事实同步；
- 场景或组件不得引入 `fetch`、Secret、远程模型或生产凭证。
