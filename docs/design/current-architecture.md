# a2ui-mesh 当前架构权威索引

> 更新日期：2026-08-18  
> 范围：当前本地实现、分发边界与接入责任。长篇设计推演仍保留在
> [`architecture.md`](architecture.md)，但不得用历史候选方案覆盖本文的当前状态。

## 1. 当前结论

a2ui-mesh 当前主链是业务中立的对话生成式 UI 平台：模型理解用户意图并提出受控 READ Tool
或语义 UI 候选，Gateway 负责授权、Schema、策略、业务数据投影、验证和确定性 A2UI 编译，Host
使用已安装的 React/AntD 或 Vue/Element Renderer 展示。业务系统继续拥有 API、权限、事务和最终
真相。

本仓库已经完成该主链的**本地工程实现与自动化验证**，但尚未发布 npm/OCI 制品、接入真实企业
业务、完成产品 Pilot 或获得生产上线授权。`apps/mesh-gateway` 是生产中立的可组装服务边界，不是
开箱即用且已认证的生产服务。

## 2. 唯一运行链

```text
业务 Host / Chatbox
  → Conversation HTTP + SSE
  → Mesh Gateway
      → Model Decision Candidate
      → 授权 Tool / BusinessPortBinding
      → 传统业务 API
      → UI Data Projection
      → GenerativeUiPlan Candidate
      → Policy / Schema / Graph / Binding Validator
      → Deterministic A2UI Compiler
  → 累计 Checkpoint
  → React/AntD 或 Vue/Element Renderer
  → 标准 A2UI Action + 平台 sidecar
  → Gateway 重验 / WorkflowGuard / Business Port
```

模型不能输出 HTML、CSS、脚本、组件库原生 Props、endpoint、credential、权限字段或业务成功结论。
READ Tool 也必须经过 Registration、Binding、输入 Schema 和当前主体授权；COMMAND、支付、文件与
身份能力只从显式 Action/Trusted Host 边界进入。

## 3. 当前物理责任

| 责任 | 当前实现位置 | 允许内容 | 禁止内容 |
|---|---|---|---|
| 可部署 Gateway 组装边界 | `apps/mesh-gateway` | 配置、健康检查、HTTP/SSE 生命周期、项目提供的部署期 Composition | Demo 数据、Renderer、运行时租户代码、Secret |
| 对话与生成式平台能力 | `packages/conversation-runtime`、`agent-runtime`、`business-runtime`、`ui-data-projection`、`generative-ui-core`、`platform-gateway` | History/Run、Provider Adapter、Tool、投影、计划验证、编译与协调 | 业务实体硬编码、浏览器 UI |
| 协议与可移植契约 | `packages/contracts`、`packages/project-integration` | unknown-first Schema、内容寻址契约、Validator Profile | Framework Props、业务端点 |
| 语义组件 API | `packages/semantic-catalog` | React/Vue 共用的可移植组件 Schema | AntD/Element 实现、业务词汇、Gateway |
| Renderer | `packages/react-antd`、`packages/vue-element` | 语义组件到宿主组件库的适配、Binding、表单校验、Action 发射 | 业务 API、最终业务规则 |
| Host SDK | `packages/react-host-sdk`、`packages/vue-host-sdk` | Chatbox/Headless Store、Conversation Transport、Surface 生命周期 | 模型 Key、Business API 直连 |
| 私有本地 Demo | `apps/react-demo`、`apps/demo-gateway`、`apps/demo-business-api`、`packages/demo-contracts` | 查询和订餐的演示 Registration、确定性数据、可选 DeepSeek | 平台 npm/镜像闭包、生产凭证 |
| 纯技术验证输入 | `tests/fixtures/conformance` | 无业务含义的协议、组件、Binding、Action、恢复 Fixture | 用户旅程和业务状态机 |

React Demo 已是 Host-only 浏览器应用。业务查询、订餐、模型调用、Tool/COMMAND 和 Mock REST
数据都在两个 Demo 服务中；删除的浏览器 Scenario/Mock 目录不得恢复为快捷实现。

## 4. 项目接入方实际提供什么

接入项目提供：

1. 业务 Host 安装 Host SDK 与选定 Renderer，并登记 `entrypointId`、主题、语言和已安装 Runtime
   Profile。
2. 服务端部署 `apps/mesh-gateway` 的项目 Composition，接入自己的认证、Provider、Registration、
   BusinessPortBinding、策略和持久化适配器。
3. 业务系统继续提供普通 REST/RPC API；参数结构、授权、幂等与事务规则不因 A2UI 改写。
4. Integration Owner 以版本化 Schema 把允许的 Tool 参数确定性投影到 API path/query/header/body，
   响应先作为 `unknown` 校验，再投影为 UI Data 和独立的 Model Data。
5. 只有基础语义 Catalog 确实缺能力时，项目才在自己的构建中增加 Host Component Extension；
   扩展组件不能访问网络、Secret 或直接提交业务。

Demo 的 `apps/demo-gateway` 和 `apps/demo-business-api` 只是上述两个项目侧责任的可运行示例，不能被
复制进通用 Mesh Gateway 镜像。

## 5. 表单与 Action 当前约束

- `FormConstraintManifest` 由项目/Registration 提供，绑定可移植字段、Binding 和提交 Action。
- Provider 生成的较弱或冲突约束会被可信 Manifest 覆盖；缺失、重复或无法定位的目标 fail closed。
- React 与 Vue 使用同一字段校验算法；必填、长度、格式、选择数量和数值范围在请求发出前验证。
- Gateway 返回的稳定业务 `reasonCode` 只能经 `ActionErrorMappingContract` 映射为预注册字段/公开
  文案；原始后端错误、堆栈和敏感字段不进入 UI。
- 按钮 pending/停止、客户端校验失败、服务端字段错误、重试和旧 Surface 拒绝是 Host/Renderer
  生命周期的一部分，不由业务组件临时实现。

## 6. 语义 Catalog 当前约束

`packages/contracts/src/generative-semantic-catalog-v2.json` 冻结组件成员、顺序、可移植字段和
requiredness；`@a2ui-mesh/semantic-catalog` 提供 React/Vue 共用的可执行 Zod API。两个 Renderer 只
保留框架实现，同一 capability 使用同一个 Schema 对象。漂移测试会拒绝 JSON 权威与可执行 Schema
不一致。

Catalog 是允许能力集合，不是固定页面集合。模型可在预算、Binding 与 Action allowlist 内按每次
对话动态组合表格、卡片、列表、指标、描述、状态、图片、表单和反馈组件；业务流程顺序仍由
WorkflowGuard/业务系统控制。

## 7. 分发与离线边界

- 前端制品目标：Host SDK + 选定 Renderer + 已认证语义扩展。当前工作区均为 `private`，尚未发布。
- 后端制品目标：Mesh Gateway 基础镜像/离线构建上下文 + 项目部署期 Composition。仓库 Dockerfile
  已静态验证闭包；当前机器没有 Docker，因此不声称本地镜像已构建。
- 业务 API、数据库和凭证不打入平台包。endpoint/credential 由部署环境 Binding 与 Secret 管理解析。
- 禁止运行时上传租户代码或下载未认证插件；组件和 Gateway Adapter 都是构建/部署期闭包。

## 8. 权威与证据优先级

发生冲突时按以下顺序处理：

1. 当前 Gate 激活记录、内容寻址机器契约、Schema、Validator Profile 与封口 Evidence；
2. 本文的当前物理责任、接入和状态说明；
3. 已接受 ADR/Decision 中的架构理由；
4. `architecture.md` 的长期目标和历史风险草图；
5. Demo 文案、截图和原型。

本地绿色测试只能证明对应代码/契约在冻结环境内通过，不证明 npm/OCI 已发布、真实业务已接入、
用户价值成立、生产基础设施满足或上线获批。

## 9. 当前复现入口

```bash
export PATH="$HOME/.nvm/versions/node/v24.18.0/bin:/opt/homebrew/bin:$PATH"
pnpm install --frozen-lockfile
pnpm demo:dev          # React :4173 / Demo Gateway :8787 / Demo Business API :8788
pnpm demo:check        # 三服务真实 HTTP/SSE smoke
pnpm verify       # 仓库完整本地门禁
```

生产中立 Gateway 的构建/配置边界见 [`deploy/mesh-gateway/README.md`](../../deploy/mesh-gateway/README.md)；
项目契约见 [`project-integration-v1.md`](project-integration-v1.md)；本地体验见
[`guides/dynamic-v2-demo.md`](guides/dynamic-v2-demo.md)。

