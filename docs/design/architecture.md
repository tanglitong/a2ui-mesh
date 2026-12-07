# A2UI Mesh 对话生成式运行时架构设计

> 文档状态：对话生成式架构 v1 与 CG-G1～G5 本地技术实现终审 PASS；旧固定/约束式 Runtime 仅为可复用底座、`fixed_fallback` 和历史技术证据
> 更新日期：2026-08-18
> 当前结论：业务中立 Conversation、受控 Tool Loop、Generative UI、双 Renderer、生产中立 Gateway 组装边界和私有三服务 Demo 已在本地完成；真实 Pilot、企业业务系统、Provider 生产配置和生产部署未声明
> 适用范围：本目录的新方向，不继承旧 A2UI Mesh 为主方案

当前物理实现、接入、分发和证据优先级以
[`current-architecture.md`](current-architecture.md)为准；本文继续作为完整设计记录与长期生产目标。

## 1. 文档目的

本文定义并记录一套可嵌入多个业务项目的对话生成式 Agent UI Runtime。系统以 Chatbox 自由对话为默认入口，可选右侧 Workspace；Agent 在接入项目登记的 Tool、WorkflowGuard、语义 Catalog、Binding 和 Action 约束内动态生成 A2UI，同一份语义契约由 React + Ant Design 或 Vue 3 + Element Plus 的认证实现解释。仓库内 Demo 只验证本地技术链，多场景、多项目产品价值仍须真实 Reuse/Pilot 证据后才能对外宣称。

本文是架构与决策基线；相应本地参考实现已经存在，但只覆盖当前仓库冻结的契约和 Mock/本地环境。新增真实业务接入仍须按第 23 节冻结当前 Gate 所需契约，逐项通过第 24 节门禁，并获得对应 Gate 的明确授权。

规范性范围：[对话生成式 UI 架构决策 v1](decisions/conversational-generative-architecture-v1.md) 对产品入口、组合模式、Agent/Tool 主链、包迁移和新 Gate 具有优先权。旧机器契约、代码和验收器仍是其已实现能力的事实来源，但不能反向覆盖新决策；第 8、9、23、24 节仍含旧固定/约束式路线的迁移材料，冲突时按该决策的“继承与废止边界”处理。任何产品代码改动仍需独立授权和冻结的字段级契约。

## 2. 结论与产品定位

### 2.1 结论

方案有条件可行。推荐建设：

> 一个可安装的业务中立对话生成式 UI Runtime，以 Chatbox 为入口，以注册 Tool、可选 WorkflowGuard、Catalog-constrained Generative UiPlan 和 Renderer Catalog Family 接入任意业务，并通过可替换 Agent Runtime 接入模型或 Agent 框架。

旧 Draft 0.9 已补齐 Business Integration、ViewData Assembly 与 Host Component Extension 的机器契约和内容寻址正反 Fixtures，并完成协议、固定/约束式 Runtime、Renderer、生产参考与 Workspace 的本地实现。零预设迁移将业务示例收口到私有 `apps/demo-gateway`、`apps/demo-business-api` 与 `packages/demo-contracts`，`apps/react-demo` 只保留 Host/Chatbox/Renderer。CG-G1～G5 已在这些底座上完成 Conversation Transport、受控 Agent Tool Loop、Generative UiPlan/Compiler、生成式语义 Catalog、Guarded Workflow、React/Vue 一致性及本地生产恢复。该 PASS 只证明本仓库冻结契约与 Mock/本地参考环境，不等同于真实 Pilot、企业 Provider 配置或生产上线。

### 2.2 不是什么

本项目不是：

- 订餐专用应用；订餐只是私有 React Demo 中的事务型示例。
- 通用低代码平台、运行时代码生成器或任意 HTML 页面生成器。
- 运行时下载并执行远程组件的插件市场。
- A2A、多 Agent、Supervisor 或通用 Workspace 平台。
- Mastra 的重新实现。
- Ant Design 与 Element Plus 的完整 API 抽象层。

### 2.3 第一阶段目标

初始验证序列的总目标如下；它们按第 24 节多个独立 Gate 依次验证，不要求在第一个 PoC 同时完成：

1. 用户消息、文本、Tool 状态、A2UI Activity 与 UI Action 可以经 AG-UI 完成可靠往返和恢复。
2. Agent 可在授权范围内调用 READ Tool，并提出 Catalog-constrained `GenerativeUiPlanCandidate`。
3. 服务端 Validator/Normalizer/Compiler 可以将候选确定性编译为完整 A2UI Checkpoint。
4. 首先用 React + Ant Design 证明自然语言查询、动态表单和受保护工作流三种能力。
5. 再证明同一语义 UiPlan 可由 Vue + Element Plus 的 Catalog Runtime 一致解释。
6. 默认在 Chatbox 消息时间线渲染；复杂 Surface 可按 Presentation Policy 转移到 Workspace。

只有第二个真实项目证明 Tool、WorkflowGuard、Generative UI Policy 和 Host Extension 的复用成立，才对外声明平台化价值。

### 2.4 产品假设边界

订餐只作为协议 Fixture，不自动等于首个商业或企业 Pilot 场景。开始真实 Pilot、业务接入或产品 Runtime PoC 前，必须在 [产品假设与价值验证](product-validation.md) 中完成首场景准入，冻结目标用户、真实任务、真实当前流程、Chatbox 入口、业务结果、Discover 实验、主指标、护栏和 Kill 标准；只使用冻结 Fixture 的技术 R0/Wire 不在此列，也不能声称产品价值。后续 Gate 的指标只在各自 `freezeAt` 到达时阻塞，不能用假数据原型声称已证明真实性能、成本或商业收益。

本项目需要单独证明 A2UI 的增量价值，而不是默认“有聊天和卡片就有价值”。同一任务比较：真实当前流程、Chat 路由/深链预填、Chat + Recipe A2UI；纯文本 Chat 仅在能完成相同业务终点时加入。Discover 证明用户价值，Reuse 证明多项目边际成本，Production 前的经济案例决定是否值得承担平台固定成本；任一层不成立都收缩或停止。

## 3. 核心设计原则

1. **业务系统是真相源。** Agent Memory、AG-UI State、A2UI DataModel 和 Workspace 快照均不是业务数据库。
2. **模型输出是不可信候选。** 必须通过 Schema、Catalog、路径、Action、状态和资源限制校验。
3. **Prompt 不适配组件库。** Prompt 只理解语义 Catalog 能力；Catalog 与具体 UI 库由 Compiler/Renderer 处理。
4. **模型生成展示，不取得业务权威。** Tool allowlist、WorkflowGuard、权限、交易、Action 和幂等由平台与业务系统处理。
5. **展示内容与展示位置分离。** UiPlan/A2UI 描述“生成什么”，Presentation Policy 决定“放在哪里”。
6. **一个 Surface 只有一个可操作宿主。** Chatbox 与 Workspace 不得同时保留可提交副本。
7. **Mastra 可用但不可渗透。** Mastra 隔离在 AgentRuntimePort 后，业务与前端不依赖其私有类型。
8. **优先复用官方 Runtime。** 不重写 SSE、AG-UI 事件累计、A2UI MessageProcessor、DataModel 和 Binding。
9. **小交集、可分族。** 只把双 Renderer 都通过验证的少量能力晋升为 Portable Core；复杂能力允许进入 Renderer Catalog Family。
10. **渐进建设。** 首期不做场景市场、动态代码、拖拽工作台、多 Agent 和复杂长期记忆。
11. **生成式不等于任意代码。** `generative_catalog` 允许模型从认证语义 Catalog 生成有界组件图；COMMAND/Trusted Host 固定语义和前置条件但不固定整页，失败才使用 `fixed_fallback`。

## 4. 总体架构

```mermaid
flowchart TB
    U["用户：文本或 UI 操作"]

    subgraph CLIENT["宿主前端"]
        HOST["React / Vue 宿主项目"]
        PRESENT["Presentation Host<br/>Chatbox / Workspace / Fullscreen"]
        AGCLIENT["AG-UI Client 与 Activity Bridge"]
        SURFACE["ClientSurfaceStore 与 A2UI web_core"]
        RENDER["React + AntD<br/>或 Vue + Element Plus"]
    end

    subgraph GATEWAY["Agent Gateway"]
        ENDPOINT["AG-UI Endpoint"]
        BRIDGE["AgUiRuntimeBridge"]
        REGISTRY["权威 Registry<br/>Registration / Session / Surface / Catalog"]
        CONVERSATION["Conversation Runtime<br/>消息、历史、Run、Surface"]
        WORKFLOW["可选 WorkflowGuard<br/>状态、必填语义、Action"]
        UIPIPE["Tool/UI Projection → Generative UiPlan<br/>Validator / Normalizer → A2UI Compiler"]
        AGENTPORT["AgentRuntimePort"]
        AGENTADAPTER["Certified Agent Adapter<br/>Direct Provider / Mastra"]
        ACTION["Action Gateway"]
        TOOL["Tool Gateway"]
    end

    subgraph BUSINESS["宿主业务系统"]
        API["用户 / 部门 / 订单 / 审批 / 报表 API"]
        DB["业务数据库"]
        EXT["支付 / 文件 / 地图等外部服务"]
    end

    U --> HOST --> PRESENT --> AGCLIENT
    AGCLIENT <--> ENDPOINT
    ENDPOINT --> BRIDGE
    BRIDGE --> REGISTRY
    BRIDGE --> CONVERSATION
    BRIDGE --> ACTION
    CONVERSATION --> REGISTRY
    CONVERSATION --> WORKFLOW
    ACTION --> REGISTRY
    CONVERSATION --> AGENTPORT --> AGENTADAPTER
    CONVERSATION --> TOOL
    AGENTADAPTER --> TOOL
    TOOL --> API
    API --> DB
    API --> EXT
    CONVERSATION --> UIPIPE --> ENDPOINT
    AGCLIENT --> SURFACE --> RENDER --> PRESENT
```

逻辑上分六个运行层和三个横切治理面；物理上首期控制为少量包和一个 Gateway，不拆成微服务。三个横切治理面分别是：主题/国际化/时间，安全/数据治理，以及质量/可观测性。它们在第 17、18、20 节集中定义，但约束全部运行层。

## 5. 第 1 层：宿主接入与展示

### 5.1 职责

- 向现有 React 或 Vue 项目提供安装入口。
- 提供 Chatbox、Surface 挂载槽位和未来 Workspace 插槽。
- 提供登录身份、项目、租户、语言、时区、主题等宿主上下文。
- 声明客户端支持的 Catalog、Renderer 与 Presentation 能力。
- 管理本地瞬时交互状态和未提交草稿。

宿主接入层提供 Chatbox 挂载能力，但不替产品决定入口。首个 Pilot 的入口位置、曝光时机、能力提示、Thread 范围、恢复和清空规则由产品假设冻结；V0 默认使用页面上下文入口，不在只有一个场景时提前建设全局助手。

### 5.2 SDK 配置草案

```ts
interface A2uiClientConfig {
  gatewayUrl: string;
  projectId: string;
  environment: "development" | "test" | "production";
  enabledScenarios: string[]; // 仅用于展示/预加载 hint，不参与服务端授权或场景路由
  locale: string;
  timeZone: string;
  themeProfileId: string;
  authProvider: AuthProvider;
  presentationHost: PresentationHost;
}

interface OpenConversationRequest {
  entrypointId: string;
  existingThreadId?: string; // 仅允许恢复同一 Registration 的既有 ConversationScope
}

interface ConversationClient {
  sendMessage(input: {
    clientMessageId: string;
    text: string;
    expectedHistoryHeadPayloadDigest: string;
  }): Promise<{ platformRunId: string }>;
  subscribeEvents(input: {
    afterCursor?: string;
  }): AsyncIterable<AgUiEvent | MeshConversationControlEvent>;
  dispatchAction(input: ValidatedClientAction): Promise<void>;
  syncConversation(input: { afterCursor?: string }): Promise<ConversationSyncSnapshot>;
  cancelRun(input: { platformRunId: string }): Promise<void>;
  resumeInterrupt?(input: NormalizedResume): Promise<void>;
  close(): Promise<void>;
}
```

`openConversation` 不再要求立即返回业务 Surface；它可以只返回 Conversation/Thread 身份与空 History Head。用户消息是默认生成入口，页面 `entrypointId` 只限定服务端可用的 Registration、Tool、WorkflowGuard、Catalog 与 Policy allowlist，不能预选一张固定页面。宿主 SDK 必须提供可替换 Chatbox 外壳所需的 Conversation Store，但自定义外壳不得绕过 message/action/sync/cancel 状态机。

浏览器传入的 `projectId`、环境、`enabledScenarios`、语言、时区、主题和客户端能力全部只能视为请求 hint，不能建立身份、权限、场景路由或 Release。宿主每个页面/菜单只能提交服务端已登记的 `entrypointId`；Gateway 必须解析唯一 Registration，再生成下述可信上下文。

### 5.3 ResolvedExecutionContext

```ts
interface TenantPartitionKey {
  organizationId: string;
  projectId: string;
  environment: "development" | "test" | "production";
  tenantId: string;
}

interface ConversationScopePayload {
  partition: TenantPartitionKey;
  userId: string;
  agentId: string;
  threadId: string;
  registrationId: string;
}

type ConversationScope = ContentAddressedEnvelope<ConversationScopePayload>;

interface EntrypointScenarioBindingPayload {
  bindingVersion: "1";
  entrypointId: string;
  partition: TenantPartitionKey;
  registrationId: string;
  agentId: string;
  entryMode: "contextual" | "explicit_menu" | "global";
  allowedOrigins: [string, ...string[]];
  threadPolicy: "new_isolated_scope" | "resume_same_registration_only";
  contextProjectionSchemaId?: string;
  status: "active" | "draining" | "blocked";
}

type EntrypointScenarioBinding =
  ContentAddressedEnvelope<EntrypointScenarioBindingPayload>;

interface ScenarioRouteAssertionPayload {
  entrypointId: string;
  entrypointBindingPayloadDigest: string;
  registrationId: string;
  agentId: string;
  threadId: string;
  authSessionId: string;
  authEpoch: number;
  clientInstanceId: string;
  origin: string;
}

type ScenarioRouteAssertion =
  SignedEphemeralEnvelope<ScenarioRouteAssertionPayload> & {
    scope: "a2ui-scenario-route-v1";
  };

type PositiveIntegerAtLeast2 = number; // JSON Schema: integer, 2..9007199254740991
type PositiveSafeInteger = number; // JSON Schema: integer, 1..9007199254740991
type NonNegativeSafeInteger = number; // JSON Schema: integer, 0..9007199254740991

interface ResolvedExecutionContext {
  requestId: string;
  auth: {
    authSessionId: string;
    authEpoch: number;
    clientInstanceId: string;
  };
  principal: {
    partition: TenantPartitionKey;
    userId: string;
    roles: string[];
  };
  conversation: {
    agentId: string;
    threadId: string;
    conversationScopeRef: string;
    conversationScopePayloadDigest: string;
  };
  scenarioSessionId?: string;
  registrationId: string;
  resolvedProjectIntegrationSetRef: string;
  resolvedProjectIntegrationSetPayloadDigest: string;
  resolvedComponentScenarioBindingSetRef: string;
  resolvedComponentScenarioBindingSetPayloadDigest: string;
  entrypointBindingRef: string;
  entrypointBindingPayloadDigest: string;
  hostGatewaySessionContractRef: string;
  hostGatewaySessionContractPayloadDigest: string;
  partitionControlRootBootstrapContractPayloadDigest: string;
  partitionControlRootId: string;
  partitionControlRootPayloadDigest: string;
  resolvedRelease: ResolvedScenarioRelease;
  locale: string;
  timeZone: string;
  themeProfileId: string;
  resolvedPresentationProfileRef: string;
  resolvedPresentationProfilePayloadDigest: string;
  allowedCatalogDigests: string[];
  allowedPresentations: string[];
  allowedTrustedCapabilities: string[];
  toolPolicyRef: string;
  modelExecutionPolicyRef: string;
  modelExecutionPolicyPayloadDigest: string;
}
```

解析顺序固定为：认证会话确定 Principal 与 `TenantPartitionKey` → 以 `entrypointId` 查询当前服务端 `EntrypointScenarioBinding` 并校验 Origin、状态与可选的短期 `ScenarioRouteAssertion` → 得到唯一 Registration/Agent → 部署控制面与 Bootstrap Registry 解析当前 PartitionControlRoot → 验证 Registration 的 root ID、HostGatewaySessionContract 与 Presentation Profile → 与客户端 Renderer/Catalog/Presentation 声明取交集并生成 Session Catalog Selection → 服务端选择并钉死 Release、locale、timeZone、theme、工具策略和模型出境策略。后续 Scenario、Agent、Action 和 Tool 只能使用该上下文；不得重新采信同次请求中的客户端身份、场景或入口字段。每个新 Run/COMMAND 仍动态重验当前 Root/Activation 的安全收窄状态，不能把 Session 创建时摘要当作永久授权。

`ConversationScope.payloadDigest` 是规范聊天历史、History cursor、Run lane、open Interrupt 唯一约束和通知订阅的共同前缀；默认包含 `partition + userId + agentId + threadId + registrationId`。同一 `threadId` 不能在不同 Registration 间复用；新菜单默认新建隔离 scope。若未来确需跨场景共享信息，只能通过内容寻址且由双方 Registration 明确允许的 `CrossScenarioContextProjectionPolicy` 逐消息重新授权、裁剪和投影，禁止直接共享原始历史、Resume、DataModel 或 PendingInterruptSet。

`TenantPartitionKey` 不是展示标签，而是所有持久化与唯一约束的强制前缀。Registration、ScenarioSession、Surface、Action Inbox/Result、Outbox、PendingInterruptSet、Release 引用和审计记录的 Repository API 都必须显式接收它；不得提供“只按 ID 查询”的跨租户方法。任何共享多租户数据库都必须在应用层约束外使用 RLS 或等价数据库强隔离；只有本地、物理单租户开发实例可豁免。

### 5.4 HostGatewaySessionContract

`AuthProvider` 只是宿主适配入口，不是认证协议。宿主到中央 Gateway 必须冻结以下契约：

```ts
interface BffCookieCredentialProfile {
  mode: "bff_cookie";
  gatewayTopology: "same_site_bff_proxy_only";
  cookieDomainPolicy: "host_only";
  allowedOrigins: string[];
  csrf: "origin_and_token";
  cookie: {
    secure: true;
    httpOnly: true;
    sameSite: "Strict" | "Lax";
    path: string;
  };
}

interface OidcBearerCredentialProfile {
  mode: "oidc_bearer";
  trustedIssuers: string[];
  gatewayAudience: string;
  allowedOrigins: string[];
  tokenTransport: "authorization_header";
}

type GatewayCredentialProfile =
  | BffCookieCredentialProfile
  | OidcBearerCredentialProfile;

interface HostGatewaySessionContractBase {
  contractVersion: "1";
  accessTokenMaxAgeSeconds: number;
  tenantResolution: "server_membership_only";
  streamReauth: "reconnect_with_fresh_credential";
  authRevocation: "auth_epoch";
  revocationFeedRef: string;
  revocationFeedAudience: string;
  maximumRevocationLagSeconds: number;
  membershipAuthorityRef: string;
}

type HostGatewaySessionContractPayload =
  | (HostGatewaySessionContractBase & {
      credentialProfile: BffCookieCredentialProfile;
      bffToGatewayAuth: {
        mode: "workload_identity_plus_signed_obo";
        trustedBffIssuers: [string, ...string[]];
        gatewayAudience: string;
        maximumAssertionAgeSeconds: number;
        replayStoreRef: string;
      };
    })
  | (HostGatewaySessionContractBase & {
      credentialProfile: OidcBearerCredentialProfile;
      bffToGatewayAuth?: never;
    });

type HostGatewaySessionContract =
  ContentAddressedEnvelope<HostGatewaySessionContractPayload>;

interface GatewayAuthSession {
  authSessionId: string;
  authEpoch: number;
  partition: TenantPartitionKey;
  userId: string;
  rolesVersion: string;
  membershipVersion: string;
  clientInstanceId: string;
  issuedAt: string;
  expiresAt: string;
}

interface AuthRevocationEventPayload {
  eventId: string;
  issuer: string;
  audience: string;
  subject: string;
  partition?: TenantPartitionKey;
  newAuthEpoch: number;
  membershipVersion: string;
  reason: "logout" | "disabled" | "roles_changed" | "membership_changed";
  occurredAt: string;
}

type AuthRevocationEvent =
  SignedArtifactEnvelope<AuthRevocationEventPayload> & {
    scope: "a2ui-auth-revocation-v1";
  };

interface BffGatewayDelegationAssertionPayload {
  issuer: string;
  audience: string;
  workloadIdentityId: string;
  subject: string;
  partition: TenantPartitionKey;
  authEpoch: number;
  membershipVersion: string;
  clientInstanceId: string;
  requestBinding: RequestBinding;
}

type BffGatewayDelegationAssertion =
  SignedEphemeralEnvelope<BffGatewayDelegationAssertionPayload> & {
    scope: "a2ui-bff-delegation-v1";
  };

interface SurfaceInteractionLease {
  partition: TenantPartitionKey;
  threadId: string;
  scenarioSessionId: string;
  surfaceId: string;
  leaseId: string;
  leaseEpoch: number;
  authSessionId: string;
  clientInstanceId: string;
  status: "active" | "released" | "revoked";
  expiresAt: string;
}
```

- 客户端 Project/Tenant 仍只是 hint；最终 Partition 与角色只从可信 issuer、audience 和服务端成员关系解析。
- Credential 模式的 Origin 必须来自 Registration 精确白名单，禁止 credential 与 `*`。`HostGatewaySessionContract` 必须内容寻址，由 Registration、Deployment Admission 与 ResolvedExecutionContext 携带相同 ref/digest；运行期策略只能收窄。`bff_cookie` 只允许宿主同站 BFF 代理到中央 Gateway，浏览器不得跨站直连中央 Gateway；Cookie 的 `SameSite` 必须精确冻结为 `Strict` 或 `Lax`，并使用 host-only Cookie、CSRF token 和 Origin 校验。Cookie 绝不转发到中央 Gateway：BFF 必须用可轮换短期工作负载凭证，并为每次请求签发 `BffGatewayDelegationAssertion`；Gateway 独立验证 issuer/audience/workload identity、subject、服务端 partition、auth epoch/membership version、client、完整 RequestBinding、时间窗、签名和一次性 jti/replay store。缺少 `bffToGatewayAuth` 时该模式禁用。跨站中央 Gateway 只能使用 OIDC Bearer，Bearer 只进入 Authorization Header，禁止 URL、日志和 localStorage。
- `authEpoch` 不能由浏览器声明。Gateway 通过受信 Membership Authority 查询当前 `membershipVersion`，并消费面向 Gateway audience、验证签名且单调的 `AuthRevocationEvent`；每个新 Run/Action/Resume/launch 读取当前 epoch/version，长连接在不超过 `maximumRevocationLagSeconds` 的窗口内重验。事件缺口、乱序无法补齐或 authority 不可达超过冻结宽限时 fail closed。
- 流连接过期后必须带新凭证重连，不允许只依赖旧 SSE 继续授权。登出、封禁、角色或成员关系变化的可信事件递增 `authEpoch`，关闭流并撤销 Interaction Lease、Pending Interrupt 和 launchCode；不能把 IdP logout UI 当成撤销证据。
- 同一 Surface 只有一个有效 writer lease；其他 Tab/设备只读。显式接管递增 `leaseEpoch`，Action 必须匹配当前 lease。V0 可以拒绝第二个 writer，不必提前实现草稿合并。
- 已 dispatch 的 COMMAND 不因登出而重放或删除，仍由后台完成对账；重新认证后才能查看结果或继续交互。

### 5.5 PresentationHost

```ts
interface PresentationHost {
  stage(surface: StagedSurfaceView): Promise<StagedSurfaceHandle>;
  commit(
    staged: StagedSurfaceHandle,
    expectedActive: CommittedSurfaceHandle | null
  ): CommittedSurfaceHandle;
  setInteractive(handle: CommittedSurfaceHandle, enabled: boolean): void;
  discard(staged: StagedSurfaceHandle): void;
  unmount(handle: CommittedSurfaceHandle): void;
}
```

`stage()` 只能挂载到不可见、不可交互容器；`commit()` 的 expected active 必填，首次挂载显式传 `null`，在一次 UI task 中做 stale-handle CAS、切换可见性和 ClientSurfaceStore 指针。任何 staging 失败只能 `discard()`，不能影响当前 committed handle。

首期只实现 `ChatPresentationHost`。未来扩展：

- `WorkspacePresentationHost`：桌面右侧持续工作区。
- `FullscreenPresentationHost`：移动端或复杂流程全屏。

Host 只决定位置、生命周期和是否可操作，不重新解释 A2UI 协议。

### 5.6 TrustedExecutionHost

支付、身份校验、受保护文件和其他敏感能力不属于展示位置，而是独立执行边界：

```ts
interface TrustedExecutionHost {
  supports(capabilityId: string): boolean;
  launch(envelope: TrustedComponentLaunchEnvelope): Promise<TrustedLaunchHandle>;
  close(handle: TrustedLaunchHandle): void;
}
```

`TrustedExecutionHost` 只能执行宿主预安装、服务端 Registration 允许且 Envelope 签名有效的能力；不能渲染任意 Agent A2UI、任意 URL 或远程代码。它可以在 `INLINE` 或 `FULLSCREEN` 展示容器内工作，但不因此成为新的 Presentation target。

### 5.7 首期运行环境边界

- Surface 首期只做浏览器客户端渲染，不承诺服务端渲染 A2UI 内容。
- SDK 包必须做到 server-import-safe，不在模块求值阶段直接访问 `window`、`document` 或组件库 Teleport/Portal；Next/Nuxt 等宿主通过明确的 client boundary 挂载。
- 首期认证桌面现代浏览器；移动端复杂任务统一降级为宿主传统页面，具体浏览器矩阵在 V0 冻结，Fullscreen Host 需另行授权。
- 首期不承诺 RTL；认证语言、日期/时间策略和无障碍范围在依赖矩阵中记录。

## 6. 第 2 层：AG-UI/A2UI 协议与 Surface Runtime

### 6.1 协议边界

- AG-UI 负责 Run、消息、工具、状态、Activity 和 Interrupt 等前后端事件。
- A2UI 负责 Surface、组件树、DataModel、Binding、Catalog 和 Action。
- AG-UI State 与 A2UI Surface DataModel 是两套不同状态机制，不合并为一个“共享状态”。
- Presentation Host、鉴权、幂等、业务事务和状态机均不属于 A2UI 标准。
- 默认禁止无差别回传完整 A2UI DataModel。Action 只携带场景契约允许的路径；只有字段级契约明确批准时才启用完整 DataModel 回传，服务端仍须重新授权、校验和投影。

### 6.2 依赖基线

架构目标使用 A2UI specification release 0.9.1 的语义；实际实现必须锁定并验证精确包组合，同时严格区分“规范/包发布版本”和“wire discriminator”：

- A2UI 文档当前将 v0.9.1 标为 Current Production、v1.0 标为 Candidate。
- 当前官方 v0_9 JSON Schema 的 capability 外层键，以及 client/server message 的 `version` 字段都固定为 `v0.9`；0.9.1 不是这里的 wire 值。
- Web Runtime 使用显式 `@a2ui/web_core/v0_9` 导入路径。即使某个包 API 暴露 `v0.9.1` 便利选项，严格互通 Profile 也必须生成符合官方 JSON Schema 的 `v0.9` wire。
- 当前 AG-UI A2UI middleware 的实际 wire 内容、版本字段和包版本必须通过 Fixture 验证，不能仅凭名称推断严格互通。

精确版本在 T0 冻结，不允许直接跟随 `latest` 或仓库 `main`。

### 6.3 复用与自研边界

优先复用：

- AG-UI Client 的请求、SSE 和事件累计。
- AG-UI A2UI middleware 的 Activity 约定。
- `@a2ui/web_core/v0_9` 的 MessageProcessor、Surface、DataModel 和 Binding。
- 官方 React Renderer 的稳定能力。

自研最小边界：

1. `A2UIActivityBridge / ClientActionBridge`
2. Gateway `CatalogReleaseRegistry` 与客户端 `ClientCatalogRegistry`
3. Gateway `AuthoritativeSurfaceRegistry` 与客户端 `ClientSurfaceStore`
4. `ActionRouter / ActionGateway`
5. `PresentationHostRouter / TrustedExecutionHost`
6. `RendererContractKit`

其中 Registry 是一对职责不同的实现：Gateway 保存权威登记，客户端只保存渲染投影。两者可以共享 Schema，但绝不能共享信任级别。

文本 Run 的唯一生产调用链固定为：

```text
AG-UI Endpoint
→ AgUiRuntimeBridge
→ Scenario Runtime
→ AgentRuntimePort
→ DirectProviderAdapter / MastraAdapter / DeterministicAdapter / MockAdapter
```

核心 Endpoint 不直接注册或暴露 Mastra Agent，也不允许 `@ag-ui/mastra` 的 Endpoint 旁路 `AgentRuntimePort`。Mastra Adapter 可以复用其事件映射语义，但必须转换为平台事件；Mock 与 Deterministic Adapter 必须通过同一个生产 AG-UI Endpoint 完成契约测试。

确定性 UI Action 在同一 Endpoint 的 `AgUiRuntimeBridge/ActionRouter` 中、进入 Agent 或任何“Action 转合成消息”逻辑前被截获，再进入 `ActionGateway → Scenario Runtime`。只有 Scenario 契约显式标记为 `CONVERSATIONAL` 的非业务 Action 才可能产生 Agent 输入；`COMMAND` 与任何 `TRUSTED_HOST` launch 永远不走 Agent。

### 6.4 客户端链路

```text
Chatbox
→ AG-UI Client / Event Accumulator
→ Activity Router
→ A2UIActivityBridge
→ ClientSurfaceStore + ClientCatalogRegistry
→ @a2ui/web_core/v0_9
→ React/AntD 或 Vue/Element Renderer
→ PresentationHost
```

### 6.5 权威 Registry 与客户端投影

Gateway 维护权威 `RegistrationRegistry`、`SessionRegistry`、`AuthoritativeSurfaceRegistry` 和 `CatalogReleaseRegistry`。客户端维护非权威 `ClientSurfaceStore` 与 `ClientCatalogRegistry`，只负责渲染、挂载和瞬时交互。文档后文提到“Registry”而未加 `Client` 前缀时，默认指 Gateway 权威 Registry。

鉴权、场景阶段、Action 白名单、revision、Catalog Release 和生命周期判断必须读取 Gateway 权威登记；客户端上报的 capability、surface 状态和 presentation 状态只能作为请求信息或兼容性提示，不能作为授权依据。

至少按以下身份隔离：

```text
TenantPartitionKey
+ userId
+ agentId
+ threadId
+ registrationId
+ scenarioSessionId
+ surfaceId
```

Gateway 权威记录：

```text
catalogId
activityMessageId
scenarioId
entityRef
stage
revision
surfaceEpoch
status: active | frozen | closed
allowedActions
presentationTarget
checkpointRef / checkpointPayloadDigest / canonicalSnapshotDigest
lastActivitySequence
writerLeaseId / leaseEpoch
createdAt / expiresAt
```

Chat 时间线每个阶段可以新建 Surface；旧 Surface 必须冻结或关闭，不能继续提交业务 Action。`active/frozen/closed` 是平台生命周期，不是 A2UI 标准操作；客户端显示禁用只改善体验，旧 Action 仍必须由 Gateway 拒绝。Workspace 可维护一个持续 Surface，但同一实例不能同时在 Chatbox 和 Workspace 激活。

`surfaceId` 由 Gateway 生成不可猜测的全局唯一值，并且在同一 Thread 内永久不复用。客户端按 `agentId + threadId + surfaceId` 建立渲染投影，并保存 `catalogId`、`revision`、挂载句柄和交互状态。仅靠 Registry 元数据无法恢复 UI，因此权威 Surface 必须绑定下述完整 Checkpoint。

#### 6.5.1 RunAdmission 与单一发布者

同一 Thread/ScenarioSession 可以并行读取，但不能让多个 Run 同时决定交互 UI 或编排状态。Gateway 持久化运行准入：

```ts
interface RunAdmissionBase {
  partition: TenantPartitionKey;
  registrationId: string;
  conversationScopeRef: string;
  conversationScopePayloadDigest: string;
  runLaneId: string;
  threadId: string;
  platformRunId: string;
  attemptId: string;
  requestKey: string;
  ingressDigest: string;
  status: "active" | "terminal" | "superseded";
  admittedAt: string;
  expiresAt: string;
}

type RunAdmission =
  | (RunAdmissionBase & {
      mode: "publishing";
      scenarioSessionId: string;
      expectedStateVersion: number;
      publicationEpoch: number;
      bootstrapCreatedSession: boolean;
    })
  | (RunAdmissionBase & {
      mode: "read_only";
      scenarioSessionId?: string;
      expectedStateVersion?: number;
      publicationEpoch?: never;
    });

interface RunAdmissionCreationBase {
  partition: TenantPartitionKey;
  registrationId: string;
  conversationScopeRef: string;
  conversationScopePayloadDigest: string;
  runLaneId: string;
  threadId: string;
  platformRunId: string;
  attemptId: string;
  requestKey: string;
  ingressDigest: string;
  admittedAt: string;
}

type RunAdmissionCreationPayload =
  | (RunAdmissionCreationBase & {
      mode: "publishing";
      scenarioSessionId: string;
      initialExpectedStateVersion: number;
      publicationEpoch: number;
    })
  | (RunAdmissionCreationBase & {
      mode: "read_only";
      scenarioSessionId?: string;
      initialExpectedStateVersion?: number;
      publicationEpoch?: never;
    });

type RunAdmissionCreation =
  ContentAddressedEnvelope<RunAdmissionCreationPayload>;

interface RunEventRecordBase {
  journalId: string;
  platformRunId: string;
  eventPayloadRef: string;
  eventPayloadDigest: string;
  recordedAt: string;
}

type NonTerminalRunEventType =
  | "TEXT_MESSAGE_START"
  | "TEXT_MESSAGE_CONTENT"
  | "TEXT_MESSAGE_END"
  | "TOOL_CALL_START"
  | "TOOL_CALL_ARGS"
  | "TOOL_CALL_END"
  | "TOOL_CALL_RESULT"
  | "STATE_SNAPSHOT"
  | "MESSAGES_SNAPSHOT"
  | "ACTIVITY_SNAPSHOT"
  | "ACTIVITY_DELTA"
  | "CUSTOM_NON_TERMINAL";

type RunEventRecordPayload =
  | (RunEventRecordBase & {
      eventClass: "start";
      sequence: 0;
      eventType: "RUN_STARTED";
      predecessorRecordRef?: never;
      predecessorRecordPayloadDigest?: never;
    })
  | (RunEventRecordBase & {
      eventClass: "non_terminal";
      sequence: PositiveSafeInteger;
      eventType: NonTerminalRunEventType;
      predecessorRecordRef: string;
      predecessorRecordPayloadDigest: string;
    })
  | (RunEventRecordBase & {
      eventClass: "terminal";
      sequence: PositiveSafeInteger;
      eventType: "RUN_FINISHED" | "RUN_ERROR";
      predecessorRecordRef: string;
      predecessorRecordPayloadDigest: string;
    });

type RunEventRecord = ContentAddressedEnvelope<RunEventRecordPayload>;

type RunEventJournalHeadPayload =
  | {
      journalId: string;
      platformRunId: string;
      status: "open";
      headSequence: NonNegativeSafeInteger;
      headRecordRef: string;
      headRecordPayloadDigest: string;
      terminalEventType?: never;
      terminalEventPayloadDigest?: never;
      sealedAt?: never;
    }
  | {
      journalId: string;
      platformRunId: string;
      status: "sealed";
      headSequence: NonNegativeSafeInteger;
      headRecordRef: string;
      headRecordPayloadDigest: string;
      terminalEventType: "RUN_FINISHED" | "RUN_ERROR";
      terminalEventPayloadDigest: string;
      sealedAt: string;
    };

type RunEventJournalHead =
  ContentAddressedEnvelope<RunEventJournalHeadPayload>;

interface SurfacePublicationFence {
  partition: TenantPartitionKey;
  registrationId: string;
  conversationScopePayloadDigest: string;
  runLaneId: string;
  publicationEpoch: number;
  platformRunId: string;
  attemptId: string;
  scenarioSessionId: string;
  expectedStateVersion: number;
}

interface ProjectionReadyOutboxBase {
  projectionReadyId: string;
  partition: TenantPartitionKey;
  registrationId: string;
  conversationScopePayloadDigest: string;
  threadId: string;
  scenarioSessionId: string;
  sourceStateVersion: number;
  sourceBusinessResultDigest: string;
  projectionSourceRef: string;
  projectionSourceDigest: string;
  outboxCursor: string;
}

type ProjectionReadyOutbox =
  | (ProjectionReadyOutboxBase & {
      status: "ready";
      claimedBySyncRequestKey?: never;
      claimLeaseId?: never;
      claimEpoch?: never;
      claimExpiresAt?: never;
      surfacePublicationId?: never;
      checkpointPayloadDigest?: never;
      supersededReason?: never;
    })
  | (ProjectionReadyOutboxBase & {
      status: "claimed";
      claimedBySyncRequestKey: string;
      claimLeaseId: string;
      claimEpoch: number;
      claimExpiresAt: string;
      surfacePublicationId?: never;
      checkpointPayloadDigest?: never;
      supersededReason?: never;
    })
  | (ProjectionReadyOutboxBase & {
      status: "projected";
      claimedBySyncRequestKey: string;
      claimLeaseId: string;
      claimEpoch: number;
      claimExpiresAt: string;
      surfacePublicationId: string;
      checkpointPayloadDigest: string;
      projectedAt: string;
      supersededReason?: never;
    })
  | (ProjectionReadyOutboxBase & {
      status: "superseded";
      supersededReason:
        | "state_version_changed"
        | "business_result_changed"
        | "release_or_catalog_changed";
      supersededAt: string;
      replacementProjectionReadyId?: string;
      surfacePublicationId?: never;
      checkpointPayloadDigest?: never;
    });

interface SurfacePublicationSource {
  sourceKind: "projection_ready_sync";
  surfacePublicationId: string;
  sourceProjectionReadyId: string;
  sourceProjectionClaimEpoch: number;
  fence: SurfacePublicationFence;
}

interface SurfacePublicationOutboxBase extends SurfacePublicationSource {
  checkpointRef: string;
  checkpointPayloadDigest: string;
  canonicalSnapshotDigest: string;
}

type SurfacePublicationOutbox =
  | (SurfacePublicationOutboxBase & {
      status: "ready";
      eventLogRef?: never;
      eventLogPayloadDigest?: never;
      terminalPlatformRunId?: never;
      terminalEventType?: never;
      terminalEventPayloadDigest?: never;
      publishedAt?: never;
      supersededAt?: never;
      supersededReason?: never;
      replacementSurfacePublicationId?: never;
    })
  | (SurfacePublicationOutboxBase & {
      status: "published";
      eventLogRef: string;
      eventLogPayloadDigest: string;
      terminalPlatformRunId: string;
      terminalEventType: "RUN_FINISHED" | "RUN_ERROR";
      terminalEventPayloadDigest: string;
      publishedAt: string;
      supersededAt?: never;
      supersededReason?: never;
      replacementSurfacePublicationId?: never;
    })
  | (SurfacePublicationOutboxBase & {
      status: "superseded";
      eventLogRef?: never;
      eventLogPayloadDigest?: never;
      terminalPlatformRunId?: never;
      terminalEventType?: never;
      terminalEventPayloadDigest?: never;
      publishedAt?: never;
      supersededAt: string;
      supersededReason:
        | "claim_taken_over"
        | "source_invalidated"
        | "run_unrecoverable"
        | "server_reproduced_protocol_invalid";
      replacementSurfacePublicationId?: string;
    });
```

`SurfacePublicationOutbox` 专指 `projection_ready_sync` 的二级 Outbox；普通 TEXT/ACTION/RESUME 当前 Run 的同步 Activity 只进入自身 RunEventJournal/Checkpoint，不构造或伪造 `sourceProjectionReadyId`。`SurfacePublicationOutbox.published` 表示该 sync 标准 Run 的完整事件日志已持久化并封口，不表示某个网络连接已经收到。其 `eventLogRef/eventLogPayloadDigest` **必须精确引用该 Run 的 `RunEventJournalHead(status=sealed)`**，不能引用事件数组、某个 Record 或未定义聚合摘要。sealed Head 的 `journalId/platformRunId/headRecordRef+digest/terminalEventType/terminalEventPayloadDigest` 必须与 Outbox fence、`terminalPlatformRunId`、Outbox 终态字段和最后一个 terminal Record 全部一致；该 Head 递归覆盖 `RUN_STARTED`、累计 Activity 与唯一终态。`terminalEventType + terminalEventPayloadDigest` 允许恢复方不加载整份日志即可验证终态。网络发送采用该日志的可重放 at-least-once 投影，客户端按 event/sequence/digest 幂等。`superseded` 必须记录稳定原因和时间，存在替代 publication 时双向引用受唯一约束；因此进程崩溃不能把 ready 记录直接猜成已发布。客户端 A2UI_ERROR 不改写已发布记录；其处理结果使用独立 append-only `ClientA2uiErrorDisposition`。只有未发布或未封口的 ready publication 才允许按此联合转 superseded，并遵循分支字段约束。

Run 事件采用稳定 `journalId` 下的不可变 hash chain：每个 Record 同时保存可恢复的 `eventPayloadRef + eventPayloadDigest`，后继链接的是前一个 **RunEventRecord ref/payloadDigest**，Head 同样链接当前 Record ref/payloadDigest，而不是只链事件内容摘要。每次 append 的单一 CAS 必须同时验证 `new.journalId = oldHead.journalId`、`new.platformRunId = oldHead.platformRunId`、`new.sequence = oldHead.headSequence + 1`、`new.predecessorRecordRef/digest = oldHead.headRecordRef/digest`，且新 Head 的 `headSequence/headRecordRef/headRecordPayloadDigest` 与新 Record 精确相等。每个 Event 先持久化 Record 并以 current-head predecessor CAS 前进，再向网络投影；`(journalId, sequence)` 唯一，只允许 sequence=0 的单一 `RUN_STARTED`。终态 Record 的追加与 Head `open → sealed` 在同一 CAS 事务完成，并对 `(journalId, eventClass=terminal)` 建唯一约束；sealed 后任何追加、第二个 START 或第二个终态都拒绝。恢复时从 sealed Head 递归验证 Record chain，再按 event payload ref/digest 重建完整 Activity/错误内容；Head 的 terminal event digest 必须与最后一个 Record 一致。`RunAdmissionCreation` 只记录准入时事实，与之后可变的 admission status 分开；任何事务只能引用当时已存在的 creation/initial-head digest，不得预填未来的 sealed digest。

规范聊天历史另使用内容寻址的单向链，不能把 Activity 投影或客户端消息数组当作历史权威：

```ts
interface CanonicalMessageRecordBase {
  recordVersion: "1";
  historyId: string;
  conversationScopeRef: string;
  conversationScopePayloadDigest: string;
  messageId: string;
  role: "user" | "assistant" | "tool";
  contentRef: string;
  contentPayloadDigest: string;
  committedAt: string;
}

type CanonicalMessageSource =
  | (CanonicalMessageRecordBase & {
      source: "user_ingress";
      role: "user";
      ingressDigest: string;
      outputPolicyDecisionRef?: never;
      outputPolicyDecisionPayloadDigest?: never;
      modelResponseReceiptRef?: never;
      modelResponseReceiptPayloadDigest?: never;
      sealedRunEventJournalHeadRef?: never;
      sealedRunEventJournalHeadPayloadDigest?: never;
      toolResultRef?: never;
      toolResultPayloadDigest?: never;
    })
  | (CanonicalMessageRecordBase & {
      source: "approved_model_output";
      role: "assistant";
      outputPolicyDecisionRef: string;
      outputPolicyDecisionPayloadDigest: string;
      modelResponseReceiptRef: string;
      modelResponseReceiptPayloadDigest: string;
      sealedRunEventJournalHeadRef: string;
      sealedRunEventJournalHeadPayloadDigest: string;
      ingressDigest?: never;
      toolResultRef?: never;
      toolResultPayloadDigest?: never;
    })
  | (CanonicalMessageRecordBase & {
      source: "validated_tool_result";
      role: "tool";
      toolResultRef: string;
      toolResultPayloadDigest: string;
      sealedRunEventJournalHeadRef: string;
      sealedRunEventJournalHeadPayloadDigest: string;
      ingressDigest?: never;
      outputPolicyDecisionRef?: never;
      outputPolicyDecisionPayloadDigest?: never;
      modelResponseReceiptRef?: never;
      modelResponseReceiptPayloadDigest?: never;
    });

type CanonicalMessagePosition =
  | {
      position: "first";
      sequence: 1;
      predecessorRecordRef?: never;
      predecessorRecordPayloadDigest?: never;
    }
  | {
      position: "subsequent";
      sequence: PositiveIntegerAtLeast2;
      predecessorRecordRef: string;
      predecessorRecordPayloadDigest: string;
    };

type CanonicalMessageRecordPayload =
  CanonicalMessageSource & CanonicalMessagePosition;

type CanonicalMessageRecord =
  ContentAddressedEnvelope<CanonicalMessageRecordPayload>;

type CanonicalHistoryHeadPayload =
  | {
      headVersion: "1";
      status: "empty";
      historyId: string;
      conversationScopeRef: string;
      conversationScopePayloadDigest: string;
      headSequence: 0;
      headRecordRef?: never;
      headRecordPayloadDigest?: never;
      createdAt: string;
      updatedAt: string;
    }
  | {
      headVersion: "1";
      status: "non_empty";
      historyId: string;
      conversationScopeRef: string;
      conversationScopePayloadDigest: string;
      headSequence: PositiveSafeInteger;
      headRecordRef: string;
      headRecordPayloadDigest: string;
      createdAt: string;
      updatedAt: string;
    };

type CanonicalHistoryHead =
  ContentAddressedEnvelope<CanonicalHistoryHeadPayload>;

interface HistoryCursor {
  historyHeadRef: string;
  historyHeadPayloadDigest: string;
}

interface OpenConversationResult {
  conversationScopeRef: string;
  conversationScopePayloadDigest: string;
  historyCursor: HistoryCursor;
}
```

创建新的 `ConversationScope` 时，Gateway 必须在同一事务 create-if-absent 唯一 `(ConversationScope.payloadDigest, historyId)` 的 `CanonicalHistoryHead(status=empty, headSequence=0)`，并在 `OpenConversationResult` 返回其 ref/digest；恢复既有 Scope 返回当前 Head，不能另建 genesis。首条用户消息只允许通过一次 `empty → non_empty` CAS：创建 `position=first, sequence=1` 且无 predecessor 的 Record；后续 Record 必须 `position=subsequent, sequence=oldHead+1`，predecessor 精确等于旧 Head。Head CAS 同时验证 historyId、ConversationScope、createdAt 不变并精确指向新 Record；两个首条并发只允许一个成功。对 TEXT，open Interrupt Gate、current HistoryHead/HistoryCursor 校验、Message Record+Head CAS、RunAdmissionCreation、RunEventJournal initial Head 与 `RUN_STARTED` Record 必须在同一 `ConversationScope` 锁域事务提交；准入冲突、open Set、历史冲突或崩溃不得留下“已进 History 但没有对应 Run”的用户消息。相同 requestKey/ingress/message digest 重试返回同一 Message+Run，任一摘要不同拒绝。批准的 assistant/tool 内容只允许在其完整 RunEventJournal 已持久化并封口后追加：Gateway 在一个本地事务中验证 sealed Head、OutputPolicyDecision/ModelResponseReceipt 或 Tool Result，创建 Message Record并推进 HistoryHead，提交后才向网络重放对应 Run。若存储实现不能提供这组原子事务，必须使用显式 `history_reconcile_pending` 状态且在修复前不得公开事件或进入下一次模型输入；Pilot 默认不采用该弱分支。`ModelInputEnvelope` 只能在本次用户消息成功提交后的 `non_empty` Head 上构造并携带其 ref/digest；空 Head、被拒绝/未准入消息、未封口 Run 和客户端可见但未提交的临时 UI 永不进入模型历史。

- `runLaneId` 由服务端直接使用/派生自 `ConversationScope.payloadDigest`，其规范输入是 `partition + userId + agentId + threadId + registrationId`。首次文本 publishing 请求先通过 Entrypoint Binding，再可在同一准入事务中创建 ScenarioSession并写入其 ID/stateVersion；失败不得留下孤立 Session。每条 lane 的 `publicationEpoch` 只属于唯一 publishing lease，只有新的 publishing Run/取消/接管才递增；`read_only` admission 不需要 Session 或 Surface lease，也不分配、读取或改变该 epoch。每条 lane 默认只有一个 `publishing` Run；相同 `requestKey + ingressDigest` 重试幂等返回原 Run，相同 key 不同 digest 拒绝，不同请求在已有 publishing Run 时返回 `RUN_IN_PROGRESS`，除非显式取消并完成状态交接。
- `read_only` Run 可并行执行，但只能产生非交互、不可提交的内部缓存候选，不能追加 Canonical History、发布 Surface/Interrupt 或修改 ScenarioSession。
- 所有 State、Message、Activity、Interrupt 和 `SurfacePublicationOutbox` 在发布前使用当前 publishing `SurfacePublicationFence + expectedStateVersion` CAS；只有 publishing Takeover、取消或新 publishing admission 会递增 publication epoch，迟到结果不得覆盖新状态。已准入 COMMAND 的异步业务完成时只能随业务结果事务写尚未绑定发布权的 `ProjectionReadyOutbox`，它不是 Surface、Activity 或可发布 UI。`read_only` Run 只能写可丢弃的内部候选；若后来需要交互输出，必须由新的 publishing Run 重新验证/领取该候选并在自己的事务内产生可发布状态，read-only 身份本身不能创建 ProjectionReady 或复用为发布权。
- publishing Run 内每次 ScenarioSession CAS 成功时，必须在同一事务把 admission/fence 的 `expectedStateVersion` 从旧值推进到新值并写入对应 Outbox；CAS 或 admission 推进任一失败则整批不发布。不能只更新内存 fence，也不能让一个 Run 用旧 stateVersion 发布后续 Surface。`read_only` 不得追加 Gateway 规范聊天历史、推进 cursor 或写任何用户可见事件；它只能生成可丢弃的内部读取/缓存候选。
- `SurfacePublicationFence` 是纯服务端发布权，不包含客户端 Interaction Lease。只有 Action/Resume 对已有 Surface 的客户端操作另行校验第 5.4 节完整 lease tuple；首次文本/服务端 sync 不需要不存在的 Surface lease。RunAdmission 决定服务端谁能发布，Interaction Lease 决定哪个客户端能操作，二者不能相互代替。

### 6.6 SurfaceCheckpoint 与恢复

```ts
interface SurfaceCheckpointPayload {
  partition: TenantPartitionKey;
  agentId: string;
  threadId: string;
  registrationId: string;
  conversationScopeRef: string;
  conversationScopePayloadDigest: string;
  scenarioSessionId: string;
  orchestrationState: string;
  stateVersion: number;
  surfaceId: string;
  surfaceEpoch: string;
  surfaceRevision: number;
  activityMessageId: string;
  activitySequence: number;
  specificationRelease: "0.9.1";
  wireVersion: "v0.9";
  catalogId: string;
  catalogDigest: string;
  rendererProfileDigest: string;
  runtimePluginDigest: string;
  catalogRuntimeIdentityRef: string;
  catalogRuntimeIdentityPayloadDigest: string;
  sessionCatalogSelectionRef: string;
  sessionCatalogSelectionPayloadDigest: string;
  runtimePairSelectionRef: string;
  runtimePairSelectionPayloadDigest: string;
  normalizedClientCapabilityDeclarationRef: string;
  normalizedClientCapabilityDeclarationDigest: string;
  resolvedPairRef: string;
  resolvedPairPayloadDigest: string;
  pairSetPayloadDigest: string;
  releaseResolverInputDigest: string;
  releaseManifestPayloadDigest: string;
  certifiedRuntimeProfilePayloadDigest: string;
  resolvedPresentationProfileRef: string;
  resolvedPresentationProfilePayloadDigest: string;
  resolvedProjectIntegrationSetRef: string;
  resolvedProjectIntegrationSetPayloadDigest: string;
  resolvedComponentScenarioBindingSetRef: string;
  resolvedComponentScenarioBindingSetPayloadDigest: string;
  canonicalMessages: A2uiServerMessageRelease091[]; // 每条 wire version 固定为 v0.9
  canonicalSnapshotDigest: string;
  sourceRefs: {
    stateRenderManifestRef: string;
    stateRenderManifestPayloadDigest: string;
    stateRenderEntryRef: string;
    stateRenderEntryPayloadDigest: string;
    compositionPolicyRef: string;
    compositionPolicyPayloadDigest: string;
    validatedCompileInputRef: string;
    validatedCompileInputPayloadDigest: string;
    validatedUiPlanRef: string;
    validatedUiPlanPayloadDigest: string;
    viewDataRef: string;
    viewDataPayloadDigest: string;
    assemblyEvidenceRef: string;
    assemblyEvidencePayloadDigest: string;
    sourceRevisionSetRef: string;
    sourceRevisionSetPayloadDigest: string;
  };
  createdAt: string;
  expiresAt: string;
}

type SurfaceCheckpoint =
  ContentAddressedEnvelope<SurfaceCheckpointPayload>;
```

Checkpoint 是经过数据投影的完整、自包含 A2UI 状态，至少覆盖 `createSurface`、root-reachable Components 和服务端已提交的 canonical DataModel；它不包含未提交的客户端双向绑定值、焦点、selection、IME composition、scroll 或组件内部状态。它不是业务真相，但足以在重新鉴权后重建相同的服务端 Surface 投影。Checkpoint 与源引用按项目数据策略加密和留存，过期后只能重新读取业务对象并重新编译，不能恢复旧客户端 DataModel。

`canonicalSnapshotDigest` 必须对规范化的 `wireVersion + ConversationScope/registration/scenarioSessionId/orchestrationState/stateVersion + surface identity/epoch/revision + catalogId/digest + rendererProfileDigest + runtimePluginDigest + catalogRuntimeIdentityPayloadDigest + sessionCatalogSelectionPayloadDigest + runtimePairSelectionPayloadDigest + normalizedClientCapabilityDeclarationDigest + resolvedPairPayloadDigest + pairSetPayloadDigest + releaseResolverInputDigest + release/runtime/presentation profile digest + ResolvedProjectIntegrationSet/ResolvedComponentScenarioBindingSet digest + ViewData/AssemblyEvidence/sourceRevisionSet digest + canonicalMessages + sourceRefs各payloadDigest` 一次性计算；时间戳、传输 envelope 和本地 UI 状态不参与。`SurfaceCheckpoint.payloadDigest` 另对完整 Checkpoint Payload 做统一内容寻址，Activity sidecar 和权威 Registry 同时保存 `checkpointRef + checkpointPayloadDigest + canonicalSnapshotDigest`，三者任一不匹配都拒绝。客户端在 staging 前重算并同时核对 ConversationScope、StateRender Manifest/Entry、CompositionPolicy、Session Catalog/Pair Selection/Pair、Catalog Runtime Identity、ValidatedCompileInput/ValidatedUiPlan/ViewData、Project Integration/Component Binding Set 与 Presentation Profile 引用，避免合法 A2UI 消息被跨用户、跨场景、跨状态、跨模式、跨 Catalog、换 Plugin、换主题资源或换入另一份数据后解释。

恢复顺序固定为：认证并解析当前 Session → 重新确认业务引用与 Release 可用性 → 读取并验证 Checkpoint digest → 验证 Protocol/Catalog/Graph/资源限制 → 构建未挂载 staging Processor/Renderer → 通过 PresentationHost commit 为 active handle → 只发布完整 Committed Surface。缺失、越租户、摘要不符或业务版本冲突均 fail closed。

### 6.7 Activity Replacement 与双缓冲 Commit Gate

同一个 `activityMessageId + surfaceEpoch` 的 `ACTIVITY_SNAPSHOT replace=true` 是最新投影，不是追加日志。Gateway 每次 replacement 必须发送累计、自足的完整 Surface Snapshot；只包含最后一段 delta 的 replacement 禁止发布。服务端事件日志可逐帧保存，但客户端 Activity 投影只代表最新完整状态。

锁定版本的 `web_core.MessageProcessor` 会逐条修改可观察对象，并不提供跨多条消息的事务 API。因此 V0 不允许把完整 Checkpoint 直接应用到已挂载的 Processor 后再声称“原子提交”。客户端使用 active/staging 双缓冲：

```text
AG-UI Activity Snapshot
→ 校验 activityMessageId / sequence / digest
→ 解析完整 SurfaceCheckpoint Candidate
→ A2UI Schema + Effective Catalog + Graph + Resource 预验证
→ 创建未挂载、不可交互的 staging web_core MessageProcessor
→ 将完整 canonicalMessages 应用到 staging Processor
→ 验证 staging root / DataModel / Action Manifest / resource budget
→ 在不可见容器完成 Renderer mount
→ 验证 StagingSafeComponent / Overlay / a11y 副作用
→ PresentationHost 单次切换 active CommittedSurfaceHandle
→ 下一帧释放旧 Processor / Renderer
```

约束如下：

- 同 digest 重复投递是 no-op；sequence 回退或相同 sequence 不同 digest 直接拒绝。
- Staging Processor 从未绑定 PresentationHost，逐条 apply 的任何中间状态都不可见；其中对象也不得提前写入 active `ClientSurfaceStore`。
- 只有完整 apply、结构复验和不可见 mount 都成功后，ClientSurfaceStore 才原子替换 active handle。失败时丢弃 staging，旧 Last-known-good handle 保持可见；不得让 Committed Store 引用 staging 的半完成可变对象。
- 切换时先将旧 handle 标记为不可交互，再在同一 UI task 内交换容器可见性与 active handle；旧 Action 即使发生竞态仍会因 epoch/revision/digest 不匹配被 Gateway 拒绝。
- V0 只在阶段提交、显式刷新或服务端失效时发布 replacement，不在用户输入、焦点或 IME composition 期间做后台 Surface patch。未提交草稿不会被 Checkpoint 自动恢复；场景必须在替换前提交、确认丢弃或保持旧 Surface。
- Catalog 变化、显式 reset/resync 使用新 `surfaceEpoch`；普通 replacement 保持 epoch、递增 revision。无论哪种情况都走完整 staging Checkpoint，不对已挂载 Processor 做增量更新。
- Processor/Renderer 从不跨 Tenant、Thread 或同时活动的 Committed handle 共享。迟到事件必须同时匹配 Thread、Session、Surface epoch、revision 和 Release。

隐藏并不等于无副作用。所有可进入双缓冲的组件必须满足 `StagingSafeComponent` 契约：staging 根使用 `inert + aria-hidden` 并从 tab order 排除；Portal/Overlay 只能进入该 staging 专属 root；禁止 autoFocus、aria-live 提前播报、body/html 修改、全局监听、业务网络与不可逆副作用。需要尺寸测量的组件使用可测量的离屏容器，不能依赖 `display:none` 得到零尺寸。Commit 负责一次性焦点交接和 live-region 公告；有未提交草稿、selection 或 IME 时必须先完成 dirty barrier。staging Action handler 始终拒绝。

该要求必须成为 Catalog Runtime 的机器可校验描述，而不只是组件作者约定：

```ts
interface StagingSafeComponentContract {
  stagingMount: "supported";
  layoutMeasurement: "none" | "host_sized_container";
  overlay: "none" | "scoped_presentation_root";
  focus: "defer_until_commit";
  liveRegion: "defer_until_commit";
  networkAccess: "forbidden";
  storageAccess: "forbidden";
  globalEffects: "forbidden";
  cleanup: "idempotent";
}
```

Runtime Plugin 必须为每个可渲染组件提供该描述；组件实现、描述与 Conformance Fixture 任一不一致都拒绝认证。首期不接受泛化的 `host_tracked_and_disposable` 声明，因为它无法仅靠枚举值证明 effect scope；若未来确需全局副作用，必须为具体 effect 定义 Host capability、资源句柄、dispose/泄漏证明与独立 Gate。

客户端 commit 后通过应用层 sidecar 幂等确认，不把 ACK 塞入标准 A2UI 消息：

```ts
interface ClientSurfaceCommitAck {
  authSessionId: string;
  clientInstanceId: string;
  interactionLeaseId: string;
  interactionLeaseEpoch: number;
  surfaceId: string;
  surfaceEpoch: string;
  surfaceRevision: number;
  canonicalSnapshotDigest: string;
  committedAt: string;
}

type ClientSurfaceCommitAckResult =
  | { status: "accepted"; authoritativeRevision: number }
  | { status: "duplicate"; authoritativeRevision: number }
  | { status: "stale" | "revoked" | "digest_mismatch"; resyncRequired: true };
```

服务端业务/Session 真相不等待浏览器 ACK 才提交，但该客户端只有收到 `accepted/duplicate` 且 revision/digest 匹配后，才可用新 Surface 提交 Action；其他结果必须 resync。若 staging/apply/mount/commit 失败，旧 LKG 可以继续展示但必须转只读，客户端发起 resync 或 fallback；若 ACK 丢失则相同 digest 重发，无权用旧 Surface 继续操作。

该基线以 O(完整 Snapshot) 换取可证明的原子可见性，适合首期小型 Chatbox Surface。T0/V0 必须冻结节点/字节上限并测量 staging build、mount 与 swap；若性能不达标，只能在上游提供并验证完整 batch/transaction API，或另立“Renderer 只订阅不可变 Committed View”的设计 Gate 后优化，不能退回修改已挂载 Processor。实际锁定版本的 AG-UI middleware 与 `@a2ui/web_core/v0_9` 必须通过中间通知、Apply 故障、mount 故障和旧 handle 竞态 Fixtures。

## 7. 第 3 层：Portable Core、Catalog Family 与双 Renderer

### 7.1 语义能力原则

Prompt 只看到 Recipe、slot、variant、Binding 和 Action，不直接看到 Ant Design、Element Plus 或完整组件库存。Scenario Pack 使用框架无关的能力名。以下只是候选库存，不是首期承诺：

```text
Stack / Grid / Text / Image / Money / Badge
SearchForm / DataTable / EntityCard / EntityList / DetailView
ChoiceGroup / QuantityInput / StepForm / Summary / StatusResult
PrimaryAction / SecondaryAction / LoadingState / ErrorState
```

每个 Gate 只实现真实场景需要的最小 6–8 个组件和 2–3 个 Recipe。第二场景通过后，重复使用且双端达标的能力才晋升为 Portable Core。

任何 Catalog 均禁止：

- 模型可控制的 `className`、任意 CSS、原始 HTML 或脚本。
- 框架专属 render function、可执行 slot 或远程模块 URL。
- 未经 Schema 限定的任意 URL、任意属性和任意客户端函数。
- 能访问网络、存储、业务状态或产生副作用的 UI 组件能力。

### 7.2 两级 Catalog 策略

```text
共享 Recipe / UiPlan Authoring Contract
├── Portable Core Catalog
│   ├── React + Ant Design Runtime
│   └── Vue 3 + Element Plus Runtime
└── Renderer Catalog Family
    ├── AntD Effective Catalog
    └── Element Effective Catalog
```

- **Portable Core**：Schema、Catalog ID 和 A2UI 语义保持一致，两端只替换组件实现。用于基础布局、文本、选择、数量、摘要、状态和 Action。
- **Renderer Catalog Family**：用于表格、复杂表单、分页、树、上传等设计系统差异明显的能力。React/AntD 与 Vue/Element 使用不同 `catalogId` 和针对性 Schema，但从同一 Recipe/UiPlan 编译。

因此，本项目承诺“同一业务 Authoring Contract 适配两端”，不强迫所有复杂界面的最终 A2UI JSON 字节相同。这个取舍避免 Portable Core 永久退化为两套组件库的最低交集，也符合 A2UI 生产 Catalog 应贴近客户端设计系统的建议。

示例映射仅作方向说明：

| 语义能力 | React + Ant Design | Vue 3 + Element Plus | 默认策略 |
|---|---|---|---|
| `ChoiceGroup` | `Radio.Group` / `Checkbox.Group` | `ElRadioGroup` / `ElCheckboxGroup` | Portable Core 候选 |
| `QuantityInput` | `InputNumber` | `ElInputNumber` | Portable Core 候选 |
| `StatusResult` | `Result` | `ElResult` | Portable Core 候选 |
| `DataTable` | `Table` | `ElTable` | Catalog Family，待 Conformance 后决定 |
| `StepForm` | `Form/Steps` | `ElForm/ElSteps` | Catalog Family |

Portable 只承诺 Schema、Binding、Action、加载/禁用/错误状态、键盘行为和可访问性语义一致，不承诺像素完全一致。

### 7.3 Effective Catalog 与 Runtime 产物

每个 Surface 只能绑定一个完整、自包含的 Effective Catalog。URI 形式的 `catalogId` 是稳定标识，不表示运行时下载：

```text
A2UI specification release 0.9.1 Base Types（wire v0.9）
+ Semantic Source / Target Catalog Source
+ Scenario Required Capabilities
→ Build-time Linker
→ Standalone Effective Catalog Schema
→ Server Compiler Target
→ Client Catalog Runtime Plugin
→ Conformance Fixtures
```

发布产物至少包含：

```text
catalog.manifest.json
catalog.schema.json                  # 独立、完整、包含官方结构类型引用
catalog.types.d.ts
catalog.fixtures.json
compiler-target.json                 # Recipe/CompositionPolicy/UiPlan → Catalog 字段映射
staging-safety.json                  # 每个组件的 StagingSafeComponentContract
react-antd-runtime.mjs 或 vue-element-runtime.mjs
  ├── web_core Catalog<T> 实例
  ├── Component Registry
  ├── Pure Function Registry
  ├── Theme Schema / Token Adapter
  └── CSS / assets / peer dependency manifest
```

`catalog.manifest.json` 不是自由格式描述，至少具有以下可计算索引；Resolver 只能读取已经通过 Runtime Profile 认证的 Manifest：

```ts
type CatalogCapabilityOrigin =
  | { kind: "platform_core" }
  | {
      kind: "host_component_v1";
      extensionContractRef: string;
      extensionContractPayloadDigest: string;
      rendererAdapterArtifactRef: string;
      rendererAdapterArtifactPayloadDigest: string;
      runtimePluginManifestRef: string;
      runtimePluginManifestPayloadDigest: string;
      conformanceEvidenceRef: string;
      conformanceEvidencePayloadDigest: string;
    };

interface CatalogCapabilityManifest {
  catalogId: string;
  catalogDigest: string;
  runtimePluginDigest: string;
  rendererProfileDigest: string;
  protocolWireVersion: "v0.9";
  capabilities: Array<{
    capabilityId: string;
    capabilityVersion: string;
    schemaPayloadDigest: string;
    bindingModes: Array<"read" | "two_way">;
    actionProfiles: ActionProfile[];
    presentations: Array<"inline" | "workspace" | "fullscreen">;
    localizationProfilePayloadDigests: string[];
    themeProfileContractPayloadDigests: string[];
    stagingSafetyDigest: string;
    resourceClass: string;
    origin: CatalogCapabilityOrigin;
  }>;
}

interface ResolvedCatalogRuntimeIdentityPayload {
  identityVersion: "1";
  catalogId: string;
  catalogDigest: string;
  rendererProfileDigest: string;
  runtimePluginDigest: string;
}

type ResolvedCatalogRuntimeIdentity =
  ContentAddressedEnvelope<ResolvedCatalogRuntimeIdentityPayload>;

interface RecipeCapabilityRequirement {
  recipeId: string;
  recipeVersion: string;
  recipePayloadDigest: string;
  requiredCapabilities: Array<{
    capabilityId: string;
    versionRange: string;
    bindingMode?: "read" | "two_way";
    actionProfiles?: ActionProfile[];
  }>;
  presentation: "inline" | "workspace" | "fullscreen";
}

interface ResolvedRecipeCatalogPairPayload {
  recipeId: string;
  recipeVersion: string;
  recipeRequirementDigest: string;
  catalogId: string;
  catalogDigest: string;
  runtimePluginDigest: string;
  rendererProfileDigest: string;
  catalogRuntimeIdentityRef: string;
  catalogRuntimeIdentityPayloadDigest: string;
  compilerTargetSetRef: string;
  compilerTargetSetPayloadDigest: string;
  selectedCompilerTargetRef: string;
  selectedCompilerTargetPayloadDigest: string;
  expansionTemplateSetRef: string;
  expansionTemplateSetPayloadDigest: string;
  compilerArtifactDigest: string;
  compilerVersion: string;
  resolverVersion: string;
  releaseResolverInputDigest: string;
}

type ResolvedRecipeCatalogPair =
  ContentAddressedEnvelope<ResolvedRecipeCatalogPairPayload>;

interface RecipeCatalogPairSetPayload {
  resolverVersion: string;
  resolverInputPolicyPayloadDigest: string;
  recipeRequirementSetDigest: string;
  catalogManifestSetDigest: string;
  pairs: Array<{
    pairRef: string;
    pairPayloadDigest: string;
  }>;
}

type RecipeCatalogPairSet =
  ContentAddressedEnvelope<RecipeCatalogPairSetPayload>;

interface SessionCatalogSelectionPayload {
  pairSetPayloadDigest: string;
  selectedCatalogId: string;
  selectedCatalogDigest: string;
  catalogRuntimeIdentityRef: string;
  catalogRuntimeIdentityPayloadDigest: string;
  compilerTargetSetRef: string;
  compilerTargetSetPayloadDigest: string;
  selectedCompilerTargetRef: string;
  selectedCompilerTargetPayloadDigest: string;
  normalizedClientCapabilityDeclarationRef: string;
  normalizedClientCapabilityDeclarationDigest: string;
  certifiedRuntimeProfilePayloadDigest: string;
  resolvedExecutionCapabilityDigest: string;
  selectionAlgorithmVersion: string;
}

type SessionCatalogSelection =
  ContentAddressedEnvelope<SessionCatalogSelectionPayload>;

interface RuntimeCatalogPairSelectionPayload {
  pairSetPayloadDigest: string;
  sessionCatalogSelectionPayloadDigest: string;
  selectedPairRef: string;
  selectedPairPayloadDigest: string;
  selectedCatalogId: string;
  selectedCatalogDigest: string;
  catalogRuntimeIdentityRef: string;
  catalogRuntimeIdentityPayloadDigest: string;
  compilerTargetSetRef: string;
  compilerTargetSetPayloadDigest: string;
  selectedCompilerTargetRef: string;
  selectedCompilerTargetPayloadDigest: string;
  normalizedClientCapabilityDeclarationRef: string;
  normalizedClientCapabilityDeclarationDigest: string;
  certifiedRuntimeProfilePayloadDigest: string;
  resolvedExecutionCapabilityDigest: string;
  selectionAlgorithmVersion: string;
}

type RuntimeCatalogPairSelection =
  ContentAddressedEnvelope<RuntimeCatalogPairSelectionPayload>;

interface CompilerTargetPayload {
  compilerTargetVersion: "1";
  compilerTargetId: string;
  catalogId: string;
  catalogDigest: string;
  rendererProfileDigest: string;
  runtimePluginDigest: string;
  catalogRuntimeIdentityRef: string;
  catalogRuntimeIdentityPayloadDigest: string;
  compilerArtifactDigest: string;
  compilerVersion: string;
  expansionTemplateSetRef: string;
  expansionTemplateSetPayloadDigest: string;
  recipeProjectionContracts: [
    {
      recipeId: string;
      recipeVersion: string;
      recipePayloadDigest: string;
      recipeRequirementPayloadDigest: string;
      projectionManifestPayloadDigest: string;
    },
    ...Array<{
      recipeId: string;
      recipeVersion: string;
      recipePayloadDigest: string;
      recipeRequirementPayloadDigest: string;
      projectionManifestPayloadDigest: string;
    }>
  ];
}

type CompilerTarget =
  ContentAddressedEnvelope<CompilerTargetPayload>;

interface CompilerTargetSetPayload {
  targetSetVersion: "1";
  targets: Array<{
    catalogId: string;
    catalogDigest: string;
    rendererProfileDigest: string;
    runtimePluginDigest: string;
    catalogRuntimeIdentityPayloadDigest: string;
    compilerArtifactDigest: string;
    compilerVersion: string;
    expansionTemplateSetPayloadDigest: string;
    compilerTargetRef: string;
    compilerTargetPayloadDigest: string;
  }>;
}

type CompilerTargetSet =
  ContentAddressedEnvelope<CompilerTargetSetPayload>;
```

Catalog 求解严格拆成两阶段。**发布期** Resolver 只读取 Recipe Requirements、Release 允许的已认证 Catalog Manifests、版本算法和 Policy，枚举所有静态可行 `ResolvedRecipeCatalogPair` 并锁定为 `RecipeCatalogPairSet`；它不读取任何 live ClientCapabilityDeclaration。每个 Pair 必须先绑定唯一 `ResolvedCatalogRuntimeIdentity(catalogId, catalogDigest, rendererProfileDigest, runtimePluginDigest)`，再从 `CompilerTargetSet` 唯一绑定与该四元组精确匹配的 Compiler Target，零个或多个均 No-Go；Target Set 中该四元组唯一，entry 的 runtime plugin、compiler artifact/version、ExpansionTemplateSet digest 和 Target Payload 必须逐字段相等。Action 能力按完整判别 Profile 精确匹配：STANDARD 使用 `(effect, executionBoundary)`，TRUSTED_HOST 还必须精确匹配 `trustedCapabilityId`；禁止把 effect、boundary 或 trusted capability 独立成数组后做笛卡尔积。版本范围只使用 WireRouteContract 冻结的算法/实现，同输入按 recipe/catalog/digest 稳定排序且结果确定。

**运行期** Gateway 先规范化并摘要当前认证请求的 `ClientCapabilityDeclaration`，将其与 Resolved Execution Context/Certified Runtime Profile 交叉验证，从已锁定 Pair Set 中选择能覆盖本 Session 场景所需 Recipe 的一个 Catalog Family，形成内容寻址 `SessionCatalogSelection` 并钉入 `ResolvedScenarioRelease`；随后每次 UiPlan 验证只在该 Catalog 内选择 Recipe Pair，形成 `RuntimeCatalogPairSelection`。模型/客户端不能提供 pair ref/digest、Compiler Target 或 selection。选择证据绑定 Pair Set、Session Catalog、客户端声明 digest、Runtime Profile 和服务端能力上下文，并贯穿 `ValidatedUiPlan`、`ValidatedCompileInput`、`SurfaceCheckpoint` 与 canonical snapshot digest。`ResolvedCatalogRuntimeIdentity ref/digest + selectedCompilerTargetRef/digest` 必须同时等于 Pair Payload、Session Catalog Selection、Runtime Pair Selection、`ResolvedScenarioRelease`、Certified Runtime Profile 和当前客户端已认证安装项；Identity 的四字段及 Target Payload 的 `catalogId/catalogDigest/rendererProfileDigest/runtimePluginDigest/compilerArtifactDigest/compilerVersion` 必须与 Target Set entry、Pair、Resolved Release 和 CompileInput 逐字段相等，所选 Recipe/Requirement/Projection也必须是其 `recipeProjectionContracts` 的唯一成员。任一不等、Runtime identity 或 Target contract 重复/缺失、Plugin 未认证，或一个 Session 需要跨 Catalog 才能覆盖声明的 Recipe都 fail closed。Release Manifest 只钉死静态 Pair Set、CompilerTargetSet、Catalog Runtime Identity 成员与 Resolver Input Policy，不钉死 live 客户端结果。缺字段、profile/版本不满足、digest 未认证、Pair 不在集合或两端语义不全都视为无 Pair，不允许依据组件名称、Catalog ID 或 Prompt 猜测兼容。

`catalog.schema.json` 必须覆盖或链接后内联 A2UI v0.9.1 的 Component ID、Child/ChildList、Binding、Action、函数调用和主题结构，不能只有业务 props。`web_core Catalog<T>`、组件注册表和函数实现是客户端可执行制品，不能由 JSON Schema 自动推断。

所有 Runtime Plugin 都在宿主构建期预安装并进入 `CertifiedRuntimeProfile`；Scenario Pack 和 Release Manifest 只能引用已安装制品及 digest，不能携带或下载组件代码。每份 Runtime Plugin Manifest 必须用 ref+digest 绑定规范 package、依赖锁与 SBOM，文件清单路径唯一且排序，静态 entrypoint 恰好命中一条文件记录，并与 Adapter/Certified Profile 的 package、lock、SBOM 逐项相等；裸摘要或不可解析入口不得激活。相同 `catalogId` 只有在对应 Renderer Runtime 通过相同 Conformance Fixtures 后才能声明支持。

项目内置业务组件只按 [Project Integration Contract v1](project-integration-v1.md) 的 `HostComponentExtension` 接入。它是宿主信任、构建期静态链接的语义叶组件：Extension payload 内容寻址覆盖 Semantic Props、Binding Slot、Action Slot 与 Adapter Manifest；Adapter code artifact、最终 Runtime Plugin Manifest、Catalog Runtime Identity、CompilerTarget 和 Conformance Evidence 都必须具有可加载的 `ref + payloadDigest` 并形成唯一闭包。`runtimePluginDigest` 固定等于规范化 Runtime Plugin Manifest 的 payload digest，不能是无法解析的另一枚裸摘要。组件库原生 props 只能存在于 Adapter 内。Extension 不得包含 Business Port、endpoint、credential、网络/存储调用、业务状态写入、动态代码或外部 children。需要支付、文件、地图、身份核验等宿主安全能力时必须走 `TrustedExecutionHost`，不能伪装成普通组件扩展。

Project Integration v1 只允许单 Renderer 的 `host_only`，且必须 Registration 级精确绑定，不能因已进入 Catalog 就跨项目启用。`portable_candidate` 仅是未来显式 v2/Promotion 契约的设计方向：必须同时具备 React/AntD 与 Vue/Element Adapter、共享 Semantic Contract/Fixture，并经 Reuse 与跨 Renderer Conformance 后另发制品；v1 Schema、Bundle 或 Registration 不能声明它。每份 `ComponentScenarioBinding` 必须针对其 Expansion Template 的组件 Action Slot 唯一注入已登记 ActionDefinition；缺失、多解或 Profile 不等即拒绝。

### 7.4 客户端函数边界

A2UI 客户端 `functionCall` 在本地执行，不会经过 Action Gateway。因此所有 Gate 只注册同步、确定性、无副作用的纯函数，例如格式化、校验和有限布尔表达式。函数禁止读取当前时间、随机数、网络、浏览器存储、Cookie、DOM 外部状态或业务 API，也禁止修改任何状态，包括 DataModel。

需要网络、权限、业务写入或可信能力的行为必须建模为 A2UI Action，再进入 Action Gateway/Tool Gateway。Pure Function 的名称、输入输出 Schema、实现 digest、错误策略和跨 Renderer Fixtures 都进入 Catalog Release。

### 7.5 能力协商

A2UI 0.9.1 release 的标准 capability wire 只使用 `v0.9`；平台扩展声明必须分开：

```ts
type A2uiVersionCapabilities = {
  supportedCatalogIds: string[];
  inlineCatalogs?: A2uiInlineCatalogV09[];
};

interface A2uiClientCapabilitiesEnvelopeV09 {
  a2uiClientCapabilities: {
    "v0.9": A2uiVersionCapabilities;
  };
}

interface PlatformRendererCapabilityDeclaration {
  rendererProfileId: string;
  rendererProfileDigest: string;
  installedCatalogs: Array<{
    catalogId: string;
    catalogDigest: string;
    runtimePluginDigest: string;
    catalogRuntimeIdentityPayloadDigest: string;
  }>;
  presentations: Array<"inline" | "workspace" | "fullscreen">;
  trustedCapabilities: string[];
  supportedLocalizationProfilePayloadDigests: string[];
  supportedThemeProfileContractPayloadDigests: string[];
  localeHint?: string;
  timeZoneHint?: string;
}

interface ClientCapabilityDeclaration {
  standard: A2uiClientCapabilitiesEnvelopeV09;
  platform: PlatformRendererCapabilityDeclaration;
}

interface NormalizedClientCapabilityDeclarationPayload {
  authSessionId: string;
  clientInstanceId: string;
  declaration: ClientCapabilityDeclaration;
  normalizationProfileDigest: string;
  normalizedAt: string;
  expiresAt: string;
}

type NormalizedClientCapabilityDeclaration =
  ContentAddressedEnvelope<NormalizedClientCapabilityDeclarationPayload>;
```

标准 capability 外层键、Checkpoint `wireVersion`、client/server message `version` 和 MessageProcessor 的严格互通配置必须全部为 `v0.9`。规范 release 0.9.1、npm 精确版本和源码 commit 只记录在 `CertifiedRuntimeProfile`/依赖锁中，不能出现在这些 wire discriminator 位置。T0/V0 禁用客户端 `inlineCatalogs`，只使用随认证 SDK 安装的 Effective Catalog。

Gateway 先把客户端声明、当前 authSession/clientInstance 与规范化规则封装为内容寻址 `NormalizedClientCapabilityDeclaration`，再与服务端 Registration、Release Manifest、Catalog/Runtime Plugin digest 和命名 `CertifiedRuntimeProfile` 取交集。客户端值只表示“声称已安装何物”，不能自行扩大权限、定义 Catalog 或启用未安装 Release；无交集时进入明确 fallback 或拒绝。Session、Selection、Plan 和 Checkpoint 同时保存该声明的 ref+digest；过期、换客户端或重新协商时生成新 Session/Surface 证据，不能只留下无法重建的裸 digest。

## 8. Legacy Recipe UiPlan 与生成式迁移

> **迁移说明：** 本节原 Draft 0.9 类型记录当前已实现的 fixed/constrained Runtime，继续用于兼容和回归，但不再定义新产品主链。新 Release 的规范性组合模型是 [对话生成式 UI 架构决策 v1 第 5 节](decisions/conversational-generative-architecture-v1.md#5-组合模型)中的 `generative_catalog | guarded_workflow | fixed_fallback`。G3 必须以新的机器 Schema、正反 Fixtures 和 Compiler Contract 替代本节 `UiPlanCandidate` 的 Recipe-only 约束；在 G3 完成前，不得把现有实现描述为对话生成式 UI。

### 8.1 为什么需要 UiPlan

直接让模型生成完整 A2UI 消息仍然会扩大错误面，并让模型承担稳定 ID、消息顺序、Catalog 细节和协议版本。旧 V0 使用一个很薄的 Recipe-only UiPlan；新主链改由模型提出语义组件图候选，再由服务端注入 Catalog/Action/Workflow 权威、分配稳定 ID 并确定性生成 A2UI。模型始终不能直接输出 A2UI wire、框架组件或原生 Props。

UiPlan 不是新的通用 UI 协议，也不是低代码 DSL。

### 8.1.1 组合模式决策

以下表格是旧 Release 的兼容输入，不再是新 Authoring API。旧场景在迁移期仍按该表执行，直到对应 Registration 发布生成式新版本：

| 模式 | 允许范围 | 默认适用 | 禁止事项 |
|---|---|---|---|
| `constrained_dynamic` | 只在已登记 Recipe 的 slot、slot option、数量、顺序组、layout variant、Binding 与 Action 白名单内变化 | READ 结果、信息展示、筛选、未提交表单和 Draft | 临时组件名、任意树、库原生 props、CSS/HTML、未登记 Action |
| `fixed_recipe` | 使用内容寻址的固定 Recipe/UiPlan Fixture；只替换经 Schema 验证的数据与安全文案/状态 variant | 确认页、任何 `COMMAND` 授权点、`TRUSTED_HOST`、pending/reconciling、成功/失败/取消 | 改变结构、Action 语义、受信能力或业务结果表达 |
| `open_composition` | V1 不支持 | 无 | 自由组件树、自由嵌套、运行时代码或任意设计系统属性 |

`constrained_dynamic` 的“动态”是受策略约束后的选择，不是模型直接发组件数组。Recipe 可把一个 `slotOptionId` 确定性展开成一个已认证的语义组件组合，也可允许由已验证 ViewData 驱动受限的重复、可选项和顺序；所有上限、互斥关系和 fallback 都属于内容寻址 `CompositionPolicy`。如果新需求超出 Policy，必须发布新版 Recipe/Catalog/Policy 并重新认证，不能靠修改 Prompt 绕过。

默认判定规则如下：

- 纯展示、READ 与提交前 Draft 可以申请 `constrained_dynamic`，但不因此获得业务写入或受信能力。
- 当前 Surface 自身承载 `COMMAND`、`TRUSTED_HOST` 授权点，或状态属于确认、pending、unknown、reconciling、success、failure、cancelled 时，必须使用 `fixed_recipe`。低风险编辑状态即使下一步将进入确认页，也可保持动态；但该动态 Surface 不得直接携带后续确认页的 COMMAND/TRUSTED Action。
- 模型最多提出 Recipe、slot option 与 layout variant 候选；Scenario 状态机决定当前允许模式和 Action，服务端 Validator 决定候选是否合法，业务系统决定数据与结果。
- Ant Design 与 Element Plus 只在各自 Renderer Adapter 中实现同一语义组合；Prompt、UiPlan 和 Scenario Pack 不出现组件库名称或 props。
- 校验失败不得部分渲染：优先降级到该状态登记的固定安全 Recipe，其次只读 LKG、文本或宿主 fallback。

V1 的 `CompositionPolicy` 必须在 Wire Route Contract 中冻结 Schema、内容摘要、slot 上限、顺序规则和正反 Fixtures；本节确定方向，不代表该 Runtime 已实现。

建议的最小机器契约是判别联合，刻意不提供 `open_composition` 分支：

```ts
type BindingPath =
  | {
      scope: "root";
      path: JsonPointer; // 必须以 / 开始；空字符串只表示整个根对象
    }
  | {
      scope: "collection_item";
      collectionBindingId: string;
      relativePath: string; // A2UI collection scope，相对路径禁止以 / 开始
    };

interface CollectionBindingDefinition {
  collectionBindingId: string;
  rootBindingId: string; // 必须引用 allowedBindings 中 scope=root 且值为数组的 Binding
  itemKeyRelativePath: string; // 相对当前 item；禁止以 / 开始
  itemSchemaPayloadDigest: string;
  maxItems: number;
}

interface ResolvedCollectionBindingEvidence {
  collectionBindingId: string;
  rootBindingId: string;
  collectionKey: string;
  itemIndex: number;
  resolvedItemAbsolutePath: JsonPointer;
  relativePath: string;
  resolvedValueAbsolutePath: JsonPointer;
}

interface DynamicSlotRule {
  slotId: string;
  allowedSlotOptionIds: string[];
  minSelections: number;
  maxSelections: number;
  orderPolicy: "fixed" | "policy_ranked";
  repeatedBinding?: BindingPath;
  maxInstances?: number;
}

interface CompositionPolicyBase {
  policyVersion: "1";
  policyId: string;
  scenarioPackId: string;
  stateMachinePayloadDigest: string;
  allowedOrchestrationStates: [string, ...string[]];
  recipeId: string;
  recipeVersion: string;
  recipePayloadDigest: string;
  recipeRequirementPayloadDigest: string;
}

type CompositionPolicyPayload =
  | (CompositionPolicyBase & {
      policyVersion: "1";
      mode: "constrained_dynamic";
      slots: DynamicSlotRule[];
      safeFallbackFixtureRef: string;
      safeFallbackFixturePayloadDigest: string;
    })
  | (CompositionPolicyBase & {
      policyVersion: "1";
      mode: "fixed_recipe";
      fixtureRef: string;
      fixturePayloadDigest: string;
    });

type CompositionPolicy =
  ContentAddressedEnvelope<CompositionPolicyPayload>;

interface CompositionPolicySetPayload {
  policySetVersion: "1";
  scenarioPackId: string;
  stateMachinePayloadDigest: string;
  policies: Array<{
    policyRef: string;
    policyPayloadDigest: string;
  }>;
}

type CompositionPolicySet =
  ContentAddressedEnvelope<CompositionPolicySetPayload>;

interface UiRecipeSlotOption {
  slotOptionId: string;
  capabilityIds: [string, ...string[]];
  expansionTemplateRef: string;
  expansionTemplatePayloadDigest: string;
}

interface ExpansionBindingInjection {
  semanticProp: string;
  bindingId: string;
}

interface ExpansionActionInjection {
  slotId: string;
  actionId: string;
}

interface ExpansionVariantInjection {
  semanticProp: string;
  variantId: string;
}

type ExpansionTemplateNodePayload =
  | {
      kind: "capability";
      localNodeKey: string;
      capabilityId: string;
      bindingInjections: ExpansionBindingInjection[];
      actionInjections: ExpansionActionInjection[];
      variantInjections: ExpansionVariantInjection[];
      repeatedBindingId?: never;
      maxInstances?: never;
    }
  | {
      kind: "repeated_capability";
      localNodeKey: string;
      capabilityId: string;
      bindingInjections: ExpansionBindingInjection[];
      actionInjections: ExpansionActionInjection[];
      variantInjections: ExpansionVariantInjection[];
      repeatedBindingId: string;
      maxInstances: number;
    };

interface ExpansionTemplatePayload {
  templateVersion: "1";
  templateId: string;
  recipeId: string;
  recipeVersion: string;
  recipePayloadDigest: string;
  slotId: string;
  slotOptionId: string;
  nodes: [ExpansionTemplateNodePayload, ...ExpansionTemplateNodePayload[]];
}

type ExpansionTemplate =
  ContentAddressedEnvelope<ExpansionTemplatePayload>;

interface ExpansionTemplateSetPayload {
  templateSetVersion: "1";
  recipes: [
    {
      recipeId: string;
      recipeVersion: string;
      recipePayloadDigest: string;
      templates: [
        { templateRef: string; templatePayloadDigest: string },
        ...Array<{ templateRef: string; templatePayloadDigest: string }>
      ];
    },
    ...Array<{
      recipeId: string;
      recipeVersion: string;
      recipePayloadDigest: string;
      templates: [
        { templateRef: string; templatePayloadDigest: string },
        ...Array<{ templateRef: string; templatePayloadDigest: string }>
      ];
    }>
  ];
}

type ExpansionTemplateSet =
  ContentAddressedEnvelope<ExpansionTemplateSetPayload>;

interface UiRecipeSlot {
  slotId: string;
  allowedOptions: [UiRecipeSlotOption, ...UiRecipeSlotOption[]];
  minSelections: number;
  maxSelections: number;
  orderPolicy: "fixed" | "policy_ranked";
}

interface UiRecipePayload {
  recipeId: string;
  recipeVersion: string;
  slots: [UiRecipeSlot, ...UiRecipeSlot[]];
  variants: Array<{
    variantId: string;
    allowedValues: [string | number | boolean, ...(string | number | boolean)[]];
    required: boolean;
    defaultValue?: string | number | boolean;
  }>; 
  allowedBindings: Record<string, BindingPath>;
  collectionBindings: CollectionBindingDefinition[];
  actionPlacements: Array<{
    actionId: string;
    slotId: string;
    prominence: "primary" | "secondary" | "tertiary" | "link";
    intent: "default" | "danger";
    order: number;
  }>;
  maxDepth: number;
  maxNodes: number;
}

type UiRecipe =
  ContentAddressedEnvelope<UiRecipePayload>;

type StateRenderEntryPayload =
  | {
      orchestrationState: string;
      mode: "constrained_dynamic" | "fixed_recipe";
      surfaceRiskClass:
        | "low_risk"
        | "confirmation"
        | "pending"
        | "unknown"
        | "reconciling"
        | "fixed_error"
        | "terminal";
      recipeId: string;
      recipeVersion: string;
      recipePayloadDigest: string;
      recipeRequirementPayloadDigest: string;
      variant: string;
      viewDataSchemaRef: string;
      viewDataSchemaPayloadDigest: string;
      actionManifestRef: string;
      actionManifestPayloadDigest: string;
      projectionManifestRef: string;
      projectionManifestPayloadDigest: string;
      compositionPolicyRef: string;
      compositionPolicyPayloadDigest: string;
    }
  | {
      orchestrationState: string;
      mode: "none";
      surfaceRiskClass: "terminal";
      recipeId?: never;
      recipeVersion?: never;
      recipePayloadDigest?: never;
      recipeRequirementPayloadDigest?: never;
      variant?: never;
      viewDataSchemaRef?: never;
      viewDataSchemaPayloadDigest?: never;
      actionManifestRef?: never;
      actionManifestPayloadDigest?: never;
      projectionManifestRef?: never;
      projectionManifestPayloadDigest?: never;
      compositionPolicyRef?: never;
      compositionPolicyPayloadDigest?: never;
    };

type StateRenderEntry =
  ContentAddressedEnvelope<StateRenderEntryPayload>;

interface StateRenderManifestPayload {
  manifestVersion: "1";
  scenarioPackId: string;
  stateMachinePayloadDigest: string;
  entries: Array<{
    orchestrationState: string;
    entryRef: string;
    entryPayloadDigest: string;
  }>;
}

type StateRenderManifest =
  ContentAddressedEnvelope<StateRenderManifestPayload>;
```

`repeatedBinding` 只允许 Recipe 声明的 ViewData 路径；它控制实例重复，不授权新增组件类型。根 Binding 必须使用绝对 JSON Pointer。每个 `collectionBindingId` 必须在同一 Recipe 的 `collectionBindings` 中唯一解析为 `rootBindingId + itemKeyRelativePath + itemSchemaPayloadDigest + maxItems`；rootBindingId 必须指向 `allowedBindings` 中唯一的 root 数组 Binding，item key 在数组内唯一且不可变。重复模板内部访问当前 item 必须使用 `collection_item + collectionBindingId + relativePath`，相对路径禁止 `/` 前缀。A2UI 真实 DataModel 绝对 JSON Pointer 仍按数组数值 index 表达；稳定业务 key 只用于实例身份、重排检测和 Draft 迁移，不能把 key 伪装成数组 Pointer token。Compiler 每次解析都生成 `ResolvedCollectionBindingEvidence`，保存 collection key、当次 itemIndex、item/value 两级绝对路径，并验证通过这些绝对路径重读的 item key 不变；Renderer 不得自行猜测。Draft key 固定为 `(surfaceEpoch, scopedComponentInstanceId, collectionBindingId?, collectionKey?, resolvedValueAbsolutePath)`；重复实例的 `scopedComponentInstanceId` 必须由 template localNodeKey + collection key 稳定派生，组件删除/换型或 key/index 冲突时清除相应 Draft，不能把旧值挂到另一组。`maxSelections/maxInstances` 同时受 Recipe、Collection Definition、Policy 与 Runtime 全局资源上限约束，取最严格值。`UiRecipe` 不允许脚本、表达式、任意 props、任意 component type 或 slot 间递归嵌套；每个 option 的内容寻址 Expansion Template 必须通过上述非递归判别联合，只能展开有限 `capability/repeated_capability` 节点，冻结稳定 local node key、capability 顺序、Binding/variant 注入点和可选/重复位置，且只使用 option 声明的 capabilities，最终编译图不得超过 `maxDepth/maxNodes`。同一 Recipe 的 `slotId`、同一 Slot 的 `slotOptionId`、`variantId`、Action placement、每个 Template 的 `localNodeKey` 与 Template Set 的 `(recipePayloadDigest, slotId, slotOptionId)` 必须分别唯一；`allowedValues` 内值必须唯一，`defaultValue` 必须在其中；`required=true` 时必须有 default 或由 UiPlan 明确选择。每个 Binding/Variant injection 必须引用 Recipe 已声明的 `bindingId/variantId`，重复节点的 `repeatedBindingId` 必须引用允许重复的 collection root binding，且 option、Template、Recipe 三者 identity/digest 精确相等。缺省值、注入点、重复上限、Binding scope、Collection Definition 或 Template ref/digest 任一不闭合即拒绝。UiPlan Schema、ExpansionTemplateSet 与 Compiler Target 必须从同一 Recipe/Variant 契约生成。Action 必须具有唯一 placement/prominence/intent/order，两端不得自行猜测主次、危险意图或位置。

Host Component 的每个 Action injection 还必须与当前 `ResolvedComponentScenarioBindingSet` 中唯一 Action Slot/ActionDefinition、Action Manifest、完整 Action Profile 与 context Schema 精确相等。该 Set 绑定 partition/Registration/Release/Template/Extension/Plugin/Evidence，必须进入 ValidatedUiPlan、ValidatedCompileInput 与 Checkpoint；缺失、多解、跨分区或映射替换均拒绝，Compiler 不读取散装 ComponentScenarioBinding。

每个 Policy 的 `allowedOrchestrationStates` 必须非空、唯一，并全部属于同一 `stateMachinePayloadDigest`；每个 StateRender Entry 反向引用同一 Policy ref/digest，二者的 state、mode、`recipeId + recipeVersion + recipePayloadDigest + recipeRequirementPayloadDigest` 必须完全匹配。Manifest 对每个 orchestration state 恰有一个 Entry。Release Validator 必须从完整 ActionDefinition Manifest 交叉验证：`constrained_dynamic` 只允许 `surfaceRiskClass=low_risk`，且当前 state 的所有 Action 均不得为 `COMMAND` 或 `executionBoundary=TRUSTED_HOST`；`confirmation/pending/unknown/reconciling/fixed_error/terminal` 强制 `fixed_recipe` 或 `none`。`fixed_error` 表示可恢复但结构必须固定的错误页，`terminal` 只用于业务流程真正终态。任何跨 state、跨 state-machine、跨 recipe version、跨 mode 或风险分类不一致均拒绝，并提供 dynamic+COMMAND、dynamic+TRUSTED、critical+dynamic 的负 Fixtures。

### 8.2 UiPlan 草案

```ts
interface UiPlanCandidate {
  planVersion: "0.1";
  viewIntent: string;
  recipeId: string;
  recipeVersion: string;
  slotSelections?: Record<string, [string, ...string[]]>;
  variants?: Record<string, string | number | boolean>;
  bindings: Record<string, BindingPath>;
  actions: string[];
  presentationHint?: {
    target: "inline" | "workspace" | "fullscreen";
    reasonCode: string;
    confidence?: number;
  };
}

interface UiPlan extends UiPlanCandidate {
  recipePayloadDigest: string;
  recipeRequirementPayloadDigest: string;
  compositionMode: "constrained_dynamic" | "fixed_recipe";
  compositionPolicyPayloadDigest: string;
}

interface ValidatedUiPlanPayload {
  normalizedPlan: UiPlan;
  normalizedPlanDigest: string;
  scenarioSessionId: string;
  orchestrationState: string;
  stateVersion: number;
  stateMachinePayloadDigest: string;
  stateRenderManifestRef: string;
  stateRenderManifestPayloadDigest: string;
  stateRenderEntryRef: string;
  stateRenderEntryPayloadDigest: string;
  recipePayloadDigest: string;
  recipeRequirementPayloadDigest: string;
  compositionPolicyRef: string;
  compositionPolicyPayloadDigest: string;
  compositionPolicySetRef: string;
  compositionPolicySetPayloadDigest: string;
  packArtifactPayloadDigest: string;
  sessionCatalogSelectionRef: string;
  sessionCatalogSelectionPayloadDigest: string;
  runtimePairSelectionRef: string;
  runtimePairSelectionPayloadDigest: string;
  pairRef: string;
  pairPayloadDigest: string;
  pairSetPayloadDigest: string;
  catalogRuntimeIdentityRef: string;
  catalogRuntimeIdentityPayloadDigest: string;
  resolvedPresentationProfileRef: string;
  resolvedPresentationProfilePayloadDigest: string;
  releaseResolverInputDigest: string;
  normalizedClientCapabilityDeclarationRef: string;
  normalizedClientCapabilityDeclarationDigest: string;
  uiPlanSchemaRef: string;
  uiPlanSchemaPayloadDigest: string;
  viewDataSchemaRef: string;
  viewDataSchemaPayloadDigest: string;
  actionManifestRef: string;
  actionManifestPayloadDigest: string;
  projectionManifestRef: string;
  projectionManifestPayloadDigest: string;
  compilerTargetSetRef: string;
  compilerTargetSetPayloadDigest: string;
  selectedCompilerTargetRef: string;
  selectedCompilerTargetPayloadDigest: string;
  expansionTemplateSetRef: string;
  expansionTemplateSetPayloadDigest: string;
  resolvedProjectIntegrationSetRef: string;
  resolvedProjectIntegrationSetPayloadDigest: string;
  resolvedComponentScenarioBindingSetRef: string;
  resolvedComponentScenarioBindingSetPayloadDigest: string;
}

type ValidatedUiPlan =
  ContentAddressedEnvelope<ValidatedUiPlanPayload>;

interface ValidatedCompileInputPayload {
  validatedUiPlanRef: string;
  validatedUiPlanPayloadDigest: string;
  scenarioSessionId: string;
  orchestrationState: string;
  stateVersion: number;
  stateMachinePayloadDigest: string;
  stateRenderManifestRef: string;
  stateRenderManifestPayloadDigest: string;
  stateRenderEntryRef: string;
  stateRenderEntryPayloadDigest: string;
  compositionPolicyRef: string;
  compositionPolicyPayloadDigest: string;
  packArtifactPayloadDigest: string;
  viewDataRef: string;
  viewDataPayloadDigest: string;
  viewDataSchemaRef: string;
  viewDataSchemaPayloadDigest: string;
  uiPlanSchemaRef: string;
  uiPlanSchemaPayloadDigest: string;
  compilerTargetSetRef: string;
  compilerTargetSetPayloadDigest: string;
  selectedCompilerTargetRef: string;
  selectedCompilerTargetPayloadDigest: string;
  expansionTemplateSetRef: string;
  expansionTemplateSetPayloadDigest: string;
  resolvedProjectIntegrationSetRef: string;
  resolvedProjectIntegrationSetPayloadDigest: string;
  resolvedComponentScenarioBindingSetRef: string;
  resolvedComponentScenarioBindingSetPayloadDigest: string;
  catalogId: string;
  catalogDigest: string;
  rendererProfileDigest: string;
  runtimePluginDigest: string;
  catalogRuntimeIdentityRef: string;
  catalogRuntimeIdentityPayloadDigest: string;
  resolvedPresentationProfileRef: string;
  resolvedPresentationProfilePayloadDigest: string;
  compilerArtifactDigest: string;
  actionManifestRef: string;
  actionManifestPayloadDigest: string;
  projectionManifestRef: string;
  projectionManifestPayloadDigest: string;
  compositionPolicySetRef: string;
  compositionPolicySetPayloadDigest: string;
  sessionCatalogSelectionPayloadDigest: string;
  runtimePairSelectionRef: string;
  runtimePairSelectionPayloadDigest: string;
  releaseManifestPayloadDigest: string;
  compilerVersion: string;
}

type ValidatedCompileInput =
  ContentAddressedEnvelope<ValidatedCompileInputPayload>;
```

模型或确定规则只产生 `UiPlanCandidate`。`compositionMode`、Recipe/Requirement digest 与 CompositionPolicy digest 必须由服务端依据当前 StateRender Entry 注入为规范化 `UiPlan`；候选若携带这些权威字段一律拒绝，不能让模型自行选择风险模式或 Policy。

UiPlan 只表达：

- 当前 View Intent。
- 允许的 Recipe。
- 当前状态已登记的组合模式。
- Recipe 预声明的有限 slot option 选择和枚举 variant；一个 option 只能展开为 Policy 中已认证的组件组合。
- 数据路径绑定。
- 允许的 Action。
- 空态、错误态等有限变体。
- 非强制的展示位置建议。

UiPlan 禁止表达：

- 任意 CSS、HTML、JavaScript。
- UI 组件库名称或原生属性。
- SQL、任意 URL、任意函数。
- 价格、库存、审批结果、支付结果等业务真相。
- 任意业务命令或工具调用。
- 未被 CompositionPolicy 约束的组件数组、任意嵌套结构或未在 Recipe 中声明的 slot/option/variant。

每个 `UiRecipe` 必须静态声明允许的 slot 名称、每个 slot 的候选 option、option 展开结果、数量/顺序/互斥规则、variant 枚举、Binding 名称和 Action 位置。`fixed_recipe` 还必须钉死 Fixture digest。模型只能从这些有限选项中选择；若需要新的组合能力，先修改并版本化 Recipe、CompositionPolicy 和 Catalog，而不是扩大临时 Prompt。

### 8.3 Compiler 约束

```text
State CompositionMode + Untrusted UiPlan Candidate + ViewDataEnvelope + locked RecipeCatalogPairSet
→ UiPlan Validator
→ Recipe / CompositionPolicy Validation
→ server-selected ResolvedRecipeCatalogPair
→ content-addressed ValidatedUiPlan
→ bind actual ViewData as content-addressed ValidatedCompileInput
→ Deterministic Compiler
→ A2UI Candidate
→ A2UI/Catalog/Graph/Resource Validation
→ AG-UI Activity
```

只有服务端 Validator/Resolver 能创建 `ValidatedUiPlan`。它在同一次 ScenarioSession CAS 读取并绑定 `scenarioSessionId + orchestrationState + stateVersion`，再验证该版本唯一 StateRender Entry、entry 指向的 CompositionPolicy、候选 Recipe/slot option/variant/Binding/Action，以及 Policy 的数量、顺序和互斥约束；随后从已锁定 Pair Set、Session 已选 Catalog 与当前认证客户端能力的交集中选择唯一 Pair。零个则 fallback，多个则按冻结稳定排序选择并记录 `RuntimeCatalogPairSelection`，客户端或模型提交的 state、Pair/Selection 或 Policy 字段一律拒绝。Gateway 再把同一状态版本、实际 `ViewDataEnvelope`、Resolved Project Integration/Component Binding Set、Release 成员摘要和 Plan/Selection/Compiler target 绑定为 `ValidatedCompileInput`；状态版本已推进则旧输入失效并重新生成。Compiler **只接受 `ValidatedCompileInput`**，不接受散装 Plan、ViewData 或 Component Binding，并重新验证 Session/state/version、StateRender Manifest/Entry、ViewData/UiPlan Schema、CompositionPolicy、Action/Projection Manifest、Component Action injections、Compiler Target、selection/pair/set/release-input/client-capability digest 全部属于同一 Release且相互匹配；这样合法 Plan 不能跨状态、跨模式、跨 Registration/partition 或换入另一份业务数据/Action Binding 后冒充同一编译输入。

Compiler：

- 不调用模型。
- 不访问业务数据库。
- 不做权限或业务决策。
- 相同规范化输入产生相同 A2UI 和稳定组件 ID。
- 只输出选定 Effective Catalog 允许的组件。
- 超过节点、深度、数据或 Action 限制时拒绝或降级。

`fixed_recipe` 同样走 UiPlan，但 UiPlan 来自场景模板；`constrained_dynamic` 优先由确定规则和 ViewData 选择，只有需要自然语言理解且无法由确定规则选择 Recipe/slot option/variant 时，才允许模型生成受限候选 UiPlan。

## 9. 第 4 层：Conversation Runtime 与可选 WorkflowGuard

> **迁移说明：** 当前 `packages/scenario-runtime` 继续提供隔离、CAS、Surface 写入权和 Action Guard。新架构不再要求每次查询、展示或表单生成都预先建立完整 Scenario 页面状态机；只有业务顺序、必填语义或 COMMAND/Trusted Host 需要保护时才激活 `WorkflowGuard`。本节旧 `ScenarioSession/StateRender` 类型在 G1–G4 期间逐步拆分，冲突时以新架构决策第 6、7 节为准。

### 9.1 四个核心对象

| 对象 | 说明 |
|---|---|
| `ScenarioPackDefinition` | 静态、版本化、可安装的场景定义 |
| `ScenarioRegistration` | 项目在某环境安装场景并绑定工具、策略和主题 |
| `ScenarioSession` | 某个用户实际运行的一次场景状态机实例 |
| `SurfaceInstance` | 某阶段的一次 UI 展示与交互实例 |

### 9.2 Scenario Pack 契约草案

```ts
interface ScenarioPackDefinition {
  id: string;
  version: string;
  compatibleRuntime: string;
  capabilityProfile: "query" | "transactional" | "trusted";
  effectCapabilities: {
    allowsCommand: boolean;
    allowsTrustedHost: boolean;
    allowsInterrupt: boolean;
  };
  intents: IntentDefinition[];
  stateMachine?: StateMachineDefinition;
  actions?: ActionDefinition[];
  requiredTools: ToolRequirement[];
  uiRecipes: UiRecipe[];
  compositionPolicies: CompositionPolicy[];
  recipeCapabilityRequirements: RecipeCapabilityRequirement[];
  promptFragments?: PromptFragment[];
  i18nResources?: I18nResources;
  fixtures: ScenarioFixture[];
}
```

`capabilityProfile` 是风险/门禁的粗粒度标签，不能单独推导行为权限；机器准入使用 `effectCapabilities` 与完整 ActionDefinition/Interrupt Manifest。`query` 必须为三个 `false`，`transactional` 必须 `allowsCommand=true` 且 `allowsTrustedHost=false`，`trusted` 只表示允许申请受信边界，是否同时含 COMMAND 仍由 `effectCapabilities` 明示。Profile、能力布尔值与实际 Manifest 不一致即拒绝 Release。

```ts
type ActionEffect =
  | "TRANSITION"
  | "READ"
  | "COMMAND"
  | "CONVERSATIONAL";

type ActionExecutionBoundary = "STANDARD" | "TRUSTED_HOST";

type ActionProfile =
  | { effect: "TRANSITION"; executionBoundary: "STANDARD"; trustedCapabilityId?: never }
  | { effect: "READ"; executionBoundary: "STANDARD"; trustedCapabilityId?: never }
  | { effect: "COMMAND"; executionBoundary: "STANDARD"; trustedCapabilityId?: never }
  | { effect: "CONVERSATIONAL"; executionBoundary: "STANDARD"; trustedCapabilityId?: never }
  | {
      effect: "TRANSITION";
      executionBoundary: "TRUSTED_HOST";
      trustedCapabilityId: string;
    }
  | {
      effect: "READ";
      executionBoundary: "TRUSTED_HOST";
      trustedCapabilityId: string;
    };

interface ActionDefinitionBase {
  actionName: string;
  version: string;
  contextSchema: StandardJsonSchema;
  allowedSourceRoles: string[];
}

type StandardActionDefinition =
  | (ActionDefinitionBase & {
      effect: "TRANSITION";
      executionBoundary: "STANDARD";
      targetState: string;
      allowsAgentInput: false;
      toolId?: never;
      commitContractRef?: never;
      trustedCapabilityId?: never;
      launchContractRef?: never;
      readProjectionContractRef?: never;
    })
  | (ActionDefinitionBase & {
      effect: "READ";
      executionBoundary: "STANDARD";
      toolId: string;
      allowsAgentInput: false;
      commitContractRef?: never;
      targetState?: never;
      trustedCapabilityId?: never;
      launchContractRef?: never;
      readProjectionContractRef?: never;
    })
  | (ActionDefinitionBase & {
      effect: "COMMAND";
      executionBoundary: "STANDARD";
      toolId: string;
      commitContractRef: string;
      allowsAgentInput: false;
      targetState?: never;
      trustedCapabilityId?: never;
      launchContractRef?: never;
      readProjectionContractRef?: never;
    })
  | (ActionDefinitionBase & {
      effect: "CONVERSATIONAL";
      executionBoundary: "STANDARD";
      allowsAgentInput: true;
      toolId?: never;
      commitContractRef?: never;
      targetState?: never;
      trustedCapabilityId?: never;
      launchContractRef?: never;
      readProjectionContractRef?: never;
    });

type TrustedHostActionDefinition =
  | (ActionDefinitionBase & {
      effect: "TRANSITION";
      executionBoundary: "TRUSTED_HOST";
      trustedCapabilityId: string;
      launchContractRef: string;
      targetState: string;
      allowsAgentInput: false;
      toolId?: never;
      readProjectionContractRef?: never;
      commitContractRef?: never;
    })
  | (ActionDefinitionBase & {
      effect: "READ";
      executionBoundary: "TRUSTED_HOST";
      trustedCapabilityId: string;
      launchContractRef: string;
      readProjectionContractRef: string;
      allowsAgentInput: false;
      toolId?: never;
      targetState?: never;
      commitContractRef?: never;
    });

type ActionDefinition =
  | StandardActionDefinition
  | TrustedHostActionDefinition;
```

`ScenarioPackDefinition v0.1` 只保存可移植的场景需求。Profile 决定最小必填契约：

- `query`：READ Tool + Recipe 即可；可以使用平台生成的单状态流程，不强制持久 Interrupt、Command 或 Trusted Host。
- `transactional`：必须提供显式状态机、Action、COMMAND Tool、ActionCommitContract 和业务级 fallback。
- `trusted`：在 query 或 transactional 能力上增加 Trusted Host 展示/交互边界与 Launch Contract；它本身不等于业务写入。

Action 的业务效果与执行边界正交：`TRANSITION` 只修改编排状态；`READ` 读取业务投影；只有 `COMMAND` 要求业务提交/幂等契约；`CONVERSATIONAL` 仅用于明确需要模型理解的非业务输入。`TRUSTED_HOST` 表示文件预览、地图、身份核验或支付控件等受信展示/执行边界；首期只承载 READ/TRANSITION launch，不自动产生 businessCommandId。只有 `CONVERSATIONAL` 可以令 `allowsAgentInput=true`；`COMMAND` 必须为 `false`。支付固定拆成 `COMMAND + STANDARD` 创建幂等支付会话，再由独立 `READ/TRANSITION + TRUSTED_HOST` launch 展示，launch 成功不代表支付成功。

首期 `TRUSTED_HOST` 联合有意只允许 READ/TRANSITION launch；不能把 COMMAND 与 launch 合成一个 Action。TypeScript 联合与生成的 JSON Schema 必须来自同一源，所有 optional/`never` 正反 Fixture 都要通过，避免非法组合只在文字中被禁止。

三种 Profile 共用一个 Runtime，只减少不需要的契约，不拆成三套系统。真实授权、数据投影、展示覆盖、fallback 和持久化由 `ScenarioRegistration` 绑定；Pack migration 等出现第二个真实版本需求后再设计，不提前进入 v0.1。

Scenario Pack 不包含：

- 宿主数据库和 API 实现。
- 身份认证、最终权限判断和支付密钥。
- 组件库原生 props。
- 运行时下载的任意前端代码。
- Mastra 私有类型或 Snapshot。

### 9.3 Registration 与不可变 Release

```ts
interface ScenarioRegistration {
  registrationId: string;
  partition: TenantPartitionKey;
  allowedEntrypointBindingPayloadDigests: [string, ...string[]];
  partitionControlRootId: string;
  packReleaseRef: string;
  toolBindings: Record<string, {
    businessPortContractRef: string;
    businessPortContractPayloadDigest: string;
    bindingRef: string;
    bindingPayloadDigest: string;
    commandCapabilityCertificationRef?: string;
    commandCapabilityPayloadDigest?: string;
    commandCapabilityActivationRef?: string;
  }>;
  viewDataAssemblyBindings: Array<{
    assemblyContractRef: string;
    assemblyContractPayloadDigest: string;
  }>;
  hostComponentExtensionBindings: Array<{
    extensionContractRef: string;
    extensionContractPayloadDigest: string;
    componentScenarioBindingRef: string;
    componentScenarioBindingPayloadDigest: string;
  }>;
  commandLedgerRecoveryPolicyRef?: string;
  deploymentAdmissionProfileRef?: string;
  deploymentAdmissionActivationRef?: string;
  authPolicyRef: string;
  authPolicyPayloadDigest: string;
  hostGatewaySessionContractRef: string;
  hostGatewaySessionContractPayloadDigest: string;
  dataProjectionPolicyRef: string;
  presentationPolicyRef: string;
  themeProfileContractRef: string;
  themeProfileContractPayloadDigest: string;
  localizationProfileRef: string;
  localizationProfilePayloadDigest: string;
  fallbackRoute: FallbackRouteContract;
  modelExecutionPolicyRef: string;
}

```

```ts
interface ResolvedProjectIntegrationSetPayload {
  setVersion: "1";
  partition: TenantPartitionKey;
  registrationId: string;
  scenarioReleaseRef: string;
  scenarioReleasePayloadDigest: string;
  semanticValidatorProfileRef: string;
  semanticValidatorProfilePayloadDigest: string;
  businessPortContracts: Array<{ ref: string; payloadDigest: string }>;
  businessPortBindings: Array<{ ref: string; payloadDigest: string }>;
  viewDataAssemblies: Array<{ ref: string; payloadDigest: string }>;
  resolvedComponentScenarioBindingSetRef: string;
  resolvedComponentScenarioBindingSetPayloadDigest: string;
}

type ResolvedProjectIntegrationSet =
  ContentAddressedEnvelope<ResolvedProjectIntegrationSetPayload>;

interface ResolvedComponentScenarioBindingSetPayload {
  setVersion: "1";
  partition: TenantPartitionKey;
  registrationId: string;
  scenarioReleaseRef: string;
  scenarioReleasePayloadDigest: string;
  bindings: Array<{
    componentScenarioBindingRef: string;
    componentScenarioBindingPayloadDigest: string;
    extensionContractRef: string;
    extensionContractPayloadDigest: string;
    runtimePluginManifestRef: string;
    runtimePluginManifestPayloadDigest: string;
    conformanceEvidenceRef: string;
    conformanceEvidencePayloadDigest: string;
  }>;
}

type ResolvedComponentScenarioBindingSet =
  ContentAddressedEnvelope<ResolvedComponentScenarioBindingSetPayload>;
```

`toolBindings` 不再接受无法重建的裸 `bindingRef`：可移植 `BusinessPortContract` 与环境 `BusinessPortBinding` 必须分别成对携带 ref/digest。`viewDataAssemblyBindings` 只绑定 READ Assembly；`hostComponentExtensionBindings` 只选择宿主已构建并经 Certified Runtime Profile 认证的 Extension/Scenario Binding。三类制品统一遵循 [Project Integration Contract v1](project-integration-v1.md) 及其 [机器 Schema](contracts/project-integration-v1.schema.json)，但各自保持独立内容寻址和生命周期；Registration 只是解析闭包，不是可原地修改的巨型配置。

```ts

interface PartitionControlRootBase {
  controlRootId: string;
  partition: TenantPartitionKey;
  deploymentActivationAuthorities: Array<{
    registrationId: string;
    authorityPayloadDigest: string;
  }>;
  businessCommandActivationAuthorityPayloadDigest: string;
  offboardingCommandFenceAuthorityPayloadDigest: string;
  erasureAuthorityContractPayloadDigest: string;
  drainPolicyPayloadDigest: string;
  trustPolicyDigest: string;
  effectiveAt: string;
}

interface DrainPolicyPayload {
  policyId: string;
  maximumTotalDrainSeconds: PositiveSafeInteger;
  maximumExtensions: NonNegativeSafeInteger;
  maximumSingleExtensionSeconds: PositiveSafeInteger;
  maximumPendingAgeSeconds: PositiveSafeInteger;
}

type DrainPolicy = ContentAddressedEnvelope<DrainPolicyPayload>;

interface RequiredMigrationComponentSetPayload {
  componentSetId: string;
  components: [
    | "gateway"
    | "command_admission"
    | "business_egress"
    | "deployment_activation"
    | "offboarding_authority"
    | "erasure_authority"
    | "restore_controller",
    ...Array<
      | "gateway"
      | "command_admission"
      | "business_egress"
      | "deployment_activation"
      | "offboarding_authority"
      | "erasure_authority"
      | "restore_controller"
    >
  ];
  uniqueness: "component_once";
  coverage: "all_sensitive_boundaries_required";
}

type RequiredMigrationComponentSet =
  ContentAddressedEnvelope<RequiredMigrationComponentSetPayload>;

interface PartitionAuthorityMigrationFenceAuthorityContractPayload {
  authorityId: string;
  currentHeadRegistryRef: string;
  currentHeadKey: "tenant_partition";
  consistency: "linearizable";
  update: "compare_and_swap_generation_and_predecessor";
  rootSwitchTransactionDomain: "same_as_partition_control_root_head";
  egressEnforcement:
    "root_digest_and_migration_fence_epoch_checked_at_every_sensitive_boundary";
  requiredMigrationComponentSetRef: string;
  requiredMigrationComponentSetPayloadDigest: string;
  rpoSeconds: 0;
  failureDomain: "independent_from_gateway_business_and_restore_pitr";
  unavailablePolicy: "fail_closed";
}

type PartitionAuthorityMigrationFenceAuthorityContract =
  ContentAddressedEnvelope<PartitionAuthorityMigrationFenceAuthorityContractPayload>;

interface PartitionAuthorityMigrationFenceBase {
  partition: TenantPartitionKey;
  authorityId: string;
  effectiveAt: string;
}

type PartitionAuthorityMigrationFencePayload =
  | (PartitionAuthorityMigrationFenceBase & {
      status: "normal";
      generation: 1;
      fenceEpoch: 1;
      currentRootPayloadDigest: string;
      predecessorPayloadDigest?: never;
      migrationId?: never;
      normalReason: "initial";
    })
  | (PartitionAuthorityMigrationFenceBase & {
      status: "normal";
      generation: PositiveIntegerAtLeast2;
      fenceEpoch: PositiveSafeInteger;
      currentRootPayloadDigest: string;
      predecessorPayloadDigest: string;
      migrationId?: never;
      normalReason: "root_advanced_without_migration";
      cancellationProofRef?: never;
      cancellationProofPayloadDigest?: never;
    })
  | (PartitionAuthorityMigrationFenceBase & {
      status: "normal";
      generation: PositiveIntegerAtLeast2;
      fenceEpoch: PositiveIntegerAtLeast2;
      currentRootPayloadDigest: string;
      predecessorPayloadDigest: string;
      migrationId: string;
      normalReason: "migration_committed";
      cancellationProofRef?: never;
      cancellationProofPayloadDigest?: never;
    })
  | (PartitionAuthorityMigrationFenceBase & {
      status: "normal";
      generation: PositiveIntegerAtLeast2;
      fenceEpoch: PositiveIntegerAtLeast2;
      currentRootPayloadDigest: string;
      predecessorPayloadDigest: string;
      migrationId: string;
      normalReason: "migration_aborted";
      cancellationProofRef: string;
      cancellationProofPayloadDigest: string;
    })
  | (PartitionAuthorityMigrationFenceBase & {
      status: "frozen";
      generation: PositiveIntegerAtLeast2;
      fenceEpoch: PositiveIntegerAtLeast2;
      predecessorPayloadDigest: string;
      migrationId: string;
      sourceRootPayloadDigest: string;
      proposedSuccessorRootPayloadDigest: string;
      requiredComponentSetPayloadDigest: string;
      requiredDomainSnapshotManifestRef: string;
      requiredDomainSnapshotManifestPayloadDigest: string;
      frozenAt: string;
    })
  | (PartitionAuthorityMigrationFenceBase & {
      status: "quiesced";
      generation: PositiveIntegerAtLeast2;
      fenceEpoch: PositiveIntegerAtLeast2;
      predecessorPayloadDigest: string;
      migrationId: string;
      sourceRootPayloadDigest: string;
      proposedSuccessorRootPayloadDigest: string;
      requiredComponentSetPayloadDigest: string;
      requiredDomainSnapshotManifestRef: string;
      requiredDomainSnapshotManifestPayloadDigest: string;
      quiescenceAckSetRef: string;
      quiescenceAckSetPayloadDigest: string;
      sourceDomainHighWatermarkManifestRef: string;
      sourceDomainHighWatermarkManifestPayloadDigest: string;
      quiescedAt: string;
    });

type PartitionAuthorityMigrationFence =
  SignedArtifactEnvelope<PartitionAuthorityMigrationFencePayload> & {
    scope: "a2ui-partition-authority-migration-fence-v1";
  };

interface PartitionSensitiveOperationFenceEvidencePayload {
  partition: TenantPartitionKey;
  operationKind:
    | "session_admission"
    | "command_claim"
    | "command_dispatch"
    | "business_api_egress"
    | "offboarding_transition"
    | "erasure_journal_append"
    | "restore_admission";
  partitionControlRootRef: string;
  partitionControlRootPayloadDigest: string;
  migrationFenceRef: string;
  migrationFencePayloadDigest: string;
  migrationFenceEpoch: PositiveSafeInteger;
  observedStatus: "normal";
  checkedAt: string;
}

type PartitionSensitiveOperationFenceEvidence =
  ContentAddressedEnvelope<PartitionSensitiveOperationFenceEvidencePayload>;

type MigrationDomainKey =
  | "business_command_activation"
  | "offboarding_fence"
  | "erasure_journal"
  | `deployment_activation:${string}`;

interface AuthorityMigrationDomainSnapshotEntry {
  domainKey: MigrationDomainKey;
  sourceAuthorityPayloadDigest?: string;
  proposedSuccessorAuthorityPayloadDigest?: string;
  sourceHeadRef?: string;
  sourceHeadPayloadDigest?: string;
  sourceHighWatermark?: string;
  changeKind: "migrate" | "add" | "remove";
}

interface AuthorityMigrationDomainSnapshotManifestPayload {
  migrationId: string;
  partition: TenantPartitionKey;
  fenceEpoch: PositiveSafeInteger;
  sourceRootPayloadDigest: string;
  proposedSuccessorRootPayloadDigest: string;
  entries: [
    AuthorityMigrationDomainSnapshotEntry,
    ...AuthorityMigrationDomainSnapshotEntry[]
  ];
  generatedAt: string;
}

type AuthorityMigrationDomainSnapshotManifest =
  ContentAddressedEnvelope<AuthorityMigrationDomainSnapshotManifestPayload>;

interface AuthorityMigrationQuiescenceAckPayload {
  migrationId: string;
  partition: TenantPartitionKey;
  fenceEpoch: PositiveSafeInteger;
  frozenFencePayloadDigest: string;
  requiredComponentSetPayloadDigest: string;
  sourceRootPayloadDigest: string;
  component:
    | "gateway"
    | "command_admission"
    | "business_egress"
    | "deployment_activation"
    | "offboarding_authority"
    | "erasure_authority"
    | "restore_controller";
  domainKeys: [MigrationDomainKey, ...MigrationDomainKey[]];
  lastLeaseEpoch: NonNegativeSafeInteger;
  lastAcceptedOperationHighWatermark: string;
  acknowledgedAt: string;
}

type AuthorityMigrationQuiescenceAck =
  SignedArtifactEnvelope<AuthorityMigrationQuiescenceAckPayload> & {
    scope: "a2ui-partition-authority-migration-quiescence-ack-v1";
  };

interface AuthorityMigrationQuiescenceAckSetPayload {
  migrationId: string;
  partition: TenantPartitionKey;
  fenceEpoch: PositiveSafeInteger;
  frozenFencePayloadDigest: string;
  sourceRootPayloadDigest: string;
  requiredComponentSetRef: string;
  requiredComponentSetPayloadDigest: string;
  ackRefs: [
    { ref: string; payloadDigest: string },
    ...Array<{ ref: string; payloadDigest: string }>
  ];
  generatedAt: string;
}

type AuthorityMigrationQuiescenceAckSet =
  ContentAddressedEnvelope<AuthorityMigrationQuiescenceAckSetPayload>;

interface AuthorityMigrationHighWatermarkEntryBase {
  domainKey: MigrationDomainKey;
  quiescenceAckPayloadDigests: [string, ...string[]];
}

type AuthorityMigrationHighWatermarkEntry =
  | (AuthorityMigrationHighWatermarkEntryBase & {
      changeKind: "migrate" | "remove";
      sourceAuthorityPayloadDigest: string;
      sourceHighWatermark: string;
      successorAuthorityPayloadDigest?: string;
      successorGenesisHighWatermark?: never;
      successorGenesisEvidencePayloadDigest?: never;
    })
  | (AuthorityMigrationHighWatermarkEntryBase & {
      changeKind: "add";
      sourceAuthorityPayloadDigest?: never;
      sourceHighWatermark?: never;
      successorAuthorityPayloadDigest: string;
      successorGenesisHighWatermark: string;
      successorGenesisEvidencePayloadDigest: string;
    });

interface AuthorityMigrationHighWatermarkManifestPayload {
  migrationId: string;
  partition: TenantPartitionKey;
  fenceEpoch: PositiveSafeInteger;
  frozenFencePayloadDigest: string;
  requiredComponentSetPayloadDigest: string;
  sourceRootPayloadDigest: string;
  entries: [
    AuthorityMigrationHighWatermarkEntry,
    ...AuthorityMigrationHighWatermarkEntry[]
  ];
  generatedAt: string;
}

type AuthorityMigrationHighWatermarkManifest =
  ContentAddressedEnvelope<AuthorityMigrationHighWatermarkManifestPayload>;

interface AuthorityMigrationCancellationProofPayload {
  migrationId: string;
  partition: TenantPartitionKey;
  sourceRootPayloadDigest: string;
  frozenOrQuiescedFencePayloadDigest: string;
  cancellationFenceEpoch: PositiveSafeInteger;
  reasonCode: string;
  cancelledAt: string;
}

type AuthorityMigrationCancellationProof =
  SignedArtifactEnvelope<AuthorityMigrationCancellationProofPayload> & {
    scope: "a2ui-partition-authority-migration-cancellation-v1";
  };

interface PartitionControlRootBootstrapContractPayload {
  contractId: string;
  environmentTrustRootId: string;
  currentHeadRef: string;
  transitionJournalRef: string;
  genesisAuthorityKeySetDigest: string;
  migrationFenceAuthorityContractRef: string;
  migrationFenceAuthorityContractPayloadDigest: string;
  currentHeadKey: "tenant_partition";
  consistency: "linearizable";
  update: "compare_and_swap_generation_and_predecessor";
  genesisCreate: "authorized_create_if_absent_once";
  headDeletion: "forbidden";
  genesisReplayAfterEmptyRestore: "reject_from_independent_transition_journal";
  rpoSeconds: 0;
  failureDomain: "independent_from_gateway_and_business_pitr";
  forkPolicy: "fail_closed";
}

type PartitionControlRootBootstrapContract =
  ContentAddressedEnvelope<PartitionControlRootBootstrapContractPayload>;

type PartitionControlRootPayload =
  | (PartitionControlRootBase & {
      updateMode: "genesis";
      generation: 1;
      predecessorPayloadDigest?: never;
    })
  | (PartitionControlRootBase & {
      updateMode: "old_root_cas";
      generation: PositiveIntegerAtLeast2;
      predecessorPayloadDigest: string;
    })
  | (PartitionControlRootBase & {
      updateMode: "authority_migration";
      generation: PositiveIntegerAtLeast2;
      predecessorPayloadDigest: string;
    })
  | (PartitionControlRootBase & {
      updateMode: "dual_controlled_rekey";
      generation: PositiveIntegerAtLeast2;
      predecessorPayloadDigest: string;
    });

type PartitionControlRoot =
  SignedArtifactEnvelope<PartitionControlRootPayload> & {
    scope: "a2ui-partition-control-root-v1";
  };

interface PartitionControlRootRekeyProofPayload {
  controlRootId: string;
  partition: TenantPartitionKey;
  predecessorRootPayloadDigest: string;
  successorRootPayloadDigest: string;
  oldTrustPolicyDigest: string;
  newTrustPolicyDigest: string;
  effectiveAt: string;
}

interface PartitionControlRootRekeyProof
  extends ContentAddressedEnvelope<PartitionControlRootRekeyProofPayload> {
  scope: "a2ui-partition-control-root-rekey-v1";
  issuedAt: string;
  expiresAt: string;
  oldControlSignature: {
    role: "old_root_control";
    algorithm: string;
    signerKeyId: string;
    value: string;
  };
  newControlSignature: {
    role: "new_root_control";
    algorithm: string;
    signerKeyId: string;
    value: string;
  };
}

interface AuthorityMigrationDomainEvidenceBase {
  domain:
    | "deployment_activation"
    | "business_command_activation"
    | "offboarding_fence"
    | "erasure_journal";
  registrationId?: string;
  transferredStateManifestRef: string;
  transferredStateManifestPayloadDigest: string;
  continuityHighWatermark: string;
}

type AuthorityMigrationDomainEvidence =
  | (AuthorityMigrationDomainEvidenceBase & {
      changeKind: "migrate";
      predecessorAuthorityPayloadDigest: string;
      successorAuthorityPayloadDigest: string;
      sourceFinalHeadRef: string;
      sourceFinalHeadPayloadDigest: string;
      successorInitialHeadRef: string;
      successorInitialHeadPayloadDigest: string;
      additionGenesisEvidencePayloadDigest?: never;
      removalTombstonePayloadDigest?: never;
    })
  | (AuthorityMigrationDomainEvidenceBase & {
      changeKind: "add";
      predecessorAuthorityPayloadDigest?: never;
      successorAuthorityPayloadDigest: string;
      sourceFinalHeadRef?: never;
      sourceFinalHeadPayloadDigest?: never;
      successorInitialHeadRef: string;
      successorInitialHeadPayloadDigest: string;
      additionGenesisEvidencePayloadDigest: string;
      removalTombstonePayloadDigest?: never;
    })
  | (AuthorityMigrationDomainEvidenceBase & {
      changeKind: "remove";
      predecessorAuthorityPayloadDigest: string;
      successorAuthorityPayloadDigest?: never;
      sourceFinalHeadRef: string;
      sourceFinalHeadPayloadDigest: string;
      successorInitialHeadRef?: never;
      successorInitialHeadPayloadDigest?: never;
      additionGenesisEvidencePayloadDigest?: never;
      removalTombstonePayloadDigest: string;
    });

interface DetachedAuthorityMigrationSignature {
  algorithm: string;
  signerKeyId: string;
  value: string;
}

interface AuthorityMigrationSignatureSetBase {
  domain:
    | "deployment_activation"
    | "business_command_activation"
    | "offboarding_fence"
    | "erasure_journal";
  registrationId?: string;
}

type AuthorityMigrationDomainSignatureSet =
  | (AuthorityMigrationSignatureSetBase & {
      changeKind: "migrate";
      sourceAuthoritySignature: DetachedAuthorityMigrationSignature & {
        role: "source_authority";
      };
      successorAuthoritySignature: DetachedAuthorityMigrationSignature & {
        role: "successor_authority";
      };
    })
  | (AuthorityMigrationSignatureSetBase & {
      changeKind: "add";
      sourceAuthoritySignature?: never;
      successorAuthoritySignature: DetachedAuthorityMigrationSignature & {
        role: "successor_authority";
      };
    })
  | (AuthorityMigrationSignatureSetBase & {
      changeKind: "remove";
      sourceAuthoritySignature: DetachedAuthorityMigrationSignature & {
        role: "source_authority";
      };
      successorAuthoritySignature?: never;
    });

interface PartitionAuthorityMigrationProofPayload {
  controlRootId: string;
  partition: TenantPartitionKey;
  predecessorRootPayloadDigest: string;
  successorRootPayloadDigest: string;
  migrationId: string;
  migrationFenceEpoch: PositiveSafeInteger;
  quiescedFenceRef: string;
  quiescedFencePayloadDigest: string;
  domains: [AuthorityMigrationDomainEvidence, ...AuthorityMigrationDomainEvidence[]];
  effectiveAt: string;
}

type PartitionAuthorityMigrationProof =
  ContentAddressedEnvelope<PartitionAuthorityMigrationProofPayload> & {
    scope: "a2ui-partition-authority-migration-v1";
    issuedAt: string;
    expiresAt: string;
    authoritySignatureSets: [
      AuthorityMigrationDomainSignatureSet,
      ...AuthorityMigrationDomainSignatureSet[]
    ];
    rootControlSignature: DetachedAuthorityMigrationSignature & {
      role: "root_control";
      domain: "partition_authority_migration";
    };
  };

type PartitionControlRootHeadRecordPayload =
  | {
      partition: TenantPartitionKey;
      controlRootId: string;
      generation: 1;
      transition: "genesis";
      currentRootPayloadDigest: string;
      predecessorRootPayloadDigest?: never;
      rekeyProofPayloadDigest?: never;
      authorityMigrationProofPayloadDigest?: never;
      committedAt: string;
    }
  | {
      partition: TenantPartitionKey;
      controlRootId: string;
      generation: PositiveIntegerAtLeast2;
      transition: "old_root_cas";
      currentRootPayloadDigest: string;
      predecessorRootPayloadDigest: string;
      rekeyProofPayloadDigest?: never;
      authorityMigrationProofPayloadDigest?: never;
      committedAt: string;
    }
  | {
      partition: TenantPartitionKey;
      controlRootId: string;
      generation: PositiveIntegerAtLeast2;
      transition: "authority_migration";
      currentRootPayloadDigest: string;
      predecessorRootPayloadDigest: string;
      authorityMigrationProofPayloadDigest: string;
      rekeyProofPayloadDigest?: never;
      committedAt: string;
    }
  | {
      partition: TenantPartitionKey;
      controlRootId: string;
      generation: PositiveIntegerAtLeast2;
      transition: "dual_controlled_rekey";
      currentRootPayloadDigest: string;
      predecessorRootPayloadDigest: string;
      rekeyProofPayloadDigest: string;
      authorityMigrationProofPayloadDigest?: never;
      committedAt: string;
    };

type PartitionControlRootHeadRecord =
  ContentAddressedEnvelope<PartitionControlRootHeadRecordPayload>;

interface ResolvedScenarioRelease {
  registrationId: string;
  resolvedProjectIntegrationSetRef: string;
  resolvedProjectIntegrationSetPayloadDigest: string;
  resolvedComponentScenarioBindingSetRef: string;
  resolvedComponentScenarioBindingSetPayloadDigest: string;
  releaseManifestRef: string;
  releaseManifestPayloadDigest: string;
  releaseAssurance: "locked_nonproduction" | "signed_production";
  packId: string;
  packVersion: string;
  packArtifactRef: string;
  packArtifactPayloadDigest: string;
  stateMachineRef: string;
  stateMachinePayloadDigest: string;
  stateRenderManifestRef: string;
  stateRenderManifestPayloadDigest: string;
  catalogId: string;
  catalogDigest: string;
  runtimePluginDigest: string;
  catalogRuntimeIdentityRef: string;
  catalogRuntimeIdentityPayloadDigest: string;
  catalogArtifactRef: string;
  catalogArtifactPayloadDigest: string;
  sessionCatalogSelectionRef: string;
  sessionCatalogSelectionPayloadDigest: string;
  normalizedClientCapabilityDeclarationRef: string;
  normalizedClientCapabilityDeclarationDigest: string;
  recipeCatalogPairSetRef: string;
  recipeCatalogPairSetPayloadDigest: string;
  resolverInputPolicyRef: string;
  resolverInputPolicyPayloadDigest: string;
  resolverVersion: string;
  uiPlanSchemaRef: string;
  uiPlanSchemaPayloadDigest: string;
  compositionPolicySetRef: string;
  compositionPolicySetPayloadDigest: string;
  compilerTargetSetRef: string;
  compilerTargetSetPayloadDigest: string;
  selectedCompilerTargetRef: string;
  selectedCompilerTargetPayloadDigest: string;
  expansionTemplateSetRef: string;
  expansionTemplateSetPayloadDigest: string;
  rendererProfileDigest: string;
  compilerArtifactDigest: string;
  actionManifestRef: string;
  actionManifestPayloadDigest: string;
  projectionManifestRef: string;
  projectionManifestPayloadDigest: string;
  policyBundleRef: string;
  policyBundlePayloadDigest: string;
  trustedPromptBundleRef: string;
  trustedPromptBundlePayloadDigest: string;
  toolContractSetRef: string;
  toolContractSetPayloadDigest: string;
  i18nArtifact?: {
    artifactRef: string;
    artifactPayloadDigest: string;
  };
  resolvedPresentationProfileRef: string;
  resolvedPresentationProfilePayloadDigest: string;
  compilerVersion: string;
  commandAdmission: ResolvedCommandAdmission;
  partitionControlRootBootstrapContractPayloadDigest: string;
  partitionControlRootPayloadDigest: string;
  deploymentAdmissionProfilePayloadDigest?: string; // 生产必填；环境签名准入证明
  deploymentAdmissionGeneration?: number; // Session 创建时的审计快照，不代替动态撤销检查
  runtimeVersion: string;
  certifiedRuntimeProfileId: string;
  certifiedRuntimeProfilePayloadDigest: string;
  allowedAgentExecutionProfilePayloadDigests: string[];
}

interface FallbackRouteContract {
  routeId: string;
  contextProjectionSchemaId: string;
  allowedReasonCodes: string[];
  mode: "navigate" | "human_handoff";
  pendingOperationPolicy: "show_status_only" | "block_handoff_until_reconciled";
}
```

`FallbackRouteContract.routeId` 是宿主预注册路由，不是模型或 Pack 提供的任意 URL。`contextProjectionSchemaId` 只允许携带经过服务端验证的非敏感字段；外部命令处于未知结果时，fallback 只能展示对账状态，不能让用户从传统页面再次提交相同业务操作。

### 9.4 Release Manifest 与 Certified Runtime Profile

Release Manifest 是内容寻址的声明式数据，不包含可执行 Compiler、Renderer 或 Adapter 代码。Payload 与证明 Envelope 分离，避免摘要或签名自引用：

```ts
interface ContentAddressedEnvelope<T> {
  payload: T;
  payloadDigest: string;
  canonicalization: "RFC8785-JCS";
  digestAlgorithm: "SHA-256";
}

type SignedControlScope =
  | "a2ui-auth-revocation-v1"
  | "a2ui-bff-delegation-v1"
  | "a2ui-scenario-route-v1"
  | "a2ui-business-api-call-v1"
  | "a2ui-business-command-capability-v1"
  | "a2ui-business-command-activation-v1"
  | "a2ui-command-reconciliation-v1"
  | "a2ui-partition-control-root-v1"
  | "a2ui-partition-control-root-rekey-v1"
  | "a2ui-partition-authority-migration-fence-v1"
  | "a2ui-partition-authority-migration-quiescence-ack-v1"
  | "a2ui-partition-authority-migration-cancellation-v1"
  | "a2ui-deployment-admission-v1"
  | "a2ui-deployment-admission-activation-v1"
  | "a2ui-offboarding-state-v1"
  | "a2ui-offboarding-request-v1"
  | "a2ui-offboarding-command-fence-v1"
  | "a2ui-erasure-tombstone-v1"
  | "a2ui-erasure-receipt-v1"
  | "a2ui-erasure-permanent-fence-projection-v1"
  | "a2ui-erasure-restore-admission-v1"
  | "a2ui-model-projection-sharing-v1"
  | "a2ui-artifact-lifecycle-v1"
  | "a2ui-basic-offline-bundle-v1"
  | "a2ui-offline-release-kit-v1"
  | "a2ui-offline-install-state-v1";

interface SignedArtifactEnvelope<T> extends ContentAddressedEnvelope<T> {
  scope: SignedControlScope;
  issuedAt: string;
  expiresAt: string;
  algorithm: string;
  signerKeyId: string;
  signature: string;
}

interface SignedEphemeralEnvelope<T> extends SignedArtifactEnvelope<T> {
  jti: string;
}

interface RequestBinding {
  method: string;
  normalizedPath: string;
  normalizedQuery: string;
  contentType: string;
  bodyCanonicalization: "RFC8785-JCS" | "raw-bytes";
  bodyDigest: string;
  audience: string;
}

type NonEmptyDigestList = [string, ...string[]];

interface CommandCapabilityConstraintPayload {
  constraintId: string;
  toolId: string;
  toolVersion: string;
  bindingContractDigest: string;
  riskTier: "normal" | "high";
  allowedModes: Array<"native_idempotency" | "host_transactional_proxy">;
  minimumDedupeWindowSeconds: number;
  requiredQueryByCommandId: "bounded_eventual" | "strong";
  maximumQueryStalenessSeconds?: number;
}

type CommandCapabilityConstraint =
  ContentAddressedEnvelope<CommandCapabilityConstraintPayload>;

interface CommandRecoveryConstraintPayload {
  constraintId: string;
  allowedDurabilityModes: Array<
    "zero_loss_command_ledger" | "independent_dispatch_journal"
  >;
  maximumLedgerOrJournalRpoSeconds: 0;
  requiredFencing: "monotonic_recovery_epoch";
  requiredRestoreAdmission: "commands_blocked_until_reconciled";
  maximumRecoveryWindowSeconds: number;
  maximumReconciliationSloSeconds: number;
}

type CommandRecoveryConstraint =
  ContentAddressedEnvelope<CommandRecoveryConstraintPayload>;

interface LinearizableActivationAuthorityContractPayload {
  authorityId: string;
  domain: "deployment_admission" | "business_command" | "offboarding_fence";
  currentHeadRef: string;
  currentHeadKey:
    | "partition_registration"
    | "partition_registration_binding"
    | "partition_offboarding_scope";
  consistency: "linearizable";
  update: "compare_and_swap_generation_and_predecessor";
  generationRollback: "reject";
  forkPolicy: "fail_closed";
  rpoSeconds: 0;
  failureDomain: "independent_from_gateway_process_and_managed_pitr";
  availabilitySloRef: string;
}

type LinearizableActivationAuthorityContract =
  ContentAddressedEnvelope<LinearizableActivationAuthorityContractPayload>;

interface BusinessCommandActivationAuthorityContractPayload
  extends LinearizableActivationAuthorityContractPayload {
  domain: "business_command";
  currentHeadKey: "partition_registration_binding";
}

type BusinessCommandActivationAuthorityContract =
  ContentAddressedEnvelope<BusinessCommandActivationAuthorityContractPayload>;

type ReleaseCommandRequirements =
  | {
      mode: "none";
      capabilityConstraintDigests: [];
      recoveryConstraintDigest?: never;
    }
  | {
      mode: "required";
      capabilityConstraintDigests: NonEmptyDigestList;
      recoveryConstraintDigest: string;
    };

type ResolvedCommandAdmission =
  | {
      mode: "none";
      requiredCapabilityConstraintDigests: [];
      actualCapabilityPayloadDigests: [];
      requiredRecoveryConstraintDigest?: never;
      actualRecoveryPolicyPayloadDigest?: never;
    }
  | {
      mode: "required";
      requiredCapabilityConstraintDigests: NonEmptyDigestList;
      actualCapabilityPayloadDigests: NonEmptyDigestList;
      capabilityResolutions: [
        {
          constraintPayloadDigest: string;
          certificationPayloadDigest: string;
          activationAuthorityPayloadDigest: string;
          resolutionDigest: string;
        },
        ...Array<{
          constraintPayloadDigest: string;
          certificationPayloadDigest: string;
          activationAuthorityPayloadDigest: string;
          resolutionDigest: string;
        }>
      ];
      requiredRecoveryConstraintDigest: string;
      actualRecoveryPolicyPayloadDigest: string;
      recoveryResolutionDigest: string;
    };

interface ReleaseManifestPayload {
  manifestSchemaVersion: "1";
  packArtifactRef: string;
  packArtifactPayloadDigest: string;
  stateMachineRef: string;
  stateMachinePayloadDigest: string;
  stateRenderManifestRef: string;
  stateRenderManifestPayloadDigest: string;
  catalogArtifacts: Array<{
    catalogId: string;
    catalogDigest: string;
    rendererProfileDigest: string;
    runtimePluginDigest: string;
    catalogRuntimeIdentityRef: string;
    catalogRuntimeIdentityPayloadDigest: string;
    catalogArtifactRef: string;
    catalogArtifactPayloadDigest: string;
  }>;
  recipeCatalogPairSetRef: string;
  recipeCatalogPairSetPayloadDigest: string;
  resolverInputPolicyRef: string;
  resolverInputPolicyPayloadDigest: string;
  uiPlanSchemaRef: string;
  uiPlanSchemaPayloadDigest: string;
  compositionPolicySetRef: string;
  compositionPolicySetPayloadDigest: string;
  compilerTargetSetRef: string;
  compilerTargetSetPayloadDigest: string;
  expansionTemplateSetRef: string;
  expansionTemplateSetPayloadDigest: string;
  actionManifestRef: string;
  actionManifestPayloadDigest: string;
  projectionManifestRef: string;
  projectionManifestPayloadDigest: string;
  trustedPromptBundleRef: string;
  trustedPromptBundlePayloadDigest: string;
  policyBundleRef: string;
  policyBundlePayloadDigest: string;
  toolContractSetRef: string;
  toolContractSetPayloadDigest: string;
  commandRequirements: ReleaseCommandRequirements;
  i18nArtifact?: {
    artifactRef: string;
    artifactPayloadDigest: string;
  };
  presentationRequirementRef: string;
  presentationRequirementPayloadDigest: string;
  certifiedRuntimeProfileRef: {
    profileId: string;
    payloadDigest: string;
  };
  allowedAgentExecutionProfilePayloadDigests: string[];
  allowedModelDataPolicyPayloadDigests: string[];
  provenanceRef?: string;
  provenanceDigest?: string;
  sbomRef?: string;
  sbomDigest?: string;
  issuedAt: string;
}

type SignedReleaseManifestPayload = ReleaseManifestPayload & {
  provenanceRef: string;
  provenanceDigest: string;
  sbomRef: string;
  sbomDigest: string;
};

type ReleaseManifestEnvelope =
  | (ContentAddressedEnvelope<ReleaseManifestPayload> & {
      assurance: "locked_nonproduction";
      signature?: never;
    })
  | (ContentAddressedEnvelope<SignedReleaseManifestPayload> & {
      assurance: "signed_production";
      signature: {
        scope: "a2ui-release-manifest-v1";
        algorithm: string;
        signerKeyId: string;
        value: string;
      };
    });

interface CertifiedRuntimeProfilePayload {
  profileId: string;
  specificationRelease: "0.9.1";
  wireVersion: "v0.9";
  protocolProfile: string;
  gatewayArtifactDigest: string;
  compilerArtifactDigest: string;
  compilerVersion: string;
  certifiedCompilerTargets: Array<{
    compilerTargetPayloadDigest: string;
    catalogId: string;
    catalogDigest: string;
    rendererProfileDigest: string;
    runtimePluginDigest: string;
    catalogRuntimeIdentityPayloadDigest: string;
    compilerArtifactDigest: string;
    compilerVersion: string;
  }>;
  certifiedCatalogRuntimes: Array<{
    catalogRuntimeIdentityRef: string;
    catalogRuntimeIdentityPayloadDigest: string;
    catalogId: string;
    catalogDigest: string;
    rendererProfileDigest: string;
    runtimePluginDigest: string;
  }>;
  certifiedHostComponentExtensions: Array<{
    extensionContractRef: string;
    extensionContractPayloadDigest: string;
    rendererAdapterArtifactRef: string;
    rendererAdapterArtifactPayloadDigest: string;
    catalogRuntimeIdentityPayloadDigest: string;
    compilerTargetPayloadDigest: string;
    runtimePluginManifestRef: string;
    runtimePluginManifestPayloadDigest: string;
    conformanceEvidenceRef: string;
    conformanceEvidencePayloadDigest: string;
  }>;
  certifiedPresentationProfiles: Array<{
    rendererProfileDigest: string;
    themeProfileContractPayloadDigest: string;
    localizationProfilePayloadDigest: string;
    satisfiedPresentationRequirementPayloadDigests: [string, ...string[]];
    conformanceEvidencePayloadDigest: string;
  }>;
  webCoreArtifactDigest: string;
  agentAdapterArtifactDigests: string[];
  rendererProfiles: Array<{
    rendererProfileId: string;
    frameworkVersion: string;
    uiLibraryVersion: string;
    runtimePluginDigests: string[]; // 仅 inventory；认证权威为 certifiedCatalogRuntimes 四元组
  }>;
  databaseSchemaVersion: string;
  fixturesDigest: string;
}

type CertifiedRuntimeProfileEnvelope =
  ContentAddressedEnvelope<CertifiedRuntimeProfilePayload>;

interface DeploymentAdmissionProfilePayload {
  profileId: string;
  partition: TenantPartitionKey;
  registrationId: string;
  releaseManifestPayloadDigest: string;
  hostGatewaySessionContractRef: string;
  hostGatewaySessionContractPayloadDigest: string;
  themeProfileContractPayloadDigest: string;
  localizationProfilePayloadDigest: string;
  commandAdmission: ResolvedCommandAdmission;
  partitionControlRootPayloadDigest: string;
  deploymentActivationAuthorityPayloadDigest: string;
  drainPolicyPayloadDigest: string;
  topologyContractDigests: string[];
  journalAndEnumerationContractDigests: string[];
  resolvedServiceIdentityDigests: string[];
  trustPolicyDigest: string;
}

type DeploymentAdmissionProfile =
  SignedArtifactEnvelope<DeploymentAdmissionProfilePayload> & {
    scope: "a2ui-deployment-admission-v1";
  };

interface DeploymentAdmissionActivationBase {
  activationId: string;
  partition: TenantPartitionKey;
  registrationId: string;
  profilePayloadDigest: string;
  drainPolicyPayloadDigest: string;
  effectiveAt: string;
  reasonCode: string;
}

type DeploymentAdmissionActivationPayload =
  | (DeploymentAdmissionActivationBase & {
      status: "active";
      transition: "activate";
      generation: 1;
      predecessorActivationPayloadDigest?: never;
      admitNewSessions: true;
      drainDeadline?: never;
      drainOwner?: never;
    })
  | (DeploymentAdmissionActivationBase & {
      status: "draining";
      transition: "enter_draining";
      generation: PositiveIntegerAtLeast2;
      predecessorActivationPayloadDigest: string;
      admitNewSessions: false;
      drainDeadline: string;
      absoluteDrainDeadline: string;
      drainOwner: string;
      maxPendingAgeSeconds: PositiveSafeInteger;
      extensionCount: 0;
      maxExtensions: NonNegativeSafeInteger;
      previousDrainDeadline?: never;
      extensionApprovedBy?: never;
      extensionReasonCode?: never;
    })
  | (DeploymentAdmissionActivationBase & {
      status: "draining";
      transition: "extend_draining";
      generation: PositiveIntegerAtLeast2;
      predecessorActivationPayloadDigest: string;
      admitNewSessions: false;
      previousDrainDeadline: string;
      drainDeadline: string;
      absoluteDrainDeadline: string;
      drainOwner: string;
      maxPendingAgeSeconds: PositiveSafeInteger;
      extensionCount: PositiveSafeInteger;
      maxExtensions: PositiveSafeInteger;
      extensionApprovedBy: string;
      extensionReasonCode: string;
    })
  | (DeploymentAdmissionActivationBase & {
      status: "revoked";
      transition: "revoke";
      generation: PositiveIntegerAtLeast2;
      predecessorActivationPayloadDigest: string;
      admitNewSessions: false;
      drainDeadline?: never;
      drainOwner: string;
    });

type DeploymentAdmissionActivation =
  SignedArtifactEnvelope<DeploymentAdmissionActivationPayload> & {
    scope: "a2ui-deployment-admission-activation-v1";
  };
```

Release 成员验证禁止“只有 ref、没有 digest”或“只有版本号、没有制品摘要”。Gateway 解析 Manifest 时必须逐项加载并重算 `pack/state-machine/state-render/catalog/catalog-runtime-identity/pair-set/resolver/ui-plan-schema/composition-policy-set/compiler-target-set/expansion-template-set/action-manifest/projection-manifest/prompt/policy/tool/i18n/presentation-requirement` 的 payload digest；声明使用 MessageKey 时 i18n 成员必填。`ResolvedScenarioRelease` 只能复制该已验证集合中的 ref/digest，并记录当前 Session 选中 Catalog 对应的唯一 `ResolvedCatalogRuntimeIdentity + selectedCompilerTarget + ResolvedPresentationProfile`。`ValidatedUiPlan` 与 `ValidatedCompileInput` 的每个制品 ref/digest 必须与 Resolved Release 完全相等；Pair、Selection、Resolved Release、CompileInput 和 Checkpoint 的 Runtime Identity 必须是同一 Release/Certified Runtime Profile 成员，四字段完全相等；Target 必须是同一个 Target Set 成员，且 `catalogId/catalogDigest/rendererProfileDigest/runtimePluginDigest/catalogRuntimeIdentityPayloadDigest/compilerArtifactDigest/compilerVersion/expansionTemplateSetPayloadDigest` 逐字段相等。其 Recipe/Requirement/Projection contract 必须是同一 Target Payload 的唯一成员。Presentation Resolver 必须逐字段验证 `PresentationRequirement → ThemeProfileContract + LocalizationProfile + 可选 i18n artifact + 当前 renderer certifiedPresentationProfile` 的满足关系，且 Certified Profile 明列该 requirement digest；唯一结果写入 ResolvedPresentationProfile 并贯穿 CompileInput/Checkpoint。缺成员、相同 ref 不同 digest、相同版本不同 digest、Catalog/Plugin/Target 映射不唯一、Target 或 Presentation 与 Runtime Profile 不等、Presentation 零解/多解、Template Set 未签入 Release、可选成员只出现 ref 或只出现 digest，均 fail closed。

`ResolvedScenarioRelease` 还必须钉死当前 partition/Registration 验证生成的 `ResolvedProjectIntegrationSet + ResolvedComponentScenarioBindingSet`。两者须与 Resolved Context、Registration、ValidatedUiPlan/CompileInput、Checkpoint 逐字段相等；环境 Binding 或组件 Action 映射发生变化时必须生成新的 Set/Session 证据，不能在既有 Session 内静默漂移。

Catalog capability 的 `origin=host_component_v1` 时，Release Validator 还必须递归加载 Extension payload、当前 Renderer Adapter code artifact、Runtime Plugin Manifest 和 Conformance Evidence，逐项重算摘要，并与 `certifiedHostComponentExtensions`、Catalog Runtime Identity、CompilerTarget、runtimePluginDigest 逐字段相等；Registration 必须同时绑定同一 Extension/ComponentScenarioBinding。Catalog 中出现组件不等于项目获得使用权，任一环缺失都视为该 capability 不存在。

所有 `ContentAddressedEnvelope<T>` 统一使用 `payloadDigest = HEX(SHA-256(UTF8(RFC8785-JCS(payload))))`；digest、算法和 canonicalization 永远在 payload 外，Gateway 必须独立重算，不信任 Registry 声明值。`signed_production` 的签名输入固定为 `UTF8("a2ui-release-manifest-v1") || 0x00 || HEX-DECODE(payloadDigest)`，不包含 Envelope、签名值或自引用 digest；该分支强制提供签名、provenance 和 SBOM。签名算法只能来自 H0 信任策略的允许集合，Manifest 中的算法名称不能自行授权算法；H0 同时冻结密钥用途、有效期、轮换、撤销和降级拒绝规则。`locked_nonproduction` 只允许隔离的 V0 环境，以相同 payload digest 锁定可复现组合，不得进入生产、真实 Trusted 流程或对外发行。

所有跨信任边界、且不属于 Release Manifest 的认证/撤销/环境准入控制消息使用两类统一 Envelope。可被多实例反复验证的 Certification、Activation、Deployment Admission、Reconciliation Identity、Tombstone、Receipt 和幂等 Revocation Event 使用 `SignedArtifactEnvelope<T>`，签名输入为 `UTF8(scope) || 0x00 || UTF8(algorithm) || 0x00 || UTF8(signerKeyId) || 0x00 || HEX-DECODE(payloadDigest) || 0x00 || UTF8(issuedAt) || 0x00 || UTF8(expiresAt)`；它们按内容摘要、状态/代际、有效期和撤销记录重复验证，不消费一次性 nonce。每请求的 BFF delegation 与 Business API call 使用 `SignedEphemeralEnvelope<T>`，在同一输入末尾再加入 `0x00 || UTF8(jti)`，Receiver 以 `scope + signerKeyId + jti` 做一次性重放防护。Revocation Event 以 `eventId + subject + newAuthEpoch` 幂等应用，旧 epoch/同 ID 不同 digest 拒绝。两类 `scope` 都是 domain separator，算法只可来自环境 Trust Policy allowlist，Receiver 必须重算 payload digest 并校验 issuer/key 用途、有效期、撤销状态及 payload 内受众/partition。

`RequestBinding` 的 method 必须大写；path 采用冻结的 RFC 3986 percent-encoding、移除 dot segment，query 按编码后的 name/value 稳定排序，host/scheme 不重复放入 path 而由精确 audience 约束。JSON body 对业务 payload（不含 Authorization Header、控制 Envelope 和 signature 字段）做 RFC8785-JCS 后摘要，非 JSON 对实际传输实体的解码后原始 bytes 摘要；content type/charset 同时绑定。任一 method/path/query/content-type/body/audience 变化都令签名失效。Payload 中若另有业务有效期（如 `certifiedUntil`），Envelope `expiresAt` 不得晚于该有效期；重复时间字段不一致 fail closed，不允许隐式续签。

`PartitionControlRoot` 是候选 Registration、Release 和 Deployment Profile **之上的环境信任锚**。平台部署控制面先钉死 `PartitionControlRootBootstrapContract.payloadDigest`；Bootstrap Registry 再以完整 `TenantPartitionKey` 为唯一 key，在线性一致、RPO=0 且不随 Gateway/业务库 PITR 回退的存储中保存唯一 `PartitionControlRootHeadRecord`。locator、环境 trust root、current-head key 和独立 transition journal 都来自该部署契约，不得由 Registration/Profile/客户端提供。Root 为该 partition 枚举每个 Registration 唯一的 Deployment Activation Authority，并固定全 partition 共用的 Business Command Authority、Offboarding Fence Authority、Erasure Authority 与 Drain Policy；同 partition 的全部 Registration 必须解析到相同 root ID/current digest。Gateway 必须先从部署配置解析 Bootstrap Contract，再从 Registry 解析 Root，才可读取 Registration 或候选 Profile，并把 contract/root digest 写入 `ResolvedExecutionContext`。

候选 `DeploymentAdmissionProfile.partitionControlRootPayloadDigest` 必须等于 Bootstrap 当前 Root，且其 `deploymentActivationAuthorityPayloadDigest` 必须等于 Root 中该 Registration 的唯一成员，`drainPolicyPayloadDigest` 必须等于 Root 的 Drain Policy；`commandAdmission.capabilityResolutions[*].activationAuthorityPayloadDigest` 必须等于 Root 的 Business Command Authority。每次 COMMAND claim/dispatch/Egress、每个新 Run 的准入以及 offboarding 状态迁移都重新读取 Root current head 和相应 Authority current head，Session 钉死的旧 Profile/Root digest只作审计与恢复证据，不能继续授权已被安全收窄的能力。

Root 只能按 `generation + predecessor` CAS 单线更新。Genesis 只允许 Bootstrap Contract 指定的 Authority 对一个从未建立过的 partition key 执行一次原子 `create-if-absent`，必须为 generation 1；transition journal 记录“曾建立”事实且禁止删除，因此即使 current-head 存储被恢复为空也不得重新接受 genesis。常规 `old_root_cas` 必须由旧 root control 授权且 generation 恰好加一，并强制 `controlRootId/trustPolicyDigest`、全部 `deploymentActivationAuthorities`、Business Command/Offboarding/Erasure Authority digest 不变；它只能更新不破坏连续性的策略或元数据，不能绕过信任根换钥或 Authority 迁移。任何 Root Head transition（`old_root_cas`、`dual_controlled_rekey`、`authority_migration`）都必须在 Bootstrap Registry 的同一线性事务中 CAS 前进 Migration Fence Head 的 predecessor/generation，并使 `normal.currentRootPayloadDigest` 精确等于新 Root。非迁移更新保持同一安全 `fenceEpoch` 只前进 Fence generation；迁移才按 frozen/quiesced 协议提升 epoch。Root 与 Fence 任一 CAS 失败均不改变两个 head，从而不会在 Root 更新后留下指向旧 digest 的 normal Fence。

任一 Authority digest 变化必须使用独立 `authority_migration` 分支，且该分支强制 `controlRootId/trustPolicyDigest` 不变；Authority 迁移与信任根 rekey 不得合并为一个 transition，需要时以两个可独立验证的 CAS 顺序执行。Freeze 不是 Proof 内的字符串声明：Bootstrap Contract 在 Root 之上钉死 RPO=0 的 `PartitionAuthorityMigrationFenceAuthorityContract`，其 current head 与 Root head 位于同一线性事务域。迁移开始时 CAS `normal → frozen`并提升 `fenceEpoch`；从此禁止新 Session/COMMAND claim/dispatch/Business API egress/Offboarding 转移/Erasure append/Restore Admission。所有这些边界每次动态查询 current Root + Fence Head，只接受 `status=normal`，并在 `PartitionSensitiveOperationFenceEvidence`及真实 `BusinessApiCallIdentity` 中绑定 root digest + fence epoch；Business API/Egress Fence、Offboarding/Erasure Authority 和 Restore Controller 独立验证 current head，不盲信 Gateway 报告。任何旧 Worker 的 root digest/fence epoch 即使凭证未过期也必须拒绝。

Freeze 后等待所有旧 claim/dispatch/egress lease 终止，并从 Gateway、Command/Egress、Deployment Activation、Offboarding、Erasure Journal 和 Restore Controller 收集签名的 `AuthorityMigrationQuiescenceAck`。证据生成顺序固定为 **Frozen Fence → ACK/ACK Set/High-watermark Manifest → Quiesced Fence → Migration Proof**：每个 ACK、ACK Set 和 High-watermark Manifest 只绑定已存在的 `frozenFencePayloadDigest`，绝不反向引用尚未计算的 quiesced Fence digest；Quiesced Fence 再单向引用完整证据集。每个 ACK 同时绑定 migrationId/fenceEpoch/source Root/domain keys/component/lease 与 accepted-operation high-watermark。Bootstrap 钉死的 Fence Authority Contract 必须引用内容寻址 `RequiredMigrationComponentSet`；规范排序的 `AuthorityMigrationQuiescenceAckSet.requiredComponentSetRef/digest` 只能等于该 Contract 值，ACK component 集必须精确相等。`AuthorityMigrationDomainSnapshotManifest` 列举全部变更 domain 及 `migrate/add/remove`，`AuthorityMigrationHighWatermarkManifest` 将每个 domain 的水位与对应 ACK digest 绑定；`migrate/remove` 强制 source Authority/high-watermark，`add` 禁止 source 字段并强制 successor genesis watermark/evidence。三份内容寻址制品的 migration/partition/frozen fence/required component set/source Root 必须一致，domain 集合必须与 predecessor/successor Root diff 精确相等，才能 CAS `frozen → quiesced`。

随后把 Deployment/Business activation current-head map、Offboarding scope epoch/fence/pending set、Erasure Tombstone Journal/generation/high-watermark 按 domain 完整转移。Proof 强制引用当前 quiesced Fence ref/digest/epoch；其 `domains` 必须规范排序、`domain + registrationId` 唯一，并与 predecessor/successor Root 中发生变化的 Authority 集合精确相等。`changeKind=migrate` 强制新旧 Authority/head 和双签；`add` 只允许 Deployment Registration 成员新增，禁止 source 字段，强制 successor genesis evidence 和 successor 签名；`remove` 同样只允许 Deployment Registration 成员删除，强制 source final head、无未决 Session/command 的 removal tombstone 和 source 签名，旧状态保留期不因成员删除缩短。Business/Offboarding/Erasure 全局 Authority 不允许 add/remove，只允许 migrate。外层 `authoritySignatureSets` 与 domains/changeKind 一一对应，Root control 再对整份 proof 签名。所有签名绑定 role/domain/registrationId/changeKind、algorithm、signerKeyId、proof payload digest 与有效期，签名输入与 rekey 一样使用 scope + role/domain + key metadata + payload digest + validity 的 domain-separated preimage。Bootstrap Registry 仅在验证 manifest 集合与变更集合精确相等、新旧 head/high-watermark 连续后，以一次线性事务同时 CAS successor Root head + migration proof digest + Fence `quiesced → normal(new root digest, same/newer fenceEpoch)`；失败保持 quiesced，不得解除 freeze。若在 Root 切换前取消迁移，只能由 Root control 签发 `AuthorityMigrationCancellationProof`，aborted Fence 分支强制引用其 ref/digest 并 CAS 到 `normal(migration_aborted, old root digest, same/newer fenceEpoch)`；不得回退 fence epoch，且所有边界确认新 normal head 后才恢复操作。Erasure 旧 Journal 必须保留且可由 successor 联合查询，直到完整备份窗口过期并通过恢复演练；不得以一条空 Authority 替代旧擦除记录。

换信任根时先构造**不含 proof digest** 的 successor Root 并计算其 digest，再生成引用 predecessor/successor digest 的独立 `PartitionControlRootRekeyProof`。old/new 签名分别使用 `old_root_control/new_root_control` role domain，签名输入为 `UTF8(scope) || 0x00 || UTF8(role) || 0x00 || UTF8(algorithm) || 0x00 || UTF8(signerKeyId) || 0x00 || HEX-DECODE(proofPayloadDigest) || 0x00 || UTF8(issuedAt) || 0x00 || UTF8(expiresAt)`，并按各自 Trust Policy 的算法 allowlist、key purpose、有效期和撤销规则验证。两个 role 必须使用不同 `signerKeyId`，不因新旧策略密钥集重叠而降级为单控。Bootstrap Registry 只在一次 CAS 中同时提交 successor Root digest 与 proof digest 到 Head Record/transition journal；缺任一项均不改变 head。Profile/Registration 发布不得自行改变任何 Authority digest。旧代际复活、同代不同 digest、并行 head、Bootstrap 不可达或 proof 不完整一律 fail closed；H0 必须覆盖 Root 自身 PITR、空存储 genesis 重放、Authority 迁移中断/回退、旧 Erasure Journal 联合恢复、旧 Profile 复活、跨 Registration Offboarding 和双签 rekey 故障演练。

创建 Session 时 Gateway 先解析并验证当前 `PartitionControlRoot`，再校验 canonical payload digest；H0/生产再从信任根验证签名、provenance、SBOM 和撤销状态。随后加载 payload digest 精确匹配的 Runtime/Agent Profile：每个 Agent Profile 的 `adapterArtifactDigest` 必须属于 Certified Runtime Profile，`modelDataPolicyPayloadDigest` 必须属于 Payload 允许集合，全部 fallback 必须按 payload digest 位于同一允许集合且无环。Pack/Catalog/Prompt/Policy/Tool 引用必须是内容寻址且摘要匹配。可移植 Release 只签“所需 Command 能力约束”而不签含 environment 的具体 Certification；Gateway 在 Session resolve 时验证不可变、环境签名且 Root 成员匹配的 `DeploymentAdmissionProfile`，并从 Root 指定的线性一致 Authority 读取当前 `DeploymentAdmissionActivation`。只有 `status=active && admitNewSessions=true` 且代际、前驱、partition/Registration/Profile 全部匹配时才可创建 Session；同一 Registration 经 CAS 最多一个 activation 可接受新 Session。Gateway 再将 Release 约束与 Profile 中的 Certification/Recovery/Topology/服务身份求交集，把不可变 Root/Profile、Session Catalog Selection、实际能力 digest 和创建时 activation generation 钉入 `ResolvedScenarioRelease`。生产缺少有效 Root/Profile/Activation、成员证据过期或撤销都拒绝新 Session。由此同一 Release digest 可以从 Dev 晋级到 Prod，而不同环境的 Admission 证据不能互相复用。`ResolvedScenarioRelease` 只能由上述已验证交集派生，不能由 Registration 或客户端独立填充同名字段。

Command 约束使用逐字段、可执行的满足关系，不比较“约束 digest 是否等于认证 digest”。对每个 `CommandCapabilityConstraint`，Resolver 必须找到唯一 ACTIVE Certification/Activation，且 tool/version/binding contract/risk tier 精确匹配、认证 mode 位于 allowedModes、去重窗口不小于下限、查询强度满足 `strong > bounded_eventual`，bounded eventual 的最大陈旧度不超过约束；生产 COMMAND 不接受无法按 `businessCommandId` 查询的能力。缺少、歧义或任一字段不满足都 fail closed。实际 `CommandLedgerRecoveryPolicy` 还必须满足 Recovery Constraint 的 durability mode、RPO=0、monotonic fencing、blocked-until-reconciled，并且 recovery window/SLO 不超过上限。正反 Fixture 固定字段偏序、边界值和多候选消歧，不允许 Adapter 自行解释。

Release/Pack 中出现任一 `effect=COMMAND` 的 Action 或 Tool 时，`commandRequirements.mode` 必须为 `required` 且能力列表非空、Recovery Constraint 必填；无 COMMAND 时必须为 `none`，禁止夹带环境能力。生产 `DeploymentAdmissionProfile.commandAdmission` 必须使用同一 mode，并在 required 分支同时提供非空实际 Capability 和 Recovery Policy digest；`ResolvedScenarioRelease.commandAdmission` 只复制已验证的 required/actual 配对。这样 transactional Release 不可能在机器契约上绕过 Command DR。

Activation 状态不写入不可变 Profile。每个 Profile 的 activation 链只能以 `active/activate/generation=1/no predecessor` 建立；其后 `draining/revoked` 分支在 Schema 上强制 predecessor，Authority 验证 generation 恰好加一。合法主线 `active → draining → draining | revoked` 通过单调、签名的 `DeploymentAdmissionActivation` 更新。每条 Activation 的 `drainPolicyPayloadDigest` 必须同时等于当前 Root 与 Profile；首次进入 draining 必须 `admitNewSessions=false`，并冻结 `drainDeadline + absoluteDrainDeadline + maxExtensions + maxPendingAgeSeconds + drainOwner`，其中总时长、单次延期、pending age 和延期次数只能**小于等于**外部 Drain Policy 上限。延期只能走 `extend_draining` CAS，要求 deadline 严格增加但不得超过初始 absolute deadline，`extensionCount` 恰好加一且不超过 Policy/Activation 两个上限，并记录独立审批人与原因。任一边界到达后普通 Run 一律停止，不能继续签发延期；只保留绑定既有命令的受限对账和 Owner 升级。`revoked` 同样禁止新 Session，并按 reason policy 终止受影响 Run/Action、转安全 fallback 或只保留既有命令对账。旧 Session 继续钉死原 Profile digest，不能静默换版本，但每个新 Run 都要读取当前 admission activation，安全撤销不得因 Session 固定旧摘要而失效。

Deployment Activation、Business Command Activation 和 Offboarding Fence 的 current-head 都必须由当前 `PartitionControlRoot` 指定的 `LinearizableActivationAuthorityContract` 管理，并分别使用精确 domain/head key；候选 Profile 只能证明其与 Root 一致，不能充当 Authority 选择来源。Authority 的 current head、generation 与 predecessor RPO=0，不随被管理数据库 PITR 回退；重启、回退、同代分叉或网络分区时 fail closed。H0 必须对 Partition Root 与三个 domain 分别做 CAS 竞争、旧 head/Profile 复活和 Authority 不可用演练，不能只验证业务命令分支。

Scenario Pack 保持纯声明式数据；Compiler、Renderer、Agent Adapter 和 Catalog Runtime Plugin 必须是构建期/部署期预安装的认证代码。

已有 Session 不随 Pack、Catalog、Compiler、Prompt 或 Policy 的部署升级而漂移。每个 Registration 同时最多有一个接收新 Session 的 `ACTIVE` Profile，并可保留若干只服务已绑定旧 Session 的 `DRAINING` Profile；灰度改变的是哪些 Registration/租户开始新 Session，不迁移正在运行的 Session。旧 Profile 在引用 Session drain、Action 幂等/未知结果对账和回滚窗口结束前保持可执行。存在引用时禁止 GC；安全紧急撤销可以终止受影响 Session，但必须给出审计原因和安全 fallback，绝不能静默切到当前版本。

只发布少量命名 Profile，而不是认证任意版本笛卡尔积；V0 每个 Registration 只有一个接收新 Session 的 ACTIVE admission Profile，同时保留所有仍被 Session/对账引用的 DRAINING Profile。H0 再按证据决定是否承诺固定 N/N-1 兼容窗口。

### 9.5 AgentExecutionProfile

```ts
interface AgentExecutionProfilePayload {
  profileId: string;
  adapterArtifactDigest: string;
  providerId: string;
  modelId: string;
  immutableModelRevision?: string;
  parametersDigest: string;
  structuredOutputMode: string;
  executionRegion: string;
  modelDataPolicyPayloadDigest: string;
  providerRetentionPolicyDigest: string;
  fallbackProfilePayloadDigests: string[];
  evalSuiteDigest: string;
  reproducibility: "strict" | "best_effort";
}

type AgentExecutionProfileEnvelope =
  ContentAddressedEnvelope<AgentExecutionProfilePayload>;
```

Release 只允许列入已验证 Manifest Payload 的 Agent Profile digest。每次 Run 记录实际 Adapter、Provider、模型解析结果、参数、区域、fallback 原因和 Profile digest。若供应商只提供可漂移 alias，则必须标记 `best_effort`，不能声称严格可复现；任何 fallback 都重新执行 Model Data Policy，不得跨区域或跨租户策略静默降级。API Key 等密钥由部署 Secret 管理，不进入 Manifest、Prompt 或日志。

### 9.6 ScenarioSession 边界

```ts
interface ScenarioSession {
  partition: TenantPartitionKey;
  scenarioSessionId: string;
  ownerUserId: string;
  agentId: string;
  threadId: string;
  runLaneId: string;
  sessionQuotaLeaseId: string;
  release: ResolvedScenarioRelease;
  orchestrationState: string;
  stateVersion: number;
  commandStatus: "idle" | "pending" | "reconciling";
  activeLogicalOperationKey?: string;
  businessRefs: Array<{
    type: string;
    id: string;
    expectedVersion?: string;
  }>;
  activeSurfaceId?: string;
  expiresAt: string;
}

interface SessionQuotaLease {
  leaseId: string;
  partition: TenantPartitionKey;
  scenarioSessionId: string;
  allocationRefs: [string, ...string[]];
  leaseEpoch: number;
  fencingToken: number;
  status: "active" | "closing" | "released" | "expired";
  acquiredAt: string;
  renewedAt: string;
  expiresAt: string;
}

interface SessionQuotaAllocationBase {
  allocationId: string;
  leaseId: string;
  partition: TenantPartitionKey;
  scenarioSessionId: string;
  quotaScope: QuotaScope;
  scopeKeyDigest: string;
  policyPayloadDigest: string;
  quotaBucketIndex: number;
  sourceQuotaReservationId: string;
  sourceQuotaReservationFencingToken: number;
  allocatedActiveSessions: 1;
  acquiredAt: string;
}

type SessionQuotaAllocation =
  | (SessionQuotaAllocationBase & {
      status: "active";
      releasedAt?: never;
    })
  | (SessionQuotaAllocationBase & {
      status: "released" | "expired";
      releasedAt: string;
    });
```

ScenarioSession 只保存编排检查点、业务对象引用、期望版本和当前 Surface，不复制订单、审批、价格、权限或支付状态。恢复前必须重新读取、授权并对账宿主业务对象；若实际版本与 `expectedVersion` 不一致，进入场景明确的重新计算、冲突或失效路径。

新建 ScenarioSession 时，Session 记录、唯一 live `SessionQuotaLease` 与每个必需配额层的 `SessionQuotaAllocation` 必须在同一强一致准入事务中创建；Session 强制保存 `sessionQuotaLeaseId`，Lease 反向保存相同 `scenarioSessionId`，并以复合外键/唯一约束保证一一对应。Allocation 记录精确 bucket/policy、来源 `QuotaReservation` 与 fencing token，并把其 active-session hold 从 Run Reservation 原子转移到 Session lease，失败不能留下任一孤儿。数据库对 `(partition, scenarioSessionId, status=active)` 和 `(leaseId, quotaScope, scopeKeyDigest)` 建唯一约束；`allocationRefs` 必须与按 leaseId 查询的完整必需 scope 集合精确相等，不允许遗漏或额外项。Run 结算只能释放 concurrent-run/Token/费用持有，不能释放已经转移的 active-session Allocation。续期以当前 lease epoch/fencing token CAS，关闭或到期先转 `closing`，确认没有活跃 publishing Run 后按全部 allocationRefs 一次性释放各层 active-session 占用并转 `released/expired`；重复释放 no-op，旧 epoch 不能续期或释放新 lease。崩溃回收由 Budget Authority 对 Session 存活与 lease fence 联合判断，不得仅凭本地 TTL。

同一 Session 的 `COMMAND` 状态转移使用持久化 Command Log 串行化：同一 `stateVersion` 只能原子领取一个逻辑操作；处于 `pending/reconciling` 时拒绝新的业务写入。READ 可以并行，但其输出必须同时匹配 `scenarioSessionId + stateVersion + platformRunId/attemptId`；交互发布权只认 RunLane 的当前 `SurfacePublicationFence`，ScenarioSession 不重复保存第二份 publisher 权威。迟到结果只能丢弃或作为非交互历史。`TRUSTED_HOST` launch 服从其底层 effect：READ/TRANSITION launch 不进入 Command Log，COMMAND 必须先完成标准命令提交。

### 9.7 场景示例

平台没有内置业务 Scenario Pack。私有 `apps/demo-gateway` 当前只注册订餐流程和业务查询，
`apps/demo-business-api` 提供确定性传统 REST 数据，`apps/react-demo` 只负责 Host/Chatbox/Renderer；
历史业务创建源码不再进入菜单、路由或运行时注册。Demo 不代表生产 Mesh Gateway 或生产 Business
API，接入项目可以定义完全不同的场景。

```text
food-order（Demo only）
├── 菜单 → 定制 → 确认 → 支付
├── menu.list / cart.calculate / order.create
└── EntityCard / ChoiceGroup / QuantityInput / Summary

business-search（Demo only）
├── 条件 → 结果 → 详情
├── user.search / user.getDetail
└── SearchForm / DataTable / DetailView

```

### 9.8 场景选择

产品入口与业务能力选择是两个问题。入口由 `EntrypointHypothesis` 决定用户何时看到/打开 Chatbox；服务端 `EntrypointScenarioBinding` 现在只解析唯一 Registration 与其 Tool/WorkflowGuard/Catalog/Policy allowlist，不再预选固定页面。页面上下文入口可以收窄能力集合；全局入口只有在其 Registration 明确登记候选能力和授权策略时，才允许 Agent 做意图选择。模型永远不能扩大 Registration allowlist。

优先级：

```text
当前 active WorkflowGuard（若有）
> 服务端 EntrypointScenarioBinding 的能力 allowlist
> 已提交 Conversation 上下文
> 确定性意图规则或模型候选
> 询问用户
```

在用户管理菜单内，宿主提交已登记的 `entrypointId`，由 Gateway 解析为允许用户/客户查询 Tool 的 Registration；用户仍从自由对话开始。客户端不能直接声明有权运行某 Tool，模型也不能调用 Registration 外能力。

### 9.9 可选 WorkflowGuard

普通查询、信息展示和低风险表单不要求预先建立完整状态机。存在业务顺序、必填语义、COMMAND 或 Trusted Host 时，唯一 WorkflowGuard 负责：

- 合法状态转换。
- 当前允许的 Action。
- 当前允许自动执行的 READ Tool 和只能由用户 Action 触发的 COMMAND。
- 当前生成 UI 必须包含的语义角色和风险文案。
- 何时必须使用 fixed fallback，而不是继续修复候选。
- 旧 Surface 何时冻结或关闭。

点击型、确定性 Action 默认直接进入 WorkflowGuard/Action Gateway，不需要再次调用模型。没有 WorkflowGuard 时，Conversation Runtime 仍负责 Run、History、Surface 和 Tool/Action allowlist，但不虚构业务状态。

## 10. 第 5 层：AgentRuntimePort 与 Mastra

### 10.1 定位

Mastra 是候选 Agent Adapter，不是默认结论，也不是 Scenario Pack、宿主项目或协议主链的必需依赖。Pilot 前必须以直接 Provider SDK 的薄 Adapter 为基线形成 ADR；只有 Mastra 在真实需要的 Streaming、Tracing、Evals、Tool 或 Interrupt 能力上净降低复杂度，才进入认证。平台不自研完整 Agent 框架，但所有实现都隔离在 `AgentRuntimePort` 后，不能让任何框架私有类型扩散到 Scenario、业务工具或前端。

首期不使用 Mastra Workflow 作为业务权威。存在受保护流程时，Mesh `WorkflowGuard` 是唯一业务顺序控制者；没有受保护流程时由 Conversation Runtime 驱动对话和生成。任何 Agent 框架 Workflow 都只能作为 Adapter 内部执行机制，不能形成第二份状态、恢复或迁移权威。

### 10.2 AgentRuntimePort

```ts
type AgentTask =
  | "classify_intent"
  | "extract_slots"
  | "write_text"
  | "propose_ui_plan";

interface AgentRunControlContext {
  threadId: string;
  platformRunId: string;
  parentRunId?: string;
  attemptId: string;
  expectedStateVersion: number;
  partition: TenantPartitionKey;
  scenarioSessionId: string;
  registrationId: string;
  agentExecutionProfilePayloadDigest: string;
}

interface ModelInputPayloadBase {
  envelopeVersion: "0.1";
  purpose: AgentTask;
  trustedPromptBundlePayloadDigest: string;
  messages: ModelSafeAgentMessage[];
  allowedReadTools: ModelSafeToolDescriptor[];
  outputSchema?: StandardJsonSchema;
  sourceProjectionPayloadDigests: string[];
  modelDataPolicyPayloadDigest: string;
  egressAuthorizationId: string;
  canonicalHistoryHeadRef: string;
  canonicalHistoryHeadPayloadDigest: string;
}

type ModelInputPayload =
  | (ModelInputPayloadBase & {
      resume?: never;
      modelSafeResumeProjectionRef?: never;
      modelSafeResumeProjectionPayloadDigest?: never;
    })
  | (ModelInputPayloadBase & {
      resume: [ModelSafeAgentResumeEntry, ...ModelSafeAgentResumeEntry[]];
      modelSafeResumeProjectionRef: string;
      modelSafeResumeProjectionPayloadDigest: string;
    });

type ModelInputEnvelope = ContentAddressedEnvelope<ModelInputPayload>;

type ModelSafeContent =
  | { type: "text"; text: string; projectionPayloadDigest: string }
  | { type: "json"; schemaId: string; value: unknown; projectionPayloadDigest: string }
  | { type: "attachment_ref"; mediaType: string; opaqueRef: string; projectionPayloadDigest: string };

interface ModelSafeAgentMessage {
  role: "user" | "assistant" | "tool";
  content: ModelSafeContent[];
}

interface TrustedPromptBundlePayload {
  promptBundleId: string;
  promptBundleVersion: string;
  systemInstructions: string[];
  allowedPurposes: AgentTask[];
  sourceScenarioPackPayloadDigest: string;
  containsDynamicBusinessData: false;
}

type TrustedPromptBundle =
  ContentAddressedEnvelope<TrustedPromptBundlePayload>;

interface ModelSafeToolDescriptor {
  toolId: string;
  description: string;
  inputSchema: StandardJsonSchema;
  outputProjectionPolicyPayloadDigest: string;
}

interface AgentRunInput {
  control: AgentRunControlContext;
  modelInput: ModelInputEnvelope;
  abortSignal: AbortSignal;
}

type ModelSafeAgentResumeEntry =
  | {
      interruptId: string;
      status: "resolved";
      payload: unknown;
      sourceNormalizedEntryPayloadDigest: string;
      projectionPolicyPayloadDigest: string;
      projectedPayloadDigest: string;
    }
  | {
      interruptId: string;
      status: "cancelled";
      payload?: never;
      sourceNormalizedEntryPayloadDigest: string;
      projectionPolicyPayloadDigest?: never;
      projectedPayloadDigest?: never;
    };

interface NormalizedResumeEntryBase {
  interruptId: string;
  interruptDescriptorPayloadDigest: string;
}

type NormalizedResumeEntryPayload =
  | (NormalizedResumeEntryBase & {
      status: "resolved";
      responseMode: "required_payload" | "acknowledgement";
      payload: unknown;
      responseSchemaId: string;
      responseSchemaDigest: string;
      canonicalPayloadDigest: string;
    })
  | (NormalizedResumeEntryBase & {
      status: "cancelled";
      responseMode: "required_payload" | "acknowledgement" | "cancel_only";
      cancellationAuthorized: true;
      payload?: never;
      responseSchemaId?: never;
      responseSchemaDigest?: never;
      canonicalPayloadDigest?: never;
    });

type NormalizedResumeEntry =
  ContentAddressedEnvelope<NormalizedResumeEntryPayload>;

interface NormalizedResumeEnvelopePayload {
  partition: TenantPartitionKey;
  threadId: string;
  pendingInterruptSetId: string;
  pendingInterruptSetVersion: number;
  sourcePlatformRunId: string;
  expectedStateVersion: number;
  responses: [
    { entryRef: string; entryPayloadDigest: string },
    ...Array<{ entryRef: string; entryPayloadDigest: string }>
  ];
}

type NormalizedResumeEnvelope =
  ContentAddressedEnvelope<NormalizedResumeEnvelopePayload>;

interface ModelSafeResumeProjectionPayload {
  normalizedResumeEnvelopeRef: string;
  normalizedResumeEnvelopePayloadDigest: string;
  modelDataPolicyPayloadDigest: string;
  responses: [ModelSafeAgentResumeEntry, ...ModelSafeAgentResumeEntry[]];
}

type ModelSafeResumeProjection =
  ContentAddressedEnvelope<ModelSafeResumeProjectionPayload>;

type CancelResult = "accepted" | "already_terminal" | "unsupported";

interface AgentRuntimePort {
  run(input: AgentRunInput): AsyncIterable<QuarantinedAgentEvent>;
  cancel(control: AgentRunControlContext): Promise<CancelResult>;
  capabilities(): AgentCapabilities;
}

type QuarantinedAgentEvent =
  | { type: "provider_chunk"; bytes: Uint8Array }
  | { type: "structured_candidate"; value: unknown }
  | { type: "tool_candidate"; value: unknown }
  | { type: "interrupt_candidate"; value: unknown }
  | { type: "adapter_terminal"; outcome: "success" | "error" | "cancelled" };

interface AgentCapabilities {
  providerStreaming: boolean;
  publicTextStreaming: "buffer_until_accepted";
  toolCalling: boolean;
  structuredOutput: boolean;
  interrupts: boolean;
  durableResume: boolean;
  cancellation: boolean;
}
```

`ModelInputPayload` 携带 Resume 时必须同时携带精确 `ModelSafeResumeProjection` ref/payloadDigest，且 `modelInput.resume` 必须与该 Projection 的 `responses` 深度相等，顺序、源 Normalized Entry digest、policy digest 和 projected payload digest 任一不同都拒绝。`sourceProjectionPayloadDigests[]` 只是额外汇总索引，不能代替这一强类型最后一跳绑定。

完整 `ResolvedExecutionContext`、认证凭证、业务引用和原始消息只存在于 Gateway 控制面，不进入 `AgentRunInput.modelInput`。`AgentRunControlContext` 用于平台路由、审计和取消，不得被 Adapter 序列化到模型 Provider；唯一允许形成 Provider 请求的数据是已经由第 18.3 节 `ModelEgressGateway` 授权的 `ModelInputEnvelope`。

System/developer 指令只能来自当前 Release 允许、摘要匹配的 `TrustedPromptBundle`；业务数据、用户输入、Tool Result、Resume 和错误永远不能获得 system 角色。Prompt 模板不得做未经类型化的字符串插值，动态值必须留在 `ModelSafeAgentMessage` 并携带 Projection digest。Adapter 不能自行增加 system 文本。

`StandardJsonSchema` 是 Adapter-neutral 的输入约束；Adapter 返回的 Structured Output 始终是 `Candidate<T>`，不能因为模型或 SDK 声称已按 Schema 输出就跳过平台独立校验。

### 10.3 平台事件与终态

`AgentRuntimePort` 只能产出 `QuarantinedAgentEvent`，它没有公开 `text.delta/ui.plan/tool` 类型，也不能取得 AG-UI Event Sink。Gateway 内唯一的 `PublicEventPublisher` 在 Output Policy Decision、Tool/Interrupt 校验和 publication fence 全部通过后才构造公开平台事件；类型系统、依赖注入和网络 ACL 必须让 Adapter 无法旁路 publisher。

每个公开平台事件都必须包含 `eventId`、`sequence`、`threadId`、`platformRunId`、`attemptId`、`type` 和 `occurredAt`。平台事件的最小判别集合为：

```text
run.started
text.delta
tool.requested
tool.completed
tool.failed
ui.plan.candidate
interrupt.requested
state.snapshot
messages.snapshot
run.finished        # outcome: success | interrupt
run.error
run.cancellation    # 平台 Custom 事件；不是 RUN_FINISHED.outcome
```

同一 `attemptId` 的公开 `sequence` 由 `PublicEventPublisher` 单调分配，且最终必须映射为一个标准 AG-UI 终态：`RUN_FINISHED` 或 `RUN_ERROR`。取消是内部原因或终态前的可选平台 Custom `run.cancellation` 事件，不是第三种替代终态，也绝不序列化为标准 `RUN_FINISHED.outcome="cancelled"`。正常接受取消后可先发 Custom cancellation evidence，再按认证的 AG-UI 版本发 `RUN_FINISHED`（`outcome` 使用该版本允许的 `success` 或兼容性省略）；取消失败导致执行错误时发 `RUN_ERROR`。`run.finished(outcome=interrupt)` 是旧 Run 的合法终态，不表示它仍在服务器内暂停。客户端停止读取流不等于服务端执行已取消；只有 `cancel()` 返回 `accepted` 且随后收到标准终态，或服务端已进入其他标准终态，才可认为执行结束。

Provider 原始增量与可公开的平台事件是两条通道。Adapter 产出的原始文本 delta、Structured Output 或 Tool Candidate 先写入隔离缓冲，不得直接映射到公开 AG-UI 事件：

```ts
type ModelOutputKind =
  | "text"
  | "structured_candidate"
  | "tool_candidate"
  | "interrupt_candidate";

interface ModelOutputPayloadBase {
  outputVersion: "0.1";
  partition: TenantPartitionKey;
  platformRunId: string;
  attemptId: string;
  agentExecutionProfilePayloadDigest: string;
  modelInputPayloadDigest: string;
  purpose: AgentTask;
  egressReceiptRef: string;
  egressReceiptPayloadDigest: string;
  egressAuthorizationId: string;
  providerRequestDigest: string;
  providerResponseDigest: string;
}

type ModelOutputPayload =
  | (ModelOutputPayloadBase & {
      outputKind: "text";
      content: unknown;
    })
  | (ModelOutputPayloadBase & {
      outputKind:
        | "structured_candidate"
        | "tool_candidate"
        | "interrupt_candidate";
      content: unknown;
    });

type ModelOutputEnvelope = ContentAddressedEnvelope<ModelOutputPayload>;

interface OutputPolicyDecisionBase {
  decisionId: string;
  partition: TenantPartitionKey;
  platformRunId: string;
  attemptId: string;
  modelOutputPayloadDigest: string;
  modelResponseReceiptRef: string;
  modelResponseReceiptPayloadDigest: string;
  outputContentPolicyPayloadDigest: string;
  reasonCodes: string[];
}

type PublicOutputOutcome =
  | {
        outcome: "allow";
        publicContent: {
          ref: string;
          payloadDigest: string;
        };
        redactionEvidenceDigest?: never;
      }
  | {
        outcome: "redact";
        publicContent: {
          ref: string;
          payloadDigest: string;
        };
        redactionEvidenceDigest: string;
      };

type OutputPolicyDecision =
  | (OutputPolicyDecisionBase & {
      outputKind: ModelOutputKind;
      publicationMode: "buffered";
    } & PublicOutputOutcome)
  | (OutputPolicyDecisionBase & {
        outputKind: ModelOutputKind;
        outcome: "reject";
        publicationMode: "buffered";
        publicContent?: never;
        redactionEvidenceDigest?: never;
      });

type OutputPolicyDecisionEnvelope =
  ContentAddressedEnvelope<OutputPolicyDecision>;
```

- Decision 的 `outputKind` 必须精确等于所引用 `ModelOutputEnvelope.payload.outputKind`。T0/V0 的所有文本、Structured UiPlan、Tool 和 Interrupt 候选都必须先完整缓冲，形成含完整 `providerResponseDigest` 的 ModelOutputEnvelope，再生成唯一 buffered Decision，之后才可公开；不公开半个 JSON，也不允许用未来的最终摘要倒签已经发出的文本前缀。
- `interrupt_candidate` 同样必须形成 ModelOutputEnvelope 与 OutputPolicyDecision；模型只能引用当前 Release/Scenario 已预注册的 `interruptDefinitionId + version` 并填写其候选数据，不能定义任意 response Schema、用户文案、工具 ID 或恢复策略。Gateway 以服务器定义重新构造 `InterruptDescriptor`，完成权限/状态/数据投影校验后才可公开；无法匹配的候选拒绝。
- 文本完整缓冲后发布；Provider 仍可向隔离通道流式传输以优化服务端接收，但在流终态、Envelope 和 Decision 完成前不得产生公开 `text.delta`。`allow/redact` 必须同时记录不可变 public content ref+digest；`reject` 禁止 public ref。公开增量文本需要另立 Gate，设计逐 chunk 前向 hash-chain、当时可得的 Chunk Decision、终态封口与跨 chunk 敏感信息证明；本基线明确不承诺。
- 公开事件必须绑定 `OutputPolicyDecisionEnvelope.payloadDigest`、Run/attempt、Agent Profile 和 Model Input digest；被拒绝内容不得进入聊天、历史、日志、Trace、下一轮 Prompt 或 fallback 文案。
- `ModelEgressTransport` 而非 Adapter 拥有 Provider 请求的最终序列化、TrustedPromptBundle 解析和附件解引用；Transport 从授权 Envelope 构造请求并计算 digest，Adapter 无法通过先算摘要、后添加原文绕过边界。

实现可以包括：

```text
AgentRuntimePort
├── DirectProviderAdapter
├── MastraAdapter
├── DeterministicAdapter
├── MockAdapter
└── FutureAgentAdapter
```

### 10.4 Interrupt 与 Resume 身份

AG-UI Resume 是“同一 Thread 的新 Run”，不是在旧 Run 上调用 `resume()`。旧 Run 必须先输出恢复所需的 State/Messages Snapshot，再以 `run.finished(outcome=interrupt)` 结束；客户端随后创建新的 `platformRunId/attemptId`。Gateway 先校验全部原始 Resume，再经 Model Data Policy 投影为 `AgentRunInput.modelInput.resume[]`。

平台必须区分旧 Run、新 Run、内部 attempt、用户待处理项和 Adapter checkpoint：

```ts
interface InterruptDescriptorPayload {
  interruptId: string;
  toolCallId?: string;
  reasonCode: string;
  safeUserMessageKey: string;
  responseMode: "required_payload" | "acknowledgement" | "cancel_only";
  allowCancellation: boolean;
  responseSchema: StandardJsonSchema;
  responseSchemaDigest: string;
  metadataProjectionPayloadDigest?: string;
  expiresAt?: string;
}

type InterruptDescriptor =
  ContentAddressedEnvelope<InterruptDescriptorPayload>;

interface PendingInterruptSetBase {
  partition: TenantPartitionKey;
  pendingInterruptSetId: string;
  setVersion: number;
  threadId: string;
  registrationId: string;
  conversationScopeRef: string;
  conversationScopePayloadDigest: string;
  scenarioSessionId: string;
  sourcePlatformRunId: string;
  sourceAttemptId: string;
  expectedStateVersion: number;
  interrupts: [
    {
      interruptId: string;
      descriptorRef: string;
      descriptorPayloadDigest: string;
    },
    ...Array<{
      interruptId: string;
      descriptorRef: string;
      descriptorPayloadDigest: string;
    }>
  ];
  stateSnapshotRef: string;
  stateSnapshotPayloadDigest: string;
  messagesSnapshotRef: string;
  messagesSnapshotPayloadDigest: string;
  adapterRunId?: string;
  encryptedAdapterCheckpoint?: {
    ref: string;
    payloadDigest: string;
  };
  createdAt: string;
}

type PendingInterruptSet =
  | (PendingInterruptSetBase & {
      status: "open";
      openConversationScopeKeyDigest: string;
      responseSetDigest?: never;
      targetPlatformRunId?: never;
    })
  | (PendingInterruptSetBase & {
      status: "consumed";
      openConversationScopeKeyDigest?: never;
      responseSetDigest: string;
      normalizedResumeEnvelopeRef: string;
      normalizedResumeEnvelopePayloadDigest: string;
      modelSafeResumeProjectionRef: string;
      modelSafeResumeProjectionPayloadDigest: string;
      targetPlatformRunId: string;
      targetRunAdmissionCreationRef: string;
      targetRunAdmissionCreationPayloadDigest: string;
      targetRunEventJournalId: string;
      targetRunInitialHeadPayloadDigest: string;
      consumedAt: string;
    })
  | (PendingInterruptSetBase & {
      status: "expired" | "cancelled";
      openConversationScopeKeyDigest?: never;
      responseSetDigest?: never;
      targetPlatformRunId?: never;
      terminalAt: string;
      terminalReasonCode: string;
    });
```

恢复规则固定为：

1. 新 Run 必须使用相同 `ConversationScope.payloadDigest`、`threadId + registrationId + scenarioSessionId`；`parentRunId` 只表达分支/历史关系，不能代替 Interrupt 关联。
2. `status=open` 的记录必须按 `openConversationScopeKeyDigest = ConversationScope.payloadDigest` 建数据库 partial unique 约束，因此同一 ConversationScope 任一时刻最多一个 open Set，Set 内承载该 scope 的全部 Interrupt。PendingInterruptSet 创建、所有新 Run 的 open Gate、publishing RunAdmission 创建和 consumed CAS 必须持有同一 ConversationScope 串行化锁；不能以“先查询、后提交”两段流程绕过。旧 Run 尝试创建第二个 open Set 必须合并到未公开的同一原子候选，或 fail closed，不得并行发布。Gateway 在任何持久化 RunAdmission 之前读取该唯一 open Set；只要存在，**唯一允许的 RunIngress 是 `kind="resume"`**；TEXT、A2UI ACTION 与 SYNC 都通过不改变状态的拒绝生命周期发 `RUN_STARTED → RUN_ERROR`，但不创建 publishing admission，不能借 UI 点击、切换菜单或异步投影绕过 Interrupt。其他 Registration 的独立 ConversationScope 不受该 Set 阻塞。客户端原始 Resume 数组必须准确覆盖该 Set 全部 Interrupt，且 ID 唯一；部分回答、重复/额外 ID 或遗漏都拒绝。
3. 每个原始 payload 先按对应 `responseSchema` 校验，并执行身份、租户、Session、`expectedStateVersion` 和有效期检查；经 Schema 验证但未经模型数据裁剪的完整语义必须保存为内容寻址 `NormalizedResumeEntry`。`responseMode` 只决定 resolved 时的 payload 要求，`allowCancellation` 与它正交：`required_payload/acknowledgement` 在 Descriptor 明确 `allowCancellation=true` 时也可规范化为无 payload 的 cancelled；`cancel_only` 必须设为 true 且禁止 resolved。取消后 Scenario 进入预注册 abort/cancel 状态并产生标准 Run 终态，不得让 Thread 永久卡在 open Set。排序后的 Entry ref/digest 集合构成 `NormalizedResumeEnvelope`，`responseSetDigest` 仅基于该规范 Envelope，不能基于有损模型投影。然后才按 Model Data Policy 单向派生 `ModelSafeResumeProjection`，并钉死源 Entry digest、投影策略 digest 和派生 payload digest；不同原始响应即使投影相同，也不得视为同一幂等输入。
4. 第一次消费必须在上述 ConversationScope 锁域的同一数据库事务中完成：验证唯一 open Set → 以 `RunAdmissionCreation` 创建目标 publishing RunAdmission → 创建稳定 `RunEventJournalId` 并持久化 `RUN_STARTED` 的 initial head → 写入 Normalized Resume 与 Model-safe Projection ref/digest → CAS Set 为 consumed，只钉死 admission creation ref/digest、journal ID 与 `initialHeadPayloadDigest`。任一步失败全部回滚；事务提交后才向网络投影已持久化的 `RUN_STARTED`。后续事件每个先追加不可变 Event Record 并 CAS head，再发送；唯一终态后另存 `sealedEventLogPayloadDigest`，不回填或改写 consumed Set，不得在消费时预填未来摘要。崩溃后相同规范 digest 从这些引用恢复/重放原 Run，不同 digest 拒绝，不能留下“已消费但无目标 Run”的状态。
5. `encryptedAdapterCheckpoint` 只在服务端可见且 ref/digest 必须成对；若 Adapter 无持久 checkpoint，必须从内容寻址的平台 State/Messages Snapshot 重新构造等价上下文，不能让客户端保存私有 token。
6. 只有 Adapter checkpoint、PendingInterruptSet 和平台快照都支持跨实例存储，并通过断线/换实例 Fixture 时，`durableResume` 才能为 `true`。

`InterruptDescriptor`、State/Messages Snapshot、唯一 PendingInterruptSet 和旧 Run 的 interrupt 终态必须在同一 ConversationScope 锁域的持久化提交中建立内容寻址引用；Interrupt 数组非空且 ID 唯一。恢复时只从不可变 Descriptor/Snapshot/Normalized Resume ref+digest 取得完整 response Schema、规范用户响应、用户安全文案、消息与投影元数据；不能依赖进程内工具定义、仅保存 schema digest 或只保存模型投影。`required_payload` 的 resolved 分支必须在 Normalized Entry 保存经 Schema 验证的完整 payload，`acknowledgement` 保存服务器生成的规范空对象及 Schema digest，`cancel_only` 只允许 cancelled；任一 cancelled 分支都必须以所引用 Descriptor 的 `allowCancellation=true` 作为 `cancellationAuthorized` 证据。模型只取得之后单向派生的 Model-safe Projection。Interrupt UI 的确认/取消按钮必须直接构造标准顶层 Resume，不得先发普通 A2UI Action。

若首个场景不需要 Interrupt，V0 明确关闭该 capability，以取消并重新开始作为降级；不得为展示“框架能力”提前实现持久 Resume。

### 10.5 使用 Mastra 的能力

- Agent：开放意图理解、槽位提取和自然语言文案。
- 模型路由与 Provider 隔离流；T0/V0 对用户公开前完整缓冲。
- 首期只读 Tool Calling 与 Structured Output 候选。
- Tracing、Evals 和调试。
- Agent/工具级 Interrupt 与 Resume，但须通过平台恢复契约。

首期暂不使用：

- Mastra Workflow 作为状态机或业务编排器。
- 多 Agent、Supervisor 或 Agent Network。
- 复杂长期记忆和自主 RAG。
- Agent 自主控制交易、权限、订单、审批和支付流程。
- Mastra Memory 或 Snapshot 作为业务真相。
- Mastra 私有事件直接传给前端。

若未来确有复杂从属计算需求，可另行定义 `WorkflowRuntimePort`。该 Port 只能被 Scenario 状态机调用，不能决定合法 Action、业务状态、授权或事务提交；在出现真实需求和恢复证据前不进入本项目基线。

### 10.6 锁定规避与当前事实边界

1. Mastra 类型不得进入 Scenario Pack、UiPlan、前端 SDK 和业务接口。
2. 业务工具先实现为普通 TypeScript Port，再经 Tool Gateway 包装为 Agent Tool。
3. 业务状态只保存在宿主业务系统；ScenarioSession 只保存编排检查点和业务引用。
4. Structured Output 返回候选，仍经过平台 Schema、Recipe、Action、状态和数据策略校验。
5. Interrupt、Resume、Streaming、Cancel 和 Tool Calling 必须通过同一生产 Endpoint 的契约测试。

当前观察到的 `@ag-ui/mastra` Agent/工具暂停桥可以映射 AG-UI Interrupt 与 Resume，但这不是本项目的兼容认证：特定结构化 Interrupt 路径对 CopilotKit 客户端存在更高最低版本要求，且 Workflow-as-tool 的连续暂停、断线恢复、重复恢复和跨实例恢复没有本项目证据。若 V0 场景启用该能力，必须锁定精确组合并逐项验证，不能按宽泛 peer range 推断兼容。

## 11. 第 6 层：Tool Gateway 与业务系统

### 11.1 业务 Port 优先

业务能力先定义为普通接口：

```ts
interface SearchUsersPort {
  execute(
    input: SearchUsersInput,
    context: BusinessContext
  ): Promise<SearchUsersOutput>;
}
```

业务 Port 只能从 Tool Gateway 进入；Adapter 或模型不能直接调用：

```text
模型 Tool Call 请求
→ Mastra / Future Agent Tool Wrapper
→ ToolGateway.invoke
→ Business Port

Scenario State Machine
→ ToolGateway.invoke
→ Business Port
```

业务函数不得直接依赖 Mastra ExecutionContext。

### 11.2 工具分类与调用契约

```ts
type ToolEffect = "READ" | "COMMAND";
type ToolExecutionBoundary = "STANDARD" | "TRUSTED_SERVICE";

interface BaseToolInvocation {
  toolId: string;
  toolVersion: string;
  context: ResolvedExecutionContext;
  scenarioSessionId: string;
  platformRunId?: string;
  toolCallId: string;
  deadlineAt: string;
  abortSignal: AbortSignal;
  input: unknown;
}

interface CommandReconciliationIdentityBase {
  identityId: string;
  partition: TenantPartitionKey;
  commandSetRef: string;
  allowedBusinessCommandSetDigest: string;
  commandOwnerConstraintDigest: string;
  allowedOperations: Array<"STATUS_QUERY" | "FINALIZE_RESULT" | "PUBLISH_OUTBOX">;
  allowedBusinessCommandCapabilityPayloadDigests: string[];
  serviceIdentityDigest: string;
  recoveryEpoch: number;
  credentialRef: string;
  revocationAuthorityDigest: string;
}

type CommandReconciliationIdentityPayload =
  | (CommandReconciliationIdentityBase & {
      mode: "active";
    })
  | (CommandReconciliationIdentityBase & {
      mode: "disaster_recovery";
      recoveryPolicyPayloadDigest: string;
      enumerationSnapshotDigest: string;
    })
  | (CommandReconciliationIdentityBase & {
      mode: "offboarding";
      offboardingRequestId: string;
      offboardingScopeDigest: string;
      commandScopeEpoch: number;
      allowedPendingCommandSetDigest: string;
    });

type CommandReconciliationIdentity =
  SignedArtifactEnvelope<CommandReconciliationIdentityPayload> & {
    scope: "a2ui-command-reconciliation-v1";
  };

type BusinessApiCallPrincipal =
  | {
      mode: "user_obo";
      actingSubject: string;
      authEpoch: number;
      membershipVersion: string;
    }
  | {
      mode: "command_reconciliation";
      reconciliationIdentityId: string;
      reconciliationIdentityDigest: string;
      businessCommandId: string;
    };

interface BusinessApiCallIdentityBase {
  workloadIdentityId: string;
  credentialVersion: string;
  issuer: string;
  audience: string;
  partitionDigest: string;
  principal: BusinessApiCallPrincipal;
  registrationId: string;
  businessPortContractRef: string;
  businessPortContractPayloadDigest: string;
  businessPortBindingRef: string;
  businessPortBindingPayloadDigest: string;
  toolId: string;
  toolVersion: string;
  toolCallId: string;
  requestBinding: RequestBinding;
  partitionControlRootPayloadDigest: string;
  authorityMigrationFenceEpoch: PositiveSafeInteger;
  sensitiveOperationFenceEvidencePayloadDigest: string;
  recoveryEpoch: number;
  commandScopeEpoch: number;
}

type BusinessApiCallExecutionBinding =
  | {
      effect: "READ";
      resolvedProjectIntegrationSetPayloadDigest: string;
      assemblyContractPayloadDigest: string;
      requirementId: string;
      platformRunId: string;
      businessCommandId?: never;
    }
  | {
      effect: "COMMAND";
      businessCommandId: string;
      platformRunId?: string;
      resolvedProjectIntegrationSetPayloadDigest?: never;
      assemblyContractPayloadDigest?: never;
      requirementId?: never;
    };

type BusinessApiCallIdentityPayload =
  BusinessApiCallIdentityBase & BusinessApiCallExecutionBinding;

type BusinessApiCallIdentity =
  SignedEphemeralEnvelope<BusinessApiCallIdentityPayload> & {
    scope: "a2ui-business-api-call-v1";
  };

interface ReadToolInvocation extends BaseToolInvocation {
  effect: "READ";
  executionBoundary: ToolExecutionBoundary;
  resolvedProjectIntegrationSetRef: string;
  resolvedProjectIntegrationSetPayloadDigest: string;
  assemblyContractRef: string;
  assemblyContractPayloadDigest: string;
  requirementId: string;
  assemblyAttemptId: string;
  businessPortContractRef: string;
  businessPortContractPayloadDigest: string;
  businessPortBindingRef: string;
  businessPortBindingPayloadDigest: string;
  normalizedInputDigest: string;
  inputSchemaPayloadDigest: string;
  outputSchemaPayloadDigest: string;
  requestProjectionPayloadDigest: string;
  responseProjectionPayloadDigest: string;
  consumedSnapshotToken?: {
    producerRequirementId: string;
    token: { ref: string; payloadDigest: string };
    tokenSchemaPayloadDigest: string;
  };
}

interface CommandToolInvocation extends BaseToolInvocation {
  effect: "COMMAND";
  executionBoundary: ToolExecutionBoundary;
  logicalOperationKey: string;
  businessCommandId: string;
  expectedBusinessVersion?: string;
}

type ReadSourcePosition =
  | { mode: "revision"; sourceRevision: string }
  | { mode: "snapshot_token"; snapshotToken: { ref: string; payloadDigest: string } }
  | { mode: "observed_only"; observedAt: string };

type ReadCacheEvidence =
  | { mode: "not_used" }
  | {
      mode: "subject_private_revalidated";
      cacheKeyDigest: string;
      reauthorizedAt: string;
      storedAt: string;
      expiresAt: string;
    };

interface ReadExecutionReceiptBase {
  receiptVersion: "1";
  resolvedProjectIntegrationSet: { ref: string; payloadDigest: string };
  assemblyContract: { ref: string; payloadDigest: string };
  requirementId: string;
  businessPortContract: { ref: string; payloadDigest: string };
  businessPortBinding: { ref: string; payloadDigest: string };
  platformRunId: string;
  assemblyAttemptId: string;
  toolCallId: string;
  normalizedInputDigest: string;
  subjectAuthorizationScopePayloadDigest: string;
  inputSchemaPayloadDigest: string;
  outputSchemaPayloadDigest: string;
  requestProjectionPayloadDigest: string;
  responseProjectionPayloadDigest: string;
  consumedSnapshotToken?: {
    producerRequirementId: string;
    token: { ref: string; payloadDigest: string };
    tokenSchemaPayloadDigest: string;
  };
  startedAt: string;
  completedAt: string;
}

type ReadExecutionReceiptPayload = ReadExecutionReceiptBase & (
  | {
      status: "success";
      businessResult: { ref: string; payloadDigest: string };
      sourcePosition: ReadSourcePosition;
      cacheEvidence: ReadCacheEvidence;
      expiresAt: string;
    }
  | { status: "denied"; code: string; businessResult?: never; sourcePosition?: never; cacheEvidence?: never; expiresAt?: never }
  | { status: "business_error"; code: string; retryable: boolean; businessResult?: never; sourcePosition?: never; cacheEvidence?: never; expiresAt?: never }
  | { status: "timeout" | "cancelled"; businessResult?: never; sourcePosition?: never; cacheEvidence?: never; expiresAt?: never }
);

type ReadExecutionReceipt =
  ContentAddressedEnvelope<ReadExecutionReceiptPayload>;

type SourceRevisionEntry =
  | {
      requirementId: string;
      status: "success";
      readExecutionReceiptRef: string;
      readExecutionReceiptPayloadDigest: string;
      sourcePosition: ReadSourcePosition;
    }
  | {
      requirementId: string;
      status: "typed_absence";
      readExecutionReceiptRef: string;
      readExecutionReceiptPayloadDigest: string;
      typedAbsenceRef: string;
      typedAbsencePayloadDigest: string;
    };

interface SourceRevisionSetManifestPayload {
  manifestVersion: "1";
  resolvedProjectIntegrationSetRef: string;
  resolvedProjectIntegrationSetPayloadDigest: string;
  assemblyContractRef: string;
  assemblyContractPayloadDigest: string;
  platformRunId: string;
  assemblyAttemptId: string;
  entries: SourceRevisionEntry[];
}

type SourceRevisionSetManifest =
  ContentAddressedEnvelope<SourceRevisionSetManifestPayload>;

type CommandToolResult =
  | { status: "success"; businessResultRef: string }
  | { status: "denied"; code: string }
  | { status: "business_error"; code: string; retryable: boolean }
  | { status: "accepted_pending"; reconciliationRef: string }
  | { status: "unknown_outcome"; reconciliationRef: string };

interface ToolGateway {
  invokeReadForAssembly(
    invocation: ReadToolInvocation
  ): Promise<ReadExecutionReceipt>;
  invokeReadForAgent(
    invocation: ReadToolInvocation
  ): Promise<ReadExecutionReceipt>;
  invokeCommand(invocation: CommandToolInvocation): Promise<CommandToolResult>;
}

interface ViewDataAssembler {
  execute(
    assemblyContractRef: string,
    assemblyContractPayloadDigest: string,
    trustedInputRef: string,
    trustedInputPayloadDigest: string,
    context: ResolvedExecutionContext
  ): Promise<ViewDataEnvelope<unknown>>;
}
```

- `READ`：查询或解释型能力；模型首期只允许看到当前阶段白名单、且执行边界允许模型使用的此类工具。
- `COMMAND`：创建订单、提交审批、退款或创建支付会话等业务写入；只能由 Scenario 状态机或 Action Gateway 发起，必须带服务端逻辑操作键、稳定业务命令 ID 和期望业务版本。
- `TRUSTED_SERVICE`：文件签名、外部身份核验、支付服务等受信远程边界；它与 READ/COMMAND 正交，只能由可信服务端路径发起，不向模型暴露。只读文件预览可以是 `READ + TRUSTED_SERVICE`，支付会话创建是 `COMMAND + TRUSTED_SERVICE`。

Scenario 与 Agent 使用不同读取接口：Scenario 的 `ViewDataAssembler` 按内容寻址 READ DAG 调用 `invokeReadForAssembly`，验证并封口多个 `ReadExecutionReceipt` 后才生成 ViewData；Agent 只能通过独立接口得到经过 Model Data Policy 裁剪的 `ModelDataProjection`。禁止用一个同时包含两者的返回对象，降低完整 ViewData 被误传给模型的风险。单 READ 场景仍建模为单节点 Assembly，不保留“一个 Tool 直接返回最终 ViewData”的旁路。

READ 的 `timeout/cancelled` 表示读取没有产生可用结果；COMMAND 不论执行边界，一旦可能已经发往外部系统，本地超时、AbortSignal 或客户端取消只表示“不再等待”，必须映射为 `accepted_pending/unknown_outcome` 并按同一 `logicalOperationKey/businessCommandId` 对账，不能生成新键重试。只有在确认命令尚未 dispatch 前，才可安全返回业务未执行。

### 11.3 Tool Gateway 职责

- 认证上下文解析。
- Tenant、Project、Environment 隔离。
- 场景工具白名单。
- 输入输出 Schema 验证。
- 业务授权和字段级投影。
- 超时、取消、重试和错误标准化。
- 幂等和审计。
- 模型可见数据裁剪。

### 11.3.1 Business Integration 与 ViewData Assembly

项目接口如何接入、多个查询如何组合以及业务组件如何安装，统一由 [Project Integration Contract v1](project-integration-v1.md) 约束。可移植 `BusinessPortContract` 只声明 Port 的 effect、Schema、授权、数据、错误、资源和 READ/COMMAND 语义；环境 `BusinessPortBinding` 才解析 `service-registry://` endpoint 与 `secret://` credential。默认使用版本化远程 BFF，进程内实现只允许平台构建并进入 Certified Runtime Profile，普通项目不能上传代码。

多个独立查询由 `GatewayReadAssemblyContract` 表达为有界 READ DAG：节点依赖、必需/可选、超时、重试、主体私有缓存、共享 snapshot token、结果槽位和纯 Projection 全部冻结。节点策略只能收窄 Port capability：timeout/maxAttempts/maxAge 不得超过 Port，`no_store` 不得升级为缓存。主体私有 cache key 至少覆盖 partition/registration/subject authorization scope+authEpoch+membershipVersion/ResolvedProjectIntegrationSet/Port/Binding/normalized input/policy+schema+source version，命中仍重新授权。`timeoutMs` 是单 attempt 上限；重试必须同时落在节点/Assembly 绝对 deadline 内，预算不足不再启动。项目特有 Join、一致性快照、内部大量 fan-out 或联合授权则由项目 BFF 对外暴露为一个聚合 READ Port。组件无论需要几个接口都只消费最终 ViewData，不知道接口、调用顺序、凭证或缓存。

Assembly 只能编排 `effect=READ`。任何业务写入都必须由一个用户授权 Action 映射到一个可查询、幂等的业务 COMMAND；业务系统可在该边界内部执行事务或 Saga，Gateway/组件不得隐藏多 COMMAND fan-out。每个 READ 先产生内容寻址 Receipt，精确绑定 Integration Set、Assembly requirement、Port/环境 Binding、input/toolCall/Run/attempt、授权与 request/response Projection；同 Schema 的另一来源不可替换。snapshot token 通过专门输入源传递，consumer Receipt 必须绑定 producer token ref/digest/schema。Gateway Evidence 的 outcomes 与 requirements 必须 requirementId 唯一且精确同集合；required 非 success 不得产生正常 ViewData，optional 失败必须成为目标 Schema 可识别的 typed absence。Project BFF 分支使用 Contract 固定的 aggregateRequirementId/resultSlot。每轮 Assembly 先封口 `ViewDataAssemblyEvidence`，记录 Session/State/Run、授权摘要、每节点 Receipt、快照一致性、内容寻址 source revision set、deadline、Projection 和有效期；最终 ViewData 单向引用 Evidence，禁止摘要环与迟到结果覆盖新 stateVersion。

结构 Schema 只能关闭字段级非法状态；唯一 ref/digest、DAG 无环、`dependsOn` 与 `read_output` 等价、Port effect、cache dominance、snapshot token identity、outcome exact-set、expiry chain、Slot/Action 映射和 Release/Profile membership 由内容寻址 `ProjectIntegrationSemanticValidatorProfile` 交叉校验。任何静态失败都发生在读取 endpoint、加载 Adapter 或发起网络前；运行结果证据失败发生在生成 ViewData/Checkpoint 前。

### 11.3.2 Gateway 到 Business API 的调用身份

`credentialRef` 只是 Secret 位置，不构成调用认证。每个远程 Business Port 必须冻结服务到服务契约：Gateway 使用可轮换的工作负载身份向精确 audience 获取短期凭证，并携带签名的 `BusinessApiCallIdentity`。业务 API 必须独立验证 envelope scope、issuer/audience、工作负载身份、partition、Principal 分支、Registration/Tool 版本、完整 RequestBinding、时间窗、一次性 jti 和 `recoveryEpoch`；授权仍由业务 API 按当前主体或既有命令事实重算，不能只相信 Gateway 传入 roles。READ 分支必须携带并逐字段匹配当前 `ResolvedProjectIntegrationSet + Assembly + requirement + platformRunId + Port/Binding + toolCallId + request body digest`，COMMAND 分支必须携带稳定 `businessCommandId`；两种分支互斥，不能用一份缺少 Assembly 来源的通用身份调用 READ Port。

READ 和尚未 dispatch 的新 COMMAND 只能使用 `user_obo`，禁止平台服务账号扩大用户权限。命令一经 dispatch，其 unknown outcome、普通 ACTIVE 状态查询、用户凭证过期后的收尾、灾备恢复和第 15.5 节 DRAINING 对账都使用 `CommandReconciliationIdentity`；该身份必须绑定一个不可变既有 `businessCommandId` 集合、owner 约束、Capability digest、recovery epoch 和 `query/finalize/outbox` 操作集。ACTIVE、DR、offboarding 三个分支分别增加所需证据，任何分支都不得创建新业务操作、调用模型或读取集合外业务数据。业务 API 必须从服务端权威集合验证当前 command membership，不能只信调用方提交的 digest。凭证轮换允许短期双验证但只有一个签发版本；旧 key、重放 jti、错误 audience、过期 identity、命令 owner/集合不匹配或服务身份与第 11.5 节认证不一致全部拒绝。调用身份和业务 payload 分开记录摘要，敏感 bearer/signature 不进入普通日志。

### 11.4 业务系统职责

- 用户、部门、订单、审批、报表等真实数据。
- 价格、库存、优惠和可选项。
- 最终权限与数据库事务。
- 支付、退款和 Webhook。
- 业务对象版本和审计。

模型不得生成可信价格、库存、权限、审批结果和支付状态。

### 11.5 BusinessCommandCapabilityCertification

远程业务 API 不能因为 Gateway 有 Inbox 就被假定具备业务幂等。每个可能向外部系统产生副作用的 `COMMAND` Binding（无论 STANDARD 或 TRUSTED_SERVICE）在安装时必须提供内容寻址认证：

```ts
type CommandSafetyCapability =
  | {
      mode: "native_idempotency";
      dedupeWindowSeconds: number;
      queryByCommandId: "strong" | "bounded_eventual";
      queryMaxStalenessSeconds?: number;
    }
  | {
      mode: "host_transactional_proxy";
      proxyContractDigest: string;
      atomicityEvidenceRef: string;
      dedupeWindowSeconds: number;
      queryByCommandId: "strong" | "bounded_eventual";
    };

interface BusinessCommandCapabilityPayload {
  certificationId: string;
  partition: TenantPartitionKey;
  bindingId: string;
  toolId: string;
  toolVersion: string;
  serviceIdentityDigest: string;
  endpointAudience: string;
  contractDigest: string;
  riskTier: "normal" | "high";
  acceptsBusinessCommandId: true;
  capability: CommandSafetyCapability;
  fixtureSuiteDigest: string;
  evidenceRef: string;
  evidenceDigest: string;
  certifiedAt: string;
  certifiedUntil: string;
}

type BusinessCommandCapabilityCertification =
  | (ContentAddressedEnvelope<BusinessCommandCapabilityPayload> & {
      assurance: "fixture_only_nonproduction";
      signature?: never;
    })
  | (SignedArtifactEnvelope<BusinessCommandCapabilityPayload> & {
      assurance: "signed_production";
      scope: "a2ui-business-command-capability-v1";
    });

interface BusinessCommandCapabilityActivationBase {
  activationId: string;
  partition: TenantPartitionKey;
  registrationId: string;
  bindingId: string;
  certificationPayloadDigest: string;
  resolvedServiceIdentityDigest: string;
  lastChallengeEvidenceDigest: string;
  lastVerifiedAt: string;
  effectiveAt: string;
}

type BusinessCommandCapabilityActivationPayload =
  | (BusinessCommandCapabilityActivationBase & {
      status: "active";
      generation: 1;
      predecessorActivationPayloadDigest?: never;
    })
  | (BusinessCommandCapabilityActivationBase & {
      status: "active" | "degraded" | "revoked" | "expired";
      generation: PositiveIntegerAtLeast2;
      predecessorActivationPayloadDigest: string;
    });

type BusinessCommandCapabilityActivation =
  SignedArtifactEnvelope<BusinessCommandCapabilityActivationPayload> & {
    scope: "a2ui-business-command-activation-v1";
  };
```

- 去重窗口必须覆盖 Gateway 重试、对账、灾备恢复和 Action 幂等记录窗口；高风险命令必须能按 `businessCommandId` 查询最终状态。
- `host_transactional_proxy` 的幂等记录必须与业务写入位于宿主同一数据库事务。Gateway 外围 Redis、缓存、队列或锁不能代替该能力。
- 内容摘要只证明内容没有变化，不证明签发者可信。非生产只能使用 `fixture_only_nonproduction`；生产必须验证批准的 Business API Capability 信任根、签名 scope、partition/环境、binding、tool/contract、endpoint audience、service identity、证据 digest 和有效期。可移植签名 Release 只声明能力约束 digest；环境 Profile 绑定不可变 Certification 和 Activation Authority，而不是把某个可变 activation digest 永久写进 Session。Session 创建时的 activation generation 仅作审计快照，不改变跨环境晋级的 Release digest。
- 激活或 endpoint/service identity/tool version 变化时必须执行真实 challenge Fixture，并按 `BusinessCommandActivationAuthorityContract` 由线性一致 current-head Registry CAS 发布严格状态联合的 `BusinessCommandCapabilityActivation`。仅初始 ACTIVE 为 generation 1 且禁止 predecessor；所有后继状态（包括再次 active）必须为 generation+1 并强制 predecessor 等于 current head。每次领取或 dispatch **新** COMMAND 都必须动态读取当前 head，验证 certification、service identity、challenge、有效期和 `status=active`；不得只依赖 Session 创建时的旧 activation。并发不同后继、代际回退、Registry 回滚/分区或同代不同 digest一律 fail closed。静态签名不能代替运行时能力验证；H0 对 Authority 重启、回滚和网络分区做故障演练。
- 不满足条件、认证过期或激活降级时，Registration 拒绝新的 COMMAND Binding，只保留 READ 或传统页面 fallback；已有 pending/reconciling 操作使用第 15.5 节受限对账身份继续处理。`READ + TRUSTED_SERVICE` 由其受信服务认证，不错误要求业务命令能力认证。
- 不同项目的 Business API 必须分别认证，不能继承另一个项目的结论。

## 12. Prompt 与组件库适配

### 12.1 核心机制

Prompt 不适配 Ant Design、Element Plus 或未来其他组件库。新主线 Prompt 只理解当前 Conversation 被授权的 Tool/Action、语义 Catalog capability、Binding/数据摘要、可选 WorkflowGuard 要求和生成预算。客户端能力与已认证 Catalog Runtime 必须先求解出当前可用的语义 capability 集合；模型只能从该集合提出 `GenerativeUiPlanCandidate`，再由服务端 Validator/Normalizer 和确定性 Compiler 绑定实际 Catalog Target 并生成 A2UI。`fixed_fallback` 才向模型或规则层暴露内容寻址 Recipe。

```text
Conversation Capability Allowlist + Client Capabilities + Certified Catalogs
→ Catalog Runtime Resolver（求解可用语义 capability）
→ Prompt Assembler 注入 Tool/Action/Workflow/semantic UI 契约
→ 模型生成 GenerativeUiPlanCandidate
→ Validator / Normalizer 注入权威并拒绝越界候选
→ 服务端生成 ValidatedGenerativeUiPlan
→ 服务端绑定实际 UI Data Projection 生成 ValidatedGenerativeCompileInput
→ A2UI Compiler
→ Renderer Adapter
```

因此，“一份 Prompt 适配所有组件库”的准确含义不是 Prompt 能认识所有组件库，而是 Prompt 永远不认识组件库。跨库适配由 `Conversation/Client 能力 → 可用语义 Catalog → GenerativeUiPlanCandidate → 服务端验证/规范化 → CompileInput → Compiler → Renderer Adapter` 这条确定性链路保证。不存在满足所需语义的 Catalog Runtime 时直接 fallback；不能向模型暴露当前 Renderer 无法完成的 capability。

### 12.2 Prompt 动态组成

```text
全局安全规则
+ 当前 Conversation Capability Manifest
+ 当前允许的 READ Tool 与参数 Schema
+ 当前允许的语义 Catalog capability、Binding/DataPath 和生成预算
+ 当前允许的 Action
+ 当前 WorkflowGuard 状态、必备语义与允许转换（如已激活）
+ 当前设备、语言和时区
+ 当前阶段正例与反例
```

不得把完整 Catalog、Renderer Inventory 或组件库文档注入模型。Conversation Capability Manifest 声明 Tool、Action、Workflow 和语义 UI 上限，Gateway 只注入当前 Turn 可选择的最小契约。

“Prompt 动态组成”不表示把业务数据字符串拼入 system 指令。全局规则与 Scenario 契约来自 Release 允许的 `TrustedPromptBundle`；状态、用户内容、ViewData Projection 和 Tool Result 只能进入声明 Schema 的 typed data slot/ModelSafeAgentMessage，并保留不可信数据身份。

### 12.3 fixed_fallback Recipe 说明示例（兼容）

```text
SearchResultsRecipe

用途：展示结构化查询结果并允许查看单条详情。

允许 slot：
- resultBody：table | compactList
- emptyState：standard | guided

允许 variant：
- density：comfortable | compact
- pagination：true | false

允许 Binding：
- rows → /results/items
- total → /results/total

允许 Action：
- open_detail
- change_page

限制：
- 只能选择以上枚举值和路径。
- 不得增加列、组件、Action 或数据路径。
- 不得出现 AntD、Element Plus、React、Vue 或原生属性。
```

### 12.4 强制 Prompt 规则

- 只输出符合平台 UiPlan Schema 的对象。
- 只能使用注入的 Recipe、slot、variant、Action、路径和 READ 工具。
- 业务值引用 ViewData 路径，不复制或计算业务事实。
- 不输出 Markdown、HTML、CSS、JavaScript或组件库名称。
- 缺少数据时使用规定的空态、错误态或请求工具，不得猜测。
- 支付阶段不得生成银行卡、密码、验证码等输入。
- 模型纠错次数有上限；失败后使用固定模板或文本降级。

### 12.5 新增组件库

新增组件库不重写 Prompt 和 Scenario Pack，而是新增 Renderer Adapter、主题 Token 映射、交互绑定和 Conformance Fixtures。只有通过契约测试后才能声明支持现有 Catalog。

新增语义组件需要定义 Schema、Binding、Action、所有受支持 Renderer 的实现、Compiler/Recipe 支持与 Conformance Fixtures；否则标记为非 Portable 并明确降级。只有 Recipe 的选择空间发生变化时才更新 Prompt 片段，增加新的底层组件库不修改业务 Prompt。

## 13. 两个独立决策：生成类型与展示目标

### 13.1 生成类型

| 类型 | 用途 |
|---|---|
| `TEXT` | 简单解释和无操作结果 |
| `FIXED_UI` | 支付、审批确认、风险操作等固定模板 |
| `RECIPE_UI` | 查询列表、表单、多步骤受控组合 |
| `TRUSTED_COMPONENT` | 支付、地图、文件等受信宿主组件 |

推荐默认使用 `RECIPE_UI`。模型可以在 Recipe 已声明的有限 slot/variant 中提出候选，但首期不存在任意组件组合或自由生成 UI 类型；后续只有真实场景证明 Recipe 不足时，才另立协议评审是否扩展。

### 13.2 展示目标

| 目标 | 用途 |
|---|---|
| `INLINE` | Chatbox 中轻量或短流程结果 |
| `WORKSPACE` | 表格、编辑、多步骤、长期草稿 |
| `FULLSCREEN` | 移动端复杂任务 |

生成类型与展示目标正交。例如复杂报表可以是 `RECIPE_UI + WORKSPACE`，支付可以是 `TRUSTED_COMPONENT + INLINE/FULLSCREEN`。

可信能力与展示目标同样正交。V0 只启用 `INLINE`；若真实场景需要受信流程，才通过独立 `TrustedExecutionHost` 在 Inline 容器内启动。`WORKSPACE` 与通用 `FULLSCREEN` 只保留概念边界，不计入首个价值闭环的实现范围。

### 13.3 Presentation Decision

```ts
interface PresentationDecision {
  target: "inline" | "workspace" | "fullscreen";
  persistence: "ephemeral" | "session" | "business";
  reasonCode: string;
}
```

决策优先级：

```text
用户明确要求
> 安全与设备限制
> Scenario Pack 硬规则
> 确定性复杂度规则
> 模型建议
> 默认 INLINE
```

模型仅提供建议，不直接控制宿主布局。`presentationTarget` 不进入标准 A2UI envelope，而作为应用层 sidecar metadata。

## 14. 请求与 Action 数据流

### 14.1 文本请求

进入同一 AG-UI Endpoint 的应用层输入必须先解析为互斥判别联合，禁止一条 Run 同时携带普通文本、A2UI Action、A2UI Error、Resume 或 Sync：

```ts
type TextScenarioRoute =
  | {
      mode: "bootstrap";
      entrypointId: string;
      scenarioRouteAssertion?: ScenarioRouteAssertion;
      scenarioSessionId?: never;
      registrationId?: never;
    }
  | {
      mode: "bound_session";
      scenarioSessionId: string;
      registrationId: string;
      entrypointId?: never;
      scenarioRouteAssertion?: never;
    };

type RunIngress =
  | {
      kind: "text";
      requestKey: string;
      clientInstanceId: string;
      baseHistoryCursor: HistoryCursor;
      userMessages: RawUserMessage[];
      route: TextScenarioRoute;
    }
  | {
      kind: "a2ui_action";
      requestKey: string;
      clientInstanceId: string;
      userAction: StandardA2uiActionRelease091;
      actionMeta: ClientActionMeta;
    }
  | {
      kind: "resume";
      requestKey: string;
      clientInstanceId: string;
      sourcePlatformRunId: string;
      pendingInterruptSetId: string;
      pendingInterruptSetVersion: number;
      responses: [RawResumeEntry, ...RawResumeEntry[]];
    }
  | {
      kind: "sync";
      requestKey: string;
      clientInstanceId: string;
      scenarioSessionId: string;
      afterOutboxCursor: string;
    };

interface A2uiErrorControlIngress {
  kind: "a2ui_error";
  requestKey: string;
  clientInstanceId: string;
  standardError: StandardA2uiClientErrorRelease091;
  errorMeta: ClientA2uiErrorMeta;
}

type GatewayIngress = RunIngress | A2uiErrorControlIngress;

interface RawUserMessage {
  messageId: string;
  role: "user";
  content: unknown; // ingress schema/size check 后才可进入 Model Data Policy
}

interface ClientA2uiErrorMetaBase {
  authEpoch: number;
  interactionLeaseId: string;
  interactionLeaseEpoch: number;
  platformRunId: string;
  runEventJournalHeadRef: string;
  runEventJournalHeadPayloadDigest: string;
  activityEventPayloadDigest: string;
  surfaceId: string;
  surfaceEpoch: string;
  surfaceRevision: number;
  checkpointRef: string;
  checkpointPayloadDigest: string;
  canonicalSnapshotDigest: string;
  normalizedClientCapabilityDeclarationDigest: string;
  catalogRuntimeIdentityPayloadDigest: string;
  failureStage: "schema_validation" | "graph_validation" | "staging_apply" | "presentation_commit";
}

type ClientA2uiErrorMeta =
  | (ClientA2uiErrorMetaBase & {
      publicationSource: "current_run";
      surfacePublicationId?: never;
    })
  | (ClientA2uiErrorMetaBase & {
      publicationSource: "projection_ready_sync";
      surfacePublicationId: string;
    });

interface ClientA2uiErrorReportPayload {
  reportVersion: "1";
  partition: TenantPartitionKey;
  registrationId: string;
  conversationScopePayloadDigest: string;
  authSessionId: string;
  clientInstanceId: string;
  requestKey: string;
  standardError: StandardA2uiClientErrorRelease091;
  standardErrorPayloadDigest: string;
  meta: ClientA2uiErrorMeta;
  receivedAt: string;
}

type ClientA2uiErrorReport =
  ContentAddressedEnvelope<ClientA2uiErrorReportPayload>;

type ServerReproducedInvalidationTarget =
  | {
      publicationSource: "current_run";
      invalidatedPlatformRunId: string;
      invalidatedCheckpointRef: string;
      invalidatedCheckpointPayloadDigest: string;
      supersededSurfacePublicationId?: never;
    }
  | {
      publicationSource: "projection_ready_sync";
      invalidatedPlatformRunId: string;
      invalidatedCheckpointRef: string;
      invalidatedCheckpointPayloadDigest: string;
      supersededSurfacePublicationId: string;
    };

type ClientA2uiErrorDispositionPayload =
  | {
      dispositionVersion: "1";
      reportPayloadDigest: string;
      disposition: "client_local_delivery_failed";
      failedClientInstanceId: string;
      invalidatedClientCapabilityDeclarationDigest: string;
      globalPublicationChanged: false;
      releaseInteractionLease: true;
      nextStep: "host_fixed_fallback_or_reauth_resync";
      decidedAt: string;
    }
  | ({
      dispositionVersion: "1";
      reportPayloadDigest: string;
      disposition: "server_reproduced_protocol_invalid";
      validationEvidenceRef: string;
      validationEvidencePayloadDigest: string;
      globalPublicationChanged: true;
      nextStep: "new_epoch_fixed_recipe_or_host_fallback";
      decidedAt: string;
    } & ServerReproducedInvalidationTarget);

type ClientA2uiErrorDisposition =
  ContentAddressedEnvelope<ClientA2uiErrorDispositionPayload>;

type RawResumeEntry =
  | {
      interruptId: string;
      status: "resolved";
      payload: unknown;
    }
  | {
      interruptId: string;
      status: "cancelled";
      payload?: never;
    };
```

应用层 Run 生命周期与异步 Activity 投影必须分开：

```ts
interface ProjectionReadyNotification {
  notificationId: string;
  partitionDigest: string;
  threadId: string;
  scenarioSessionId: string;
  conversationScopePayloadDigest: string;
  outboxCursor: string;
  projectionDigest: string;
  issuedAt: string;
}
```

每个 TEXT/ACTION/RESUME/SYNC 请求都产生一个有限 AG-UI transport lifecycle，但不得在持久化证据之前向网络发事件。`a2ui_error` 是独立的标准 A2UI client-to-server **控制入站**，不伪装成 Agent Run，也绝不进入模型或 History。认证与 framing 成功后，Run-producing ingress 才在 `ConversationScope.payloadDigest` 串行化锁域执行第 10.4 节 open Interrupt Gate。准入路径在同一事务建立 RunAdmission creation、稳定 RunEventJournal 与已持久化的 `RUN_STARTED` initial head，TEXT 还必须在该事务内完成本节规定的 History append；提交后才投影 `RUN_STARTED`。同一 ConversationScope 存在 open Set 时仅 RESUME 可准入；TEXT/ACTION/SYNC 不创建 publishing admission，TEXT 也不追加 History，但仍以 `requestKey + ingressDigest` 幂等创建独立拒绝日志，先持久化 `RUN_STARTED → RUN_ERROR`再发送；相同 key/digest 重放同一日志，同 key 不同 digest 拒绝。A2UI_ERROR 即使存在 open Set 也可在控制面记录精确客户端渲染失败，但不得回答/消费 Interrupt、推进状态、创建 Run/Surface 或绕过 Gate；宿主只能展示预注册的固定非 A2UI 恢复控件，以标准 Resume/显式 abort 完成未决项。准入请求在本次处理完成、产生 pending Surface 或写入 durable Outbox 后，先持久化并封口唯一标准 `RUN_FINISHED/RUN_ERROR`，再发送。`RUN_FINISHED` 不表示异步业务命令已终态。命令结果先作为独立业务事实与 durable Outbox 持久化，绝不在已终止 Run 上追加 AG-UI 事件，也不通过“Run 外 Activity”修改客户端状态。

基线唯一合法的异步 UI 更新路径是：业务结果/Session CAS 与 `ProjectionReadyOutbox(status=ready) + outboxCursor` 在**同一本地事务**中提交 → 事务提交后 Worker 仅发送可丢、可重试的 `ProjectionReadyNotification` → 客户端通过通知或轮询得到 cursor → 客户端重新认证并提交 `RunIngress.kind="sync"` → sync 请求像 TEXT/ACTION/RESUME 一样领取普通 `publishing RunAdmission`。在同一事务中，Gateway 以 `projectionReadyId + outboxCursor` CAS `ready → claimed`，写入 `claimedBySyncRequestKey + claimLeaseId/epoch/expiry`，核对 source state/business result，使用 **该 sync Run 当前且仅保存在服务端** 的 `SurfacePublicationFence/publicationEpoch` 编译完整 Checkpoint，生成 `SurfacePublicationOutbox`，再 CAS `claimed → projected` 并记录 publication/checkpoint digest；旧 Run 的 fence 绝不复制、下发或复用。随后只在该客户端发起的标准 AG-UI Run 内按 `RUN_STARTED → 累计 Activity Snapshot → RUN_FINISHED|RUN_ERROR` 发布。

相同 sync request/outbox cursor 重试返回同一 claim/SurfacePublication；不同 sync request 遇到有效 claim 返回 `SYNC_IN_PROGRESS`。claim lease 到期只能在确认旧 Run terminal、CAS 递增 `claimEpoch` 后，以新 claim lease 和新当前 fence 接管并**重建** SurfacePublication；旧 publication 标记 superseded。ProjectionReady 的 state/business/release/catalog digest 已失效则 CAS 为 `superseded`，记录原因与可选替代 ready ID，不允许简单“重绑”旧 Checkpoint。`projected` 必须指向唯一 `SurfacePublicationOutbox` 与 Checkpoint digest；同一 source/claim epoch 受数据库唯一约束。通知只是平台自定义的轻量 transport binding，不是 AG-UI Event/Run，不携带 A2UI、业务数据、服务端 fence 或授权结论，也不能修改客户端状态；重复/丢失通知由 cursor 的幂等 sync/poll 恢复。订阅必须绑定当前认证 partition/thread，断线后重认证；服务端不得在没有客户端 RunAgentInput/Endpoint 请求时声称主动创建标准 AG-UI Run。没有当前 publishing admission/fence 的 `ProjectionReadyOutbox` 可以继续等待，但绝不能直接发布。

sync Run 的公开事件与终态必须进入按 `requestKey + ingressDigest` 持久化的事件日志；进程在 `SurfacePublicationOutbox` 提交后崩溃时，相同 request 重试只重放同一标准 Run/Publication，不创建第二套 fence。若该 Run 已不可恢复或明确 terminal error，Gateway 以 CAS 将旧 publication/source 标为 superseded，并在同一事务从仍有效的业务结果生成新的 ready ID；之后由新的 sync Run 领取。已经 `projected` 且事件日志完整的 cursor 只返回 `ALREADY_PROJECTED` 或最新权威 Checkpoint 的普通 resync 指引，不能把旧 publication 偷换到新 fence。

Gateway 使用分路 Wire Binding：TEXT 只从标准 `RunAgentInput.messages` 读取用户消息；RESUME 响应只从标准顶层 `RunAgentInput.resume[]` 读取；A2UI ACTION、标准 A2UI client `error` 与平台 SYNC 的关联元数据从 WireRouteContract 锁定的 sidecar/forwardedProps 读取，并在进入任何 middleware“Action 合成消息”逻辑前截获。`requestKey/clientInstanceId/baseHistoryCursor/route/pendingInterruptSetId/version/afterOutboxCursor/errorMeta` 等平台字段属于 sidecar，不能伪装成标准 A2UI 或 Resume payload。Gateway 随后完成唯一 Binding、互斥判别、认证、入口路由、open Interrupt Gate、RunAdmission 和重复 `requestKey` 去重；未识别、混合来源或同时含 messages/resume/action/error/sync 的输入 fail closed。`clientInstanceId` 必须等于当前 GatewayAuthSession 绑定值，客户端报告本身不可信。漏截获的 Action、Error 或 Resume 一律拒绝；尤其不能让 middleware 把漏截获 Action 合成为普通聊天消息后交给 Agent。

标准 `a2ui_error` 的 `version/error` 必须按锁定的 A2UI v0.9 client-to-server Schema 原样验证和持久化，平台字段只能放在 sidecar。每个累计 Checkpoint Activity 必须同时携带可验证的 `platformRunId + committed RunEventJournal Head ref/digest + activity event digest + checkpoint ref/digest`；普通 TEXT/ACTION/RESUME 使用 `publicationSource=current_run`，只有经 ProjectionReady 的 sync Run 才额外携带 `publicationSource=projection_ready_sync + surfacePublicationId`，不能为普通 Run 伪造异步 Outbox ID。V1 只接受当前 active writer 报告：Gateway 先验证当前 auth/clientInstance、ConversationScope/Registration、精确 `interactionLeaseId + interactionLeaseEpoch`、Run/Journal/Activity/Checkpoint/Canonical digest、可选 SurfacePublication、Catalog Runtime Identity 与该客户端已认证 Capability 声明完全相等，再以规范化 `(ConversationScope, clientInstanceId, interactionLeaseId, publicationSource tuple, checkpointPayloadDigest, standardErrorDigest)` 幂等创建 `ClientA2uiErrorReport`；只读观察者可显示宿主固定 fallback，但其报告不改变平台状态。旧 lease/epoch/revision、越权、摘要不等或限流失败只记安全审计，不改变任何权威状态。客户端报告本身不可信，绝不能直接全局 supersede Publication。`schema_validation/graph_validation` 只有在服务端用同一 Release/Profile/Checkpoint 独立复现并生成内容寻址验证证据后，才能创建 `server_reproduced_protocol_invalid`：`current_run` 分支把该 Run 的 Checkpoint digest 写入权威拒绝集合并禁止再次交付；`projection_ready_sync` 分支还原子 supersede 对应 `SurfacePublicationOutbox`。两者都必须保留原 Run Journal 证据并由后续 publishing Run 生成新 epoch；`staging_apply/presentation_commit` 或无法复现的错误一律是 `client_local_delivery_failed`，只撤销该客户端所证明的 Interaction Lease、使其 Capability/Selection 失效并要求重新鉴权/固定宿主 fallback，不影响其他客户端或全局 Publication。错误处理器自身不发布。客户端错误不得成为 Prompt、历史或模型修复指令；服务端必须以普通 Run 与 sync 两种坏 Checkpoint、伪造报告、旧/跨客户端 lease、open Interrupt、重复交付循环和独立复现不一致的负 Fixtures 证明 fail closed。

聊天历史的唯一权威是 Gateway 按 `ConversationScope.payloadDigest` 持久化的 `CanonicalMessageRecord + CanonicalHistoryHead`；客户端不回传整段历史。首次打开时 `baseHistoryCursor` 必须等于 `OpenConversationResult.historyCursor` 的唯一 empty Head，恢复时必须等于当前 committed Head；或者命中相同 `messageId + contentDigest` 的幂等重试。同 messageId 不同内容、落后 cursor 上的新内容、空 Head 被第二次当 genesis、跨 Registration/用户/Thread cursor 都返回 `HISTORY_CONFLICT` 并要求 resync。只有成功 CAS 追加后的用户消息，以及绑定已封口 Run、OutputPolicyDecision/ModelResponseReceipt 或可信 Tool Result 的 assistant/tool 记录，才能进入 Model Data Policy/Agent history；公开事件、HistoryHead 与下一轮 ModelInput 使用同一提交证据，避免多客户端分叉或崩溃后 UI/模型记忆不一致。

```mermaid
sequenceDiagram
    participant U as 用户
    participant C as Chatbox
    participant G as AG-UI Gateway
    participant S as Scenario Runtime
    participant A as AgentRuntimePort
    participant T as Tool Gateway
    participant P as UiPlan Pipeline
    participant R as Renderer

    U->>C: 文本请求
    C->>G: AG-UI Run
    G->>S: 路由或恢复 ScenarioSession
    opt 需要自然语言决策
        S->>A: 意图、槽位或 UiPlan 请求
        A-->>S: 结构化候选
    end
    S->>T: 调用受控业务工具
    T-->>S: 可信 ViewData
    S->>P: 固定或候选 UiPlan + ViewData
    P-->>G: 已验证 A2UI Activity
    G-->>C: 流式事件
    C->>R: web_core + Catalog 渲染
    R-->>U: Chatbox 或 Workspace UI
```

### 14.2 UI Action

```text
web_core 标准 A2UI Action
→ ClientActionBridge
→ AG-UI RunAgentInput.forwardedProps.a2uiAction.userAction
   + 独立 platform actionMeta sidecar
→ AG-UI Endpoint / AgUiRuntimeBridge
→ 前置 ActionRouter（进入 middleware 合成消息或 Agent 之前）
→ Action Gateway
→ 身份、线程、Surface 所有权校验
→ revision、状态阶段、Action白名单校验
→ context Schema 与幂等校验
→ Scenario State Machine
→ Tool Gateway
→ 业务系统重新校验
→ 下一 ViewData / UiPlan / Surface
```

确定性点击默认不重新调用模型。

上述 `forwardedProps` 路径是当前待认证 AG-UI A2UI bridge 的适配边界，不被定义为 A2UI 标准的一部分。精确字段、累计/重连行为和版本必须由锁定包的 wire Fixtures 证明；若上游契约变化，只替换 `ClientActionBridge/AgUiRuntimeBridge`，不改变 Scenario 与 Action Gateway。

Action 仍是一个新的 AG-UI Run，外层生命周期固定为 `RUN_STARTED → 零或多个安全状态/Activity/错误事件 → RUN_FINISHED | RUN_ERROR`；正常业务拒绝或待对账以安全结果/pending Surface 后 `RUN_FINISHED`，协议、认证或一致性处理失败以 `RUN_ERROR` 终止。业务待对账不是让 Run 永不结束。重复 `requestKey/logicalOperationKey` 必须返回同一已知结果或 pending 投影。ActionRouter 必须在任何 Agent 消息合成之前截获 `kind=a2ui_action`，并以 Fixture 证明漏截获时 fail closed。

### 14.3 NormalizedAction

A2UI v0.9.1 Action 本身不提供完整的鉴权、幂等和业务事务语义。平台 sidecar/transport 层至少补充：

```ts
interface StandardA2uiActionRelease091 {
  name: string;
  surfaceId: string;
  sourceComponentId: string;
  timestamp: string;
  context: Record<string, unknown>;
}

interface ClientActionMeta {
  clientActionNonce: string;
  authEpoch: number;
  interactionLeaseId: string;
  interactionLeaseEpoch: number;
  surfaceEpoch: string;
  surfaceRevision: number;
  canonicalSnapshotDigest: string;
}

interface NormalizedActionBase {
  standardAction: StandardA2uiActionRelease091;
  clientMeta: ClientActionMeta;
  actionId: string;
  actionDefinitionVersion: string;
  logicalOperationKey: string;
  authoritative: {
    partition: TenantPartitionKey;
    userId: string;
    agentId: string;
    threadId: string;
    scenarioSessionId: string;
    surfaceId: string;
    surfaceEpoch: string;
    surfaceRevision: number;
    canonicalSnapshotDigest: string;
    stateVersion: number;
    entityVersion?: string;
  };
}

type NormalizedAction =
  | (NormalizedActionBase & {
      actionEffect: "TRANSITION";
      executionBoundary: "STANDARD";
      targetState: string;
      toolId?: never;
      trustedCapabilityId?: never;
      launchContractRef?: never;
      businessCommandId?: never;
      actionCommitContractRef?: never;
      businessCommandCapabilityPayloadDigest?: never;
    })
  | (NormalizedActionBase & {
      actionEffect: "READ";
      executionBoundary: "STANDARD";
      toolId: string;
      trustedCapabilityId?: never;
      launchContractRef?: never;
      businessCommandId?: never;
      actionCommitContractRef?: never;
      businessCommandCapabilityPayloadDigest?: never;
    })
  | (NormalizedActionBase & {
      actionEffect: "COMMAND";
      executionBoundary: "STANDARD";
      toolId: string;
      businessCommandId: string;
      actionCommitContractRef: string;
      businessCommandCapabilityPayloadDigest: string;
      trustedCapabilityId?: never;
      launchContractRef?: never;
    })
  | (NormalizedActionBase & {
      actionEffect: "CONVERSATIONAL";
      executionBoundary: "STANDARD";
      toolId?: never;
      trustedCapabilityId?: never;
      launchContractRef?: never;
      businessCommandId?: never;
      actionCommitContractRef?: never;
      businessCommandCapabilityPayloadDigest?: never;
    })
  | (NormalizedActionBase & {
      actionEffect: "TRANSITION";
      executionBoundary: "TRUSTED_HOST";
      trustedCapabilityId: string;
      launchContractRef: string;
      launchId: string;
      targetState: string;
      readProjectionContractRef?: never;
      toolId?: never;
      businessCommandId?: never;
      actionCommitContractRef?: never;
      businessCommandCapabilityPayloadDigest?: never;
    })
  | (NormalizedActionBase & {
      actionEffect: "READ";
      executionBoundary: "TRUSTED_HOST";
      trustedCapabilityId: string;
      launchContractRef: string;
      launchId: string;
      readProjectionContractRef: string;
      targetState?: never;
      toolId?: never;
      businessCommandId?: never;
      actionCommitContractRef?: never;
      businessCommandCapabilityPayloadDigest?: never;
    });
```

标准 A2UI v0.9.1 Action 的 `name/surfaceId/sourceComponentId/timestamp/context` 必须原样保留；解析后 `context` 必须是符合 ActionDefinition Schema 的 JSON object。平台字段放在独立 `actionMeta` sidecar，不能塞回严格 A2UI Action。使用嵌套对象避免客户端报告的 `surfaceId` 与服务端权威 `surfaceId` 在 flatten 时相互覆盖。

客户端在 Action 回调外层附加稳定 `clientActionNonce`，并从当前认证/committed handle 读取强制的 `authEpoch + interactionLeaseId/epoch + surfaceEpoch + surfaceRevision + canonicalSnapshotDigest`。这些值仍是不可信报告值，只用于精确比对；Gateway 从认证会话、Interaction Lease、`AuthoritativeSurfaceRegistry` 和当前 ScenarioSession 读取权威值。任一不一致都返回稳定的 `AUTH_REVOKED / READ_ONLY_CLIENT / STALE_SURFACE`，不得把旧点击解释为当前 Action。`standardAction.surfaceId` 必须等于权威 Surface，`sourceComponentId` 必须存在于该 Checkpoint，且其 Action Manifest 必须允许相同 `name/context Schema`，否则拒绝。

客户端 nonce 只用于网络重试关联，不产生授权，也不参与业务幂等键。服务端先按 ActionDefinition 的目标 Schema 解析、授权并规范化 `actionTargetRef`；禁止直接散列客户端原始字符串。随后构造固定字段对象并生成：

```text
logicalOperationPayload = {
  keyVersion,
  tenantPartitionKey,
  registrationId,
  scenarioSessionId,
  stateVersion,
  authoritativeSurfaceId,
  authoritativeSurfaceEpoch,
  surfaceRevision,
  canonicalSnapshotDigest,
  actionName,
  normalizedActionTargetRef,
  actionDefinitionVersion
}

logicalOperationKey = HEX(SHA-256(
  UTF8("a2ui-logical-operation-v1")
  || 0x00
  || UTF8(RFC8785-JCS(logicalOperationPayload))
))

if actionEffect == COMMAND:
  businessCommandId = businessCommandNamespace + logicalOperationKey
```

`logicalOperationKey` 适用于所有 Action 的重试、审计和冲突检测；只有 `actionEffect=COMMAND` 才派生 `businessCommandId`，与 executionBoundary 无关。`READ/TRANSITION + TRUSTED_HOST` 只有 `launchId/launchCode`，不得伪造业务命令。Pilot 必须冻结 domain separator、UTF-8、JCS、SHA-256、字段集合和 keyVersion；不同语言实现使用相同正反 Fixtures。任何字段或规范化规则变化都升级 keyVersion，不能静默改变已存在操作的 key。

同一状态与 Surface 的不同 nonce、重连或重复点击都得到相同 logical key。首次请求的规范化 context digest 写入 Inbox；后续相同 key、不同 context 必须返回冲突，不能被解释为第二个业务操作。

### 14.4 ActionCommitContract

每个 `actionEffect=COMMAND` Action 必须声明提交模式、业务命令幂等能力、Session CAS、结果存储、Surface Outbox 和崩溃恢复规则。`TRANSITION` 使用 Gateway 本地 Session CAS + Outbox，不生成业务命令；`READ` 不改变业务或编排状态；`CONVERSATIONAL` 通过 Agent 候选路径但仍受 RunAdmission。`TRUSTED_HOST` 只改变执行/展示边界，不改变这些 effect 规则：

```ts
interface ActionCommitContract {
  mode: "single_transaction" | "external_command_outbox";
  operationKeyVersion: string;
  businessCommandNamespace: string;
  requiresExpectedBusinessVersion: boolean;
  idempotencyRetentionSeconds: number;
  unknownOutcomePolicy: "query_by_business_command_id";
  nextSurfacePolicy: "publish_after_commit";
}

type CommandExecutionState =
  | "CLAIMED"
  | "DISPATCHING"
  | "SUCCEEDED"
  | "REJECTED"
  | "RECONCILING";
```

同一事务存储中的提交顺序固定为：

```text
认证并解析权威 Session / Surface / Action / 业务版本
→ 服务端生成 logicalOperationKey / businessCommandId
→ 按 TenantPartitionKey + logicalOperationKey 原子领取 Action Inbox
→ 同一事务将 Session commandStatus CAS 为 pending
→ 执行业务写入
→ ScenarioSession stateVersion CAS
→ 同一事务保存幂等结果与下一 ProjectionReadyOutbox(status=ready) / ready cursor（尚无发布 fence）
→ 提交数据库事务，使结果与 ready cursor 同时可见
→ Worker 发送可丢、可重试的轻量通知；权威恢复始终依赖 Outbox/cursor
→ 客户端 poll 或收到轻量 ProjectionReadyNotification
→ 客户端发起新的标准 sync Run 发布累计 Activity
```

业务系统为外部服务时不能伪装成分布式原子事务，必须采用可对账流程：

1. 在调用外部服务前，以数据库唯一约束原子插入 `PENDING` Action Inbox，并同时领取对应 Session stateVersion 的唯一 Command Log；只有领取者可以 dispatch。
2. 并发请求命中相同 logical key 时读取原结果或 pending 状态；同一 stateVersion 的其他 COMMAND Action 返回 `COMMAND_IN_PROGRESS`，不得先调用外部服务再依赖 CAS 收尾。
3. Business Command API 必须接受稳定 `businessCommandId`；高风险命令还必须支持按该 ID 查询最终状态。
4. 外部命令成功后，在同一本地事务中保存业务结果引用、Session CAS、Action 终态和下一 `ProjectionReadyOutbox(status=ready) + outboxCursor`，并将 `commandStatus` 恢复为 idle；事务外只发送可重试通知，异步 Worker 不得生成带旧 fence 的 SurfacePublicationOutbox。若事务回滚，结果与 ready 记录必须同时不可见。
5. 若本地超时、用户取消，或进程在“外部成功、本地未提交”之间崩溃，只能以同一 ID 查询/恢复，状态进入 `PENDING_RECONCILIATION`；不能换键重放。
6. 若本地已提交但 Activity 未发出，ProjectionReadyOutbox 保留 ready cursor；客户端经轮询/轻量通知后按第 14.1 节发起新的标准 sync Run，由新 admission 原子 claim 并在当前 fence 下生成 SurfacePublicationOutbox/累计 Snapshot。Gateway 不在 Run 外主动推送 Activity，也不伪造服务器发起的标准 AG-UI Run；原 Action Run 一旦终止不得继续追加事件。新 Surface 在持久化提交前禁止发布。
7. 对账完成前冻结冲突 Action，并向用户展示状态或使用 `fallbackRoute.pendingOperationPolicy`；不得假定失败后再执行一次。

Command Log 状态机固定为 `CLAIMED → DISPATCHING → SUCCEEDED | REJECTED | RECONCILING`。领取记录包含可恢复 lease、worker identity、dispatch attempt 和稳定 `businessCommandId`；lease 到期不能直接换 ID 重放，必须先查询外部状态，只有外部 API 明确保证相同 ID 幂等时才允许用原 ID 接管 dispatch。任何 `retryable` 业务结果也必须复用原 ID。`CLAIMED/DISPATCHING/RECONCILING` 记录、对应 Inbox 和 Profile 在终态/人工对账、审计留存与回滚窗口结束前禁止 GC；V0 冻结 pending 提示时限，H0 冻结自动/人工对账权限、升级路径和 SLO。

客户端 ACK、AG-UI Activity 和 A2UI DataModel 都不是提交凭证。权威结果只来自业务系统、Action Inbox/Result、ScenarioSession CAS 与 Surface Outbox 的一致记录。

### 14.5 CommandLedgerDurabilityAndRecoveryContract

普通数据库的统一 RPO 不能证明外部命令不会在灾备后重复执行。Production Gate 必须冻结独立 Command Ledger 恢复策略：

```ts
interface CommandLedgerRecoveryPolicyPayload {
  policyId: string;
  businessCommandCapabilityPayloadDigests: string[];
  durability:
    | {
      mode: "zero_loss_command_ledger";
      commandLedgerRpoSeconds: 0;
      topologyContractRef: string;
      topologyContractDigest: string;
      recoveryEvidenceDigest: string;
      }
    | {
        mode: "independent_dispatch_journal";
        journalRpoSeconds: 0;
        journalContractRef: string;
        journalContractDigest: string;
        enumerationContractRef: string;
        enumerationContractDigest: string;
        recoveryEvidenceDigest: string;
      };
  failoverFencing: "monotonic_recovery_epoch";
  recoveryEpochAuthorityRef: string;
  recoveryEpochAuthorityDigest: string;
  dispatchFenceAudience: string;
  restoreAdmission: "commands_blocked_until_reconciled";
  maxRecoveryWindowSeconds: number;
  reconciliationSloSeconds: number;
}

type CommandLedgerRecoveryPolicy =
  ContentAddressedEnvelope<CommandLedgerRecoveryPolicyPayload>;
```

- Inbox/Command Log 或独立 Dispatch Journal 必须在调用外部 API 前达到其零丢失承诺。Session、Surface 和 Trace 可使用不同 RPO，不能掩盖 Command Ledger 要求。布尔自述或内容摘要都不是能力证据；可移植 Release 只签 required recovery/capability constraint digest，Topology/Journal/Enumeration Contract 与第 11.5 节实际认证 digest 绑定环境服务身份，作为 Deployment Admission/环境签名 Profile 成员验证，并在 Session resolve 求交集后钉入 Resolved Release。
- `recoveryEpoch` 必须由独立于可 PITR 回退的 Command 数据库的线性一致 Authority 通过 CAS/lease 签发；Authority 的状态、密钥和法定人数不能随业务库一起回退。新主取得更高 epoch 后，外部调用的 `BusinessApiCallIdentity`/Dispatch Journal append 必须携带该 epoch；Business API 或独立 Egress Fence 对每个 deployment/partition key 只接受当前有效 lease，或把 `maxAcceptedRecoveryEpoch` 保存在线性一致、RPO=0 且不随 Command 数据库回退的状态。Fence 自身重启、故障切换或网络分区后不得清空 high-watermark 并重新接受旧 epoch。Topology Contract 和 Deployment Admission Profile 必须钉死 Authority、Fence 机制与证据 digest；无法让真实 egress 边界验证当前 lease/持久 high-watermark 时，不得声称 split-brain fencing。
- 新主完成上述 fencing 后才能 dispatch。从备份或 PITR 恢复后先进入 `COMMANDS_BLOCKED`，按稳定 `businessCommandId` 查询、重建和对账，再开放新写入。
- 如果既没有零丢失 Ledger，也不能经已认证 Journal/Enumeration Contract 枚举并按 ID 查询命令，则灾备模式下 COMMAND 永久禁用。业务方去重保留期必须大于最大恢复窗口；endpoint、journal、contract 或 capability digest 任一变化都重新认证，不允许沿用旧 Recovery Policy。
- H0 必须在 dispatch 前、外部成功本地未提交、旧主复活、PITR 回退、Fence 自身重启/回退/分区和恢复期客户端重试等边界进行故障演练，证明一次业务操作只可能执行零次或一次。

## 15. 状态、保存与恢复

### 15.1 状态权威性

| 状态 | 保存位置 | 权威性 |
|---|---|---|
| 订单、审批、用户、报表等业务状态 | 宿主业务数据库 | 唯一业务真相 |
| `ScenarioSession` | Gateway 持久化存储 | 编排检查点，非业务真相 |
| `ViewDataEnvelope` | 服务端投影或可重建缓存 | 展示数据 |
| AG-UI State | 会话投影 | 非业务真相 |
| A2UI DataModel | 单 Surface 展示与表单缓冲 | 非业务真相 |
| Local Draft | 浏览器本地 | 未提交草稿 |
| React/Vue 组件内部状态 | 内存 | 瞬时状态 |

### 15.2 生命周期

| 生命周期 | 策略 |
|---|---|
| `EPHEMERAL` | Run 或临时展示结束后销毁 |
| `SESSION` | ScenarioSession 有效期内保存 |
| `BUSINESS` | 只保存业务对象引用，重新打开时重新授权并重建 Surface |

不长期保存 DOM 或组件库内部状态。业务对象重新打开时必须重新鉴权和重新投影，不直接信任旧 ViewData。

V0 推荐默认保留策略如下，最终由项目数据政策在进入真实用户试点前冻结并设置上下限：

- `EPHEMERAL`：Run 结束后立即冻结，保留最多 15 分钟用于错误展示和短时重连，随后删除渲染载荷。
- `SESSION`：空闲 24 小时过期，绝对生命周期不超过 7 天；过期后从业务对象重新开始，不恢复未提交敏感草稿。
- `BUSINESS`：不保存永久 Surface，只按宿主业务保留政策保存业务引用、最后 revision 和必要审计；重新打开时重新授权并重建。
- Action 幂等结果至少覆盖客户端最大重试窗口，V0 建议起点为 24 小时；高风险业务按宿主规则延长，未经批准不得把建议值当作生产政策。
- 对话历史由宿主的会话政策管理，与 Surface Activity、ScenarioSession 和业务记录分别设定保留期。

### 15.3 ViewDataEnvelope 与 ModelDataPolicy

```ts
interface ViewDataPayload<T> {
  schemaId: string;
  dataVersion: string;
  assemblyEvidenceRef: string;
  assemblyEvidencePayloadDigest: string;
  sourceRevisionSetRef: string;
  sourceRevisionSetPayloadDigest: string;
  generatedAt: string;
  expiresAt: string;
  data: T;
}

type ViewDataEnvelope<T> =
  ContentAddressedEnvelope<ViewDataPayload<T>>;

```

`assemblyEvidenceRef/payloadDigest` 必须指向已经封口、且与当前 Registration/ScenarioSession/orchestrationState/stateVersion/platformRunId 和 `ResolvedProjectIntegrationSet` 精确一致的 `ViewDataAssemblyEvidence`；`sourceRevisionSetRef/payloadDigest` 指向可解析、由完整节点 outcome/Receipt 规范派生的 Manifest，覆盖所有 revision/snapshot/typed absence。Evidence 先生成且不引用未来 ViewData digest，ViewData 再单向引用 Evidence。`ViewData.expiresAt` 必须等于 Evidence 的 `effectiveExpiresAt`，Checkpoint.expiresAt 不得晚于它；过期后重读业务真相。单节点 Assembly 同样使用该结构，禁止退回无法表达多源 provenance 的单值 `sourceRevision`。

```ts

type DataClassification = "public" | "internal" | "confidential" | "restricted";

interface ModelDataPolicyPayload {
  policyId: string;
  policyVersion: string;
  sourceSchemaIds: string[];
  allowedPurposes: AgentTask[];
  freeTextContentPolicyRef: string;
  attachmentPolicyRef: string;
  outputContentPolicyRef: string;
  rules: Array<{
    sourceSchemaId: string;
    jsonPointer: string;
    classification: DataClassification;
    transform: "allow" | "redact" | "pseudonymize" | "aggregate" | "deny";
  }>;
  maxRecords: number;
  maxBytes: number;
  maxAgeSeconds: number;
  denyByDefault: true;
}

type ModelDataPolicyEnvelope =
  ContentAddressedEnvelope<ModelDataPolicyPayload>;

interface SubjectAuthorizationScopePayload {
  scopeVersion: "1";
  partition: TenantPartitionKey;
  userId: string;
  authSessionId: string;
  authEpoch: number;
  membershipVersion: string;
  rolesVersion: string;
  sourceAuthorizationReceiptRef: string;
  sourceAuthorizationReceiptPayloadDigest: string;
  authorizedSourceSchemaId: string;
  authorizedSourceVersion: string;
  evaluatedAt: string;
  expiresAt: string;
}

type SubjectAuthorizationScope =
  ContentAddressedEnvelope<SubjectAuthorizationScopePayload>;

type ShareableDataClassification = Exclude<DataClassification, "restricted">;

interface ProjectionSharingAuthorizationBase {
  authorizationVersion: "1";
  authorizationId: string;
  dataOwnerAuthorityId: string;
  sourceScopeRef: string;
  sourceScopePayloadDigest: string;
  sourceSchemaId: string;
  sourceVersionConstraintPayloadDigest: string;
  modelDataPolicyPayloadDigest: string;
  allowedProjectionSchemaIds: [string, ...string[]];
  allowedPurposes: [AgentTask, ...AgentTask[]];
  allowedClassifications: [ShareableDataClassification, ...ShareableDataClassification[]];
  revocationAuthorityRef: string;
  revocationEpoch: number;
}

type ProjectionSharingAuthorizationPayload =
  | (ProjectionSharingAuthorizationBase & {
      sharingClass: "tenant_shared";
      partition: TenantPartitionKey;
      publicAudience?: never;
    })
  | (ProjectionSharingAuthorizationBase & {
      sharingClass: "public";
      partition?: never;
      publicAudience: "all_authenticated_partitions";
    });

type ProjectionSharingAuthorization =
  SignedArtifactEnvelope<ProjectionSharingAuthorizationPayload> & {
    scope: "a2ui-model-projection-sharing-v1";
  };

type ProjectionSharingScope =
  | {
      sharingClass: "subject_only";
      sharingAuthorizationRef?: never;
      sharingAuthorizationPayloadDigest?: never;
    }
  | {
      sharingClass: "tenant_shared" | "public";
      sharingAuthorizationRef: string;
      sharingAuthorizationPayloadDigest: string;
    };

type ModelDataProjectionPayload<T = unknown> = ProjectionSharingScope & {
  projectionSchemaId: string;
  policyId: string;
  policyPayloadDigest: string;
  subjectAuthorizationScopeRef: string;
  subjectAuthorizationScopePayloadDigest: string;
  sourceDataRef: string;
  sourceDataPayloadDigest: string;
  sourceDataVersion: string;
  purpose: AgentTask;
  appliedRuleDigests: string[];
  generatedAt: string;
  expiresAt: string;
  data: T;
};

type ModelDataProjection<T = unknown> =
  ContentAddressedEnvelope<ModelDataProjectionPayload<T>>;
```

Model Projection 只能由 Gateway 在认证、业务授权和当前 `TenantPartitionKey` 下，从服务端 ViewData/Business Port 结果生成；不得接受客户端或 Agent 提供的投影。每份 Projection 必须绑定内容寻址 `SubjectAuthorizationScope`，把用户、auth epoch、membership/roles version、业务行级授权回执、源 Schema/版本和有效期纳入证据。规则精确绑定 source schema、用途和 JSON Pointer，未命中路径一律拒绝；`restricted` 默认不得出境，除非单独合规批准且 AgentExecutionProfile 明确允许。

缓存分成预查键与内容完整性键。`subject_only preLookupKey` 至少包含 `TenantPartitionKey + subjectAuthorizationScopePayloadDigest + policyEnvelope.payloadDigest + purpose + projectionSchemaId + sourceDataPayloadDigest/sourceDataVersion`；缓存值生成后才以 `projectionEnvelope.payloadDigest` 作为 `integrity/dedup key`，不能把含 generatedAt/expiresAt 的输出摘要放进预查键。每次命中仍动态重验当前 auth epoch、membership/roles version、业务授权回执和源版本，任一变化即失效。默认禁止跨用户/租户复用。`tenant_shared/public` 只有在当前签名 `ProjectionSharingAuthorization` 验证 Data Owner、source scope/schema/version、policy、projection schema、purpose、非 restricted 分类、tenant/public audience、有效期与当前 revocation epoch 后才能改用其 payloadDigest 作为共享域；命中后仍按当前用户重新执行访问准入，授权过期/撤销或字段不匹配立即失效，`restricted` 永不共享。未配置该签名 Authority 时两个共享分支必须禁用。传给模型的业务文本始终标记为不可信数据，不得拼入 system/developer 指令；记录 Egress Receipt 时保存 policy/profile/projection/authorization scope payload digest、分类统计、字节/Token 数和结果码，不默认保存原文。

ModelContext 必须是 ViewData 的最小、目的限定投影。Renderer/Compiler 使用 ViewData，Agent 只使用 ModelDataProjection；两者不能由同一返回对象隐式合并。模型输出仍是候选，不得作为价格、权限、业务版本或 COMMAND 输入的可信来源；不允许把被数据策略拒绝的字段通过文本、Literal、Markdown、组件 Props、错误或 Trace 重新输出。

### 15.4 业务级退出通道

每个 V0 Registration 都必须配置 `FallbackRouteContract`。以下情况不能只返回文本错误：连续候选校验失败、Renderer/Catalog 不兼容、关键 READ Tool 不可用、Session/Release 无法安全恢复、用户明确要求退出或无障碍替代路径被触发。transactional/trusted 场景还必须配置 pending/unknown outcome 的只读对账路径。

Gateway 根据 `contextProjectionSchemaId` 构造 `validatedContextProjection`，宿主再用预注册 `routeId` 打开传统业务页面或人工处理入口。投影只携带已验证的筛选条件、业务对象引用和非敏感草稿，不携带权限结论、价格、支付凭证或未确认业务结果。

若 `actionEffect=COMMAND` 已 dispatch 且结果未知，退出通道只能打开只读状态/人工对账入口，必须携带 `reconciliationRef`，并阻止传统页面重复提交相同 logical operation。Fallback 成功率、上下文保留正确率和重复写入数属于产品 Gate 的强制护栏。

### 15.5 用户撤销、租户退场与数据擦除

保留期不等于可执行的删除流程。平台必须支持以下状态与回执：

```ts
type OffboardingScope =
  | { kind: "tenant"; partition: TenantPartitionKey }
  | { kind: "user"; partition: TenantPartitionKey; userId: string };

type OffboardingState =
  | "ACTIVE"
  | "SUSPENDED"
  | "DRAINING"
  | "LEGAL_HOLD"
  | "ERASURE_PENDING"
  | "ERASURE_PAUSED_LEGAL_HOLD"
  | "ERASED";

interface OffboardingRequestBase {
  requestId: string;
  scope: OffboardingScope;
  scopeDigest: string;
  requestedBy: string;
  requestedAt: string;
  erasureDeadline: string;
}

type OffboardingRequestPayload =
  | (OffboardingRequestBase & {
      legalHoldPolicyRef?: never;
      legalHoldPolicyPayloadDigest?: never;
    })
  | (OffboardingRequestBase & {
      legalHoldPolicyRef: string;
      legalHoldPolicyPayloadDigest: string;
    });

type SignedOffboardingRequest =
  SignedArtifactEnvelope<OffboardingRequestPayload> & {
    scope: "a2ui-offboarding-request-v1";
  };

interface OffboardingStateRecordBase {
  scopeDigest: string;
  commandScopeEpoch: number;
  partitionControlRootPayloadDigest: string;
  authorityMigrationFenceEpoch: PositiveSafeInteger;
  sensitiveOperationFenceEvidencePayloadDigest: string;
  owner: string;
  reasonCode: string;
  effectiveAt: string;
}

interface RequestedOffboardingStateFields {
  generation: PositiveIntegerAtLeast2;
  predecessorPayloadDigest: string;
  requestId: string;
  requestRef: string;
  requestPayloadDigest: string;
  fencePayloadDigest: string;
}

type OffboardingStateRecord =
  | (OffboardingStateRecordBase & {
      state: "ACTIVE";
      activeMode: "initial";
      generation: 1;
      predecessorPayloadDigest?: never;
      requestId?: never;
      requestRef?: never;
      requestPayloadDigest?: never;
      fencePayloadDigest?: never;
      pendingCommandSetDigest?: never;
      pendingCommandCount?: never;
    })
  | (OffboardingStateRecordBase &
      RequestedOffboardingStateFields & {
        state: "ACTIVE";
        activeMode: "cancelled_reauthorized";
        pendingCommandSetDigest?: never;
        pendingCommandCount?: never;
      })
  | (OffboardingStateRecordBase &
      RequestedOffboardingStateFields & {
        state: "SUSPENDED";
        pendingCommandSetDigest?: never;
        pendingCommandCount?: never;
      })
  | (OffboardingStateRecordBase &
      RequestedOffboardingStateFields & {
        state: "DRAINING";
        pendingCommandSetDigest: string;
        pendingCommandCount: NonNegativeSafeInteger;
        reconciliationIdentityRef: string;
        legalHoldPolicyPayloadDigest?: never;
      })
  | (OffboardingStateRecordBase &
      RequestedOffboardingStateFields & {
        state: "LEGAL_HOLD";
        legalHoldMode: "command_pending";
        pendingCommandSetDigest: string;
        pendingCommandCount: PositiveSafeInteger;
        reconciliationIdentityRef: string;
        legalHoldPolicyPayloadDigest: string;
        legalHoldExpiresAt: string;
      })
  | (OffboardingStateRecordBase &
      RequestedOffboardingStateFields & {
        state: "LEGAL_HOLD";
        legalHoldMode: "data_retention_only";
        pendingCommandSetDigest: string;
        pendingCommandCount: 0;
        reconciliationIdentityRef?: never;
        legalHoldPolicyPayloadDigest: string;
        legalHoldExpiresAt: string;
        legalRetentionReceiptPayloadDigest: string;
      })
  | (OffboardingStateRecordBase &
      RequestedOffboardingStateFields & {
        state: "ERASURE_PENDING";
        pendingCommandSetDigest: string;
        pendingCommandCount: 0;
        erasureStartedAt: string;
        reconciliationIdentityRef?: never;
      })
  | (OffboardingStateRecordBase &
      RequestedOffboardingStateFields & {
        state: "ERASURE_PAUSED_LEGAL_HOLD";
        pendingCommandSetDigest: string;
        pendingCommandCount: 0;
        legalHoldPolicyPayloadDigest: string;
        legalHoldExpiresAt: string;
        legalRetentionReceiptPayloadDigest: string;
        reconciliationIdentityRef?: never;
      })
  | (OffboardingStateRecordBase &
      RequestedOffboardingStateFields & {
        state: "ERASED";
        pendingCommandSetDigest: string;
        pendingCommandCount: 0;
        erasureReceiptPayloadDigest: string;
        erasureTombstonePayloadDigest: string;
        erasedAt: string;
        reconciliationIdentityRef?: never;
      });

type OffboardingStateRecordEnvelope =
  SignedArtifactEnvelope<OffboardingStateRecord> & {
    scope: "a2ui-offboarding-state-v1";
  };

interface OffboardingCommandFencePayload {
  fenceId: string;
  requestId: string;
  scopeDigest: string;
  commandScopeEpoch: number;
  partitionControlRootPayloadDigest: string;
  authorityMigrationFenceEpoch: PositiveSafeInteger;
  journalHighWatermark: string;
  status:
    | "blocking_new_dispatch"
    | "quiesced"
    | "cancelled_reauthorized"
    | "permanent_erasure_fence";
  authorityRef: string;
  authorityDigest: string;
  effectiveAt: string;
}

type OffboardingCommandFence =
  SignedArtifactEnvelope<OffboardingCommandFencePayload> & {
    scope: "a2ui-offboarding-command-fence-v1";
  };

interface ErasureEvidenceBase {
  attempt: PositiveSafeInteger;
  verifiedAt: string;
}

type DatasetErasureSuccess =
  | (ErasureEvidenceBase & {
      datasetId: string;
      datasetDescriptorDigest: string;
      status: "deleted";
      evidenceRef: string;
      evidenceDigest: string;
      failureReasonCode?: never;
      legalHoldPolicyPayloadDigest?: never;
      legalHoldExpiresAt?: never;
    })
  | (ErasureEvidenceBase & {
      datasetId: string;
      datasetDescriptorDigest: string;
      status: "retained_legal_hold";
      evidenceRef: string;
      evidenceDigest: string;
      legalHoldPolicyPayloadDigest: string;
      legalHoldExpiresAt: string;
      failureReasonCode?: never;
    })
  | (ErasureEvidenceBase & {
      datasetId: string;
      datasetDescriptorDigest: string;
      status: "not_applicable";
      evidenceRef: string;
      evidenceDigest: string;
      failureReasonCode?: never;
      legalHoldPolicyPayloadDigest?: never;
      legalHoldExpiresAt?: never;
    });

type DatasetErasureResult =
  | DatasetErasureSuccess
  | {
      datasetId: string;
      datasetDescriptorDigest: string;
      status: "failed";
      attempt: PositiveSafeInteger;
      verifiedAt?: string;
      evidenceRef?: string;
      evidenceDigest?: string;
      failureReasonCode: string;
      legalHoldPolicyPayloadDigest?: never;
      legalHoldExpiresAt?: never;
    };

type ProviderErasureSuccess =
  | (ErasureEvidenceBase & {
      providerId: string;
      deletionRequestRef: string;
      status: "confirmed_deleted";
      evidenceDigest: string;
      legalHoldPolicyPayloadDigest?: never;
      legalHoldExpiresAt?: never;
      failureReasonCode?: never;
    })
  | (ErasureEvidenceBase & {
      providerId: string;
      deletionRequestRef: string;
      status: "retained_legal_hold";
      evidenceDigest: string;
      legalHoldPolicyPayloadDigest: string;
      legalHoldExpiresAt: string;
      failureReasonCode?: never;
    });

type ProviderErasureResult =
  | ProviderErasureSuccess
  | {
      providerId: string;
      deletionRequestRef: string;
      status: "failed";
      attempt: PositiveSafeInteger;
      verifiedAt?: string;
      evidenceDigest?: string;
      failureReasonCode: string;
      legalHoldPolicyPayloadDigest?: never;
      legalHoldExpiresAt?: never;
    };

type ClientCacheErasureSuccess = ErasureEvidenceBase & {
  clientInstanceDigest: string;
  erasureGeneration: number;
  status: "confirmed_cleared" | "expired_and_invalidated";
  receiptRef: string;
  receiptDigest: string;
  failureReasonCode?: never;
};

type ClientCacheErasureResult =
  | ClientCacheErasureSuccess
  | {
      clientInstanceDigest: string;
      erasureGeneration: number;
      status: "failed";
      attempt: PositiveSafeInteger;
      verifiedAt?: string;
      receiptRef?: string;
      receiptDigest?: string;
      failureReasonCode: string;
    };

type DatasetFinalErasureSuccess = Extract<
  DatasetErasureSuccess,
  { status: "deleted" | "not_applicable" }
>;

type ProviderFinalErasureSuccess = Extract<
  ProviderErasureSuccess,
  { status: "confirmed_deleted" }
>;

interface RetainedLegalException {
  exceptionRef: string;
  legalHoldPolicyPayloadDigest: string;
  owner: string;
  reasonCode: string;
  expiresAt: string;
}

interface ErasureReceiptHeaderBase {
  requestId: string;
  scopeDigest: string;
  datasetManifestVersion: string;
  datasetManifestDigest: string;
  backupExpiryAt: string;
  keyDestructionRef?: string;
}

type ErasureReceiptChainIdentity =
  | {
      receiptGeneration: 1;
      predecessorReceiptPayloadDigest?: never;
    }
  | {
      receiptGeneration: PositiveIntegerAtLeast2;
      predecessorReceiptPayloadDigest: string;
    };

type ErasureReceipt =
  | (ErasureReceiptHeaderBase & ErasureReceiptChainIdentity & {
      verificationStatus: "complete";
      datasetResults: DatasetFinalErasureSuccess[];
      providerResults: ProviderFinalErasureSuccess[];
      clientCacheResults: ClientCacheErasureSuccess[];
      retainedExceptions: [];
      completedAt: string;
      nextReviewAt?: never;
      nextRetryAt?: never;
      escalationOwner?: never;
    })
  | (ErasureReceiptHeaderBase & ErasureReceiptChainIdentity & {
      verificationStatus: "legal_retention_open";
      datasetResults: DatasetErasureSuccess[];
      providerResults: ProviderErasureSuccess[];
      clientCacheResults: ClientCacheErasureSuccess[];
      retainedExceptions: [RetainedLegalException, ...RetainedLegalException[]];
      completedAt?: never;
      nextReviewAt: string;
      nextRetryAt?: never;
      escalationOwner: string;
    })
  | (ErasureReceiptHeaderBase & ErasureReceiptChainIdentity & {
      verificationStatus: "incomplete";
      datasetResults: DatasetErasureResult[];
      providerResults: ProviderErasureResult[];
      clientCacheResults: ClientCacheErasureResult[];
      retainedExceptions: RetainedLegalException[];
      completedAt?: never;
      nextReviewAt?: never;
      nextRetryAt: string;
      escalationOwner: string;
    });

interface ErasureTombstonePayload {
  tombstoneId: string;
  requestId: string;
  partition: TenantPartitionKey;
  scopeDigest: string;
  erasureGeneration: number;
  datasetManifestVersion: string;
  datasetManifestDigest: string;
  erasedAt: string;
  evidenceExpiresAt: string;
}

type ErasureTombstone =
  SignedArtifactEnvelope<ErasureTombstonePayload> & {
    scope: "a2ui-erasure-tombstone-v1";
  };

type SignedErasureReceipt =
  SignedArtifactEnvelope<ErasureReceipt> & {
    scope: "a2ui-erasure-receipt-v1";
  };

interface ErasurePermanentFenceProjectionBase {
  authorityId: string;
  subjectFenceSetDigest: string;
  journalHighWatermark: string;
  generatedAt: string;
  validUntil: string;
}

type ErasurePermanentFenceProjectionPayload =
  | (ErasurePermanentFenceProjectionBase & {
      projectionGeneration: 1;
      predecessorProjectionPayloadDigest?: never;
    })
  | (ErasurePermanentFenceProjectionBase & {
      projectionGeneration: PositiveIntegerAtLeast2;
      predecessorProjectionPayloadDigest: string;
    });

type ErasurePermanentFenceProjection =
  SignedArtifactEnvelope<ErasurePermanentFenceProjectionPayload> & {
    scope: "a2ui-erasure-permanent-fence-projection-v1";
  };

interface ErasureAuthorityContractPayload {
  authorityId: string;
  appendOnlyJournalRef: string;
  journalRpoSeconds: 0;
  generationConsistency: "linearizable";
  failureDomain: "independent_from_gateway_and_business_pitr";
  minimumRetentionSeconds: number;
  restoreAdmission: "tombstones_replayed_before_reads_and_writes";
  permanentFenceProjectionRegistryRef: string;
  permanentFenceProjectionCurrentHeadKey: "authority_id";
  permanentFenceRenewalPolicyDigest: string;
}

type ErasureAuthorityContract =
  ContentAddressedEnvelope<ErasureAuthorityContractPayload>;

interface ErasureRestoreAdmissionPayload {
  restoreId: string;
  partition: TenantPartitionKey;
  backupId: string;
  backupTombstoneHighWatermark: string;
  restoredTombstoneHighWatermark: string;
  currentErasureAuthorityPayloadDigest: string;
  partitionControlRootPayloadDigest: string;
  authorityMigrationFenceEpoch: PositiveSafeInteger;
  sensitiveOperationFenceEvidencePayloadDigest: string;
  cacheAndIndexReplayEvidenceDigest: string;
  admittedAt: string;
}

type ErasureRestoreAdmission =
  SignedArtifactEnvelope<ErasureRestoreAdmissionPayload> & {
    scope: "a2ui-erasure-restore-admission-v1";
  };
```

1. Gateway 先验证内容寻址且签名的 `SignedOffboardingRequest`，重算 `scopeDigest`，并将其 ref/payloadDigest 钉入后续每个非初始 State Record；同 request ID 不同 payload、Legal Hold ref/digest 不成对、签名/期限无效都拒绝。`SUSPENDED` 的第一步不是仅更新普通数据库状态，而是在线性一致、独立于 Command DB PITR 的 Command Admission Authority 对 user/tenant scope CAS 提升 `commandScopeEpoch`，发布 `OffboardingCommandFence` 并禁止该 scope 新 claim/dispatch；之后才撤销 Auth Session、Interaction Lease、Interrupt、launchCode 与所有交互/模型/普通业务工具凭证。每次 COMMAND claim、dispatch 和真实 Egress `BusinessApiCallIdentity` 必须携带当前 scope epoch；Business API/Egress Fence 持久化 high-watermark 并拒绝旧 epoch，防止旧 Worker 在暂停后补发。它不得删除或复用已经 dispatch 的命令事实。
2. 进入 `DRAINING` 前必须等待 fence 之前所有 claim/dispatch lease quiesce，并将 Inbox/Command Log 与独立 Journal/Enumeration high-watermark 对齐；超时进入人工隔离，不能继续擦除。随后才按该 fence epoch 生成不可变 pending 快照与 `allowedPendingCommandSetDigest`，再签发 `CommandReconciliationIdentity.mode=offboarding`。该分支额外绑定 request ID、scope digest、commandScopeEpoch 与 pending 集合，只能完成集合中的状态查询、结果终结、Outbox 和人工对账；用户级退场不得触及同租户其他用户命令。Business API/对账 Worker 同时验证 fence、命令 owner、权威集合 membership 和 capability digest。身份使用单独密钥、网络策略、运维预算、审计和紧急撤销。未决外部写入不能直接删除。
3. **只有权威 pending 集合为零** 才能进入擦除或纯数据保留处理，随后撤销 offboarding reconciliation identity。任何 `unknown/reconciling/manual` 命令都不得被“人工/法律例外”视为已终结：它必须停留在 `DRAINING`，或进入 `LEGAL_HOLD(mode=command_pending)` 并继续保留同一不可变命令集合、Command Ledger/Journal、受限 reconciliation identity、运维预算、Owner、期限和升级路径。命令终态但存在数据保留义务时改为 `LEGAL_HOLD(mode=data_retention_only)`，pending 固定为零且禁止 reconciliation identity；只保留批准的数据与擦除证据。任一 Hold 到期只能实际删除并生成 successor Receipt，或经重新审批产生新代际 Hold，不能自动视为成功。
4. `ERASURE_PENDING` 才开始清理 Session、Checkpoint、Model Projection、调试 Trace、缓存和供应商侧数据。共享 Release/Catalog 只删除租户引用，不影响其他租户。宿主业务数据库仍由业务系统负责，Gateway 只产生协同删除请求和回执。若处理过程中命中新的有效 Legal Hold，生成 `verificationStatus=legal_retention_open` 的 Receipt 并沿前进边 CAS 到 `ERASURE_PAUSED_LEGAL_HOLD`，不得回到擦除前的普通 `LEGAL_HOLD`、产生最终 Tombstone 或进入 ERASED；该状态继续禁止业务写入，Hold 到期后必须从该 Receipt 的 generation/predecessor 前进回新一代 `ERASURE_PENDING`，继续删除和验证。
5. `DatasetManifest` 必须版本化并枚举 Gateway、Provider、日志、缓存、备份和客户端缓存类别；签名 `ErasureReceipt` 逐项记录状态、attempt、evidence digest、verifiedAt、失败原因和例外审批，Verifier 校验 scope、manifest、deadline、签名、generation/predecessor 与例外到期。`complete` 分支在 Schema 上只允许 deleted/confirmed/not_applicable，强制 evidence/verifiedAt 且 `retainedExceptions=[]`；`legal_retention_open` 强制至少一个未过期例外、next review 与 Owner，并保持可继续的 Receipt 链；任何失败项、缺证据项、过期例外、数组遗漏或 Manifest 不全只能生成 `incomplete`。只有 `complete` 能产生 Tombstone 并推动最终 `ERASED`；`verificationStatus` 由服务端 Verifier 从完整结果派生，调用方不能自行指定。
6. Tombstone 不能只存在于会被同一次 PITR 回退的 Gateway 数据库。Production 使用独立 `ErasureAuthority/TombstoneJournal`：追加式、按 subject/partition 单调 generation、RPO=0，故障域独立于 Gateway/业务数据库，对每个已擦除 subject **永久保留紧凑 generation/high-watermark fence**。Tombstone 的 `evidenceExpiresAt` 只限制详细证据的在线验证期，不会使 permanent fence 过期；Authority 必须在到期前产生引用同一不可变 Journal 记录的可续签验证投影，续签失败只会让 Restore/New Session fail closed，不得重新允许该 subject。详细 Journal/证据保留期至少覆盖最长备份保留与最大离线期。每份备份记录已见 tombstone high-watermark；Restore Admission 必须从 Authority 补齐并验证从备份 watermark 到当前 generation 的全部 Tombstone，在主库、缓存、索引和恢复副本重应用后才开放读写。Authority 不可达、日志缺口或代际回退一律保持恢复隔离。
7. SDK 不能只依赖下次 auth epoch 变化才清理本地数据：在线客户端接收签名清理指令并产生缓存回执；离线缓存以 subject/partition/erasure generation 分区，超过冻结最大离线期或无法刷新 Tombstone 时 fail closed 并清除。回执超时、Provider 未确认、备份期限逾期或例外到期都进入明确 Owner 的告警与升级队列，不能把请求标记为 `ERASED`。

Offboarding current state 使用当前 `PartitionControlRoot` 唯一指定的 `offboardingCommandFenceAuthorityPayloadDigest` 做线性 CAS；Profile/Registration 只能验证与 Root 一致，不能选择另一条 fence authority。仅初始 ACTIVE 为 generation 1 且禁止 predecessor；SUSPENDED 及其后每个分支（包括取消后 ACTIVE）都在 Schema 上强制 `predecessorPayloadDigest`，Authority 验证 predecessor 等于当前 head 且 generation 恰好加一。合法主链为 `ACTIVE → SUSPENDED → DRAINING ↔ LEGAL_HOLD → ERASURE_PENDING → ERASED`；若擦除中新发现 Hold，唯一前进支线为 `ERASURE_PENDING → ERASURE_PAUSED_LEGAL_HOLD → ERASURE_PENDING → ERASED`。“不可回退”指不得回到 ACTIVE/重开交互或业务写入，上述暂停边不是擦除撤销。只有 pending=0 才能走向 ERASURE_PENDING。同一 request payload digest 重试幂等，同 request 不同 scope/digest、跳级、旧代际和并发分叉拒绝。仅在未进入 ERASURE_PENDING 且无擦除副作用时，授权 Owner 才能取消退场：CAS 到新的 ACTIVE generation、提升而非复用 commandScopeEpoch、重新认证全部能力后把 fence 标为 `cancelled_reauthorized`；`ERASED` 绝对不可转移，已擦除 scope 保持 `permanent_erasure_fence`。

## 16. 多项目与多场景接入

### 16.1 前端安装

```text
React 项目 → @company/a2ui-react-antd
Vue 项目   → @company/a2ui-vue-element
```

每个项目只安装对应技术栈的 SDK。Scenario Pack、UiPlan 和 A2UI Schema 不随前端框架改变。

### 16.2 后端注册

```ts
registerScenario(userSearchPackRef, {
  toolBindings: {
    "user.search": {
      businessPortContractRef: "urn:a2ui:business-port:user.search:1",
      businessPortContractPayloadDigest: "sha256:...",
      bindingRef: "urn:a2ui:business-binding:user.search:project-a:test:1",
      bindingPayloadDigest: "sha256:...",
    },
  },
  viewDataAssemblyBindings: [{
    assemblyContractRef: "urn:a2ui:view-data-assembly:user-search:1",
    assemblyContractPayloadDigest: "sha256:...",
  }],
  hostComponentExtensionBindings: [],
  authPolicyRef: "policy://user-search-auth/v1",
  dataProjectionPolicyRef: "policy://user-search-data/v1",
});
```

`ScenarioRegistration` 绑定：

- Project / Environment / Tenant 范围。
- Pack 精确版本。
- Tool 实现。
- 授权与数据投影策略。
- 主题、语言与 Presentation 覆盖规则。

Port、Binding、Assembly 与可选 Host Component 的字段级契约、Owner 和正反例见 [Project Integration Contract v1](project-integration-v1.md)。环境 URL/Secret 只存在于 Binding；Scenario Release 不携带它们。基础 Catalog 足以完成任务时 `hostComponentExtensionBindings=[]` 是推荐默认值，而不是缺失能力。

客户端不能任意请求未安装的 Pack 或版本。

中央 Gateway 默认只通过宿主提供的版本化远程 Business API 连接业务系统，不加载租户上传或运行时提供的代码。Endpoint 必须来自服务注册表与出站域名白名单，凭证只用可轮换的 Secret 引用。确需进程内 Business Port 时，该模块必须由平台团队构建、审计并纳入 `CertifiedRuntimeProfile`；普通 Scenario Registration 无权安装代码。

### 16.3 两个菜单的隔离示例

```text
菜单A：user-search
→ entrypoint:user-search-menu → Registration A
→ 独立 ConversationScope / History / Interrupt lock A
→ 独立 ScenarioSession A
→ 独立 Surface A
→ user.* 工具白名单

菜单B：department-search
→ entrypoint:department-search-menu → Registration B
→ 独立 ConversationScope / History / Interrupt lock B
→ 独立 ScenarioSession B
→ 独立 Surface B
→ department.* 工具白名单
```

即使属于同一用户、同一宿主项目，也不共享规范 History、History cursor、PendingInterruptSet/open lock、DataModel、Action、状态机阶段和工具集合；`threadId` 不得跨 Registration 复用。确需跨菜单带入筛选条件时，只能使用双方 Registration 允许的 CrossScenarioContextProjectionPolicy 产生新投影，不能复制聊天历史或客户端 DataModel。

## 17. 主题、国际化与时间

### 17.1 主题

```text
宿主 ThemeProfileContract（内容寻址）
→ 平台语义 Token
├── Ant Design ConfigProvider
└── Element Plus ConfigProvider
```

```ts
interface ThemeProfileContractPayload {
  profileVersion: "1";
  profileId: string;
  semanticTokenSchemaPayloadDigest: string;
  semanticTokenValuesPayloadDigest: string;
  supportedColorSchemes: ["light" | "dark", ...Array<"light" | "dark">];
  supportedDensities: ["comfortable" | "compact", ...Array<"comfortable" | "compact">];
  contrastPolicy: "WCAG_2_2_AA";
  focusIndicatorPolicy: "always_visible_for_keyboard";
  reducedMotionPolicy: "honor_prefers_reduced_motion";
  typographyScalePayloadDigest: string;
  rawCssFromPlanAllowed: false;
}

type ThemeProfileContract =
  ContentAddressedEnvelope<ThemeProfileContractPayload>;
```

Agent只能表达 `primary`、`warning`、`heading` 等语义，不控制颜色、字体、阴影、圆角和任意CSS。相同 `profileId` 但 token 值、对比度、焦点、动效或字体摘要变化视为新 Profile，必须重跑 React/AntD 与已启用 Vue/Element 的主题、键盘、缩放、对比度和 reduced-motion Conformance；不能只比较字符串 ID。

### 17.2 国际化

```ts
interface LocalizationProfilePayload {
  profileVersion: "1";
  profileId: string;
  supportedLocales: [string, ...string[]];
  defaultLocale: string;
  fallbackChains: Record<string, [string, ...string[]]>;
  allowedTimeZones: [string, ...string[]];
  formatRuntimePayloadDigest: string;
  currencyRegistryPayloadDigest: string;
  dateTimePolicy: {
    localDate: "never_convert_zone";
    localTime: "never_convert_zone";
    instant: "convert_to_session_zone";
    zonedDateTime: "preserve_embedded_zone" | "convert_to_session_zone";
  };
}

type LocalizationProfile =
  ContentAddressedEnvelope<LocalizationProfilePayload>;

type PresentationI18nRequirement =
  | {
      mode: "none";
      requiredMessageKeySetPayloadDigest?: never;
    }
  | {
      mode: "required";
      requiredMessageKeySetPayloadDigest: string;
    };

interface PresentationRequirementPayload {
  requirementVersion: "1";
  requirementId: string;
  requiredPresentationTargets: ["inline" | "workspace" | "fullscreen", ...Array<"inline" | "workspace" | "fullscreen">];
  semanticTokenSchemaPayloadDigest: string;
  requiredThemePolicy: {
    contrastPolicy: "WCAG_2_2_AA";
    focusIndicatorPolicy: "always_visible_for_keyboard";
    reducedMotionPolicy: "honor_prefers_reduced_motion";
    rawCssFromPlanAllowed: false;
  };
  requiredLocales: [string, ...string[]];
  requiredFallbackChains: Record<string, [string, ...string[]]>;
  requiredFormatRuntimePayloadDigest: string;
  requiredCurrencyRegistryPayloadDigest: string;
  requiredDateTimePolicy: LocalizationProfilePayload["dateTimePolicy"];
  i18n: PresentationI18nRequirement;
  rendererConformanceProfilePayloadDigest: string;
}

type PresentationRequirement =
  ContentAddressedEnvelope<PresentationRequirementPayload>;

interface ResolvedPresentationProfileBase {
  profileVersion: "1";
  presentationRequirementRef: string;
  presentationRequirementPayloadDigest: string;
  rendererProfileDigest: string;
  presentationTarget: "inline" | "workspace" | "fullscreen";
  themeProfileContractRef: string;
  themeProfileContractPayloadDigest: string;
  localizationProfileRef: string;
  localizationProfilePayloadDigest: string;
  locale: string;
  localeFallbackChain: [string, ...string[]];
  timeZone: string;
  colorScheme: "light" | "dark";
  density: "comfortable" | "compact";
  rendererConformanceEvidencePayloadDigest: string;
}

type ResolvedPresentationProfilePayload =
  | (ResolvedPresentationProfileBase & {
      i18nMode: "none";
      i18nArtifactRef?: never;
      i18nArtifactPayloadDigest?: never;
    })
  | (ResolvedPresentationProfileBase & {
      i18nMode: "required";
      i18nArtifactRef: string;
      i18nArtifactPayloadDigest: string;
    });

type ResolvedPresentationProfile =
  ContentAddressedEnvelope<ResolvedPresentationProfilePayload>;
```

- Scenario Pack 提供翻译 key 和内容寻址资源，不在 A2UI 中复制大量固定文案；声明使用 MessageKey 的 Pack，其 Release Manifest `i18nArtifact` 必填。
- Release 用内容寻址 `PresentationRequirement` 表达所需 Presentation target、语义 Token Schema、a11y 策略、locale/fallback、格式化/时区、币种 Registry、i18n key set 与 Renderer Conformance Profile；Registration 绑定 Theme/Localization Profile ref+digest。Resolver 只能从 Release、Registration、客户端声明与 CertifiedRuntimeProfile 的交集中选出唯一 `ResolvedPresentationProfile`，并逐字段证明 Theme/Localization/i18n/Renderer 证据满足 Requirement；零个或多个结果都 fail closed，不能按 profileId 猜测。Session、Resolved Release、CompileInput 与 Checkpoint 继续钉死同一结果。客户端 locale/theme 仅是 hint。
- 服务端确认最终 locale、timeZone、fallback 和格式化策略；数字、货币、日期和时间只使用 Profile 认证的可信格式化器。
- `LocalDate`/`LocalTime` 不换时区；`Instant` 转 Session timeZone；`ZonedDateTime` 严格执行 Profile 的单一策略，两端不得自行选择。
- 缺少翻译、币种 Registry 不包含代码、客户端不支持所选 Profile，或双 Renderer Conformance 摘要不匹配时 fail closed 并使用登记 fallback，不展示原始 key。

## 18. 安全与数据治理

### 18.1 信任边界

```text
宿主业务数据
→ 认证与授权
→ ViewData Projection
→ Model Data Projection
→ 模型
→ UiPlan Candidate
→ Candidate Validation
→ server-selected Pair / ValidatedUiPlan / ValidatedCompileInput
→ A2UI Candidate
→ Protocol / Catalog / Action Validation
→ Renderer
```

### 18.2 默认规则

- 默认拒绝未声明组件、属性、路径、Action 和 Tool。
- 模型看不到数据库、支付密钥和未授权字段。
- Action Gateway 重新校验用户、租户、场景、Surface、状态和业务版本。
- 显示值不能作为价格、权限或业务状态提交。
- 重复点击、旧 Surface、过期 revision 和非法状态转换必须拒绝或幂等返回。
- Prompt、Tool Result、UiPlan 和 ViewData 的日志遵循数据分级和保留期，不默认记录敏感原文。
- Tool 返回的名称、备注、文档等内容只作为带来源的数据字段进入 ModelContext，不能被拼接成系统指令或 Scenario Prompt 片段；Prompt 优先级只允许平台与已签入的 Scenario Pack 定义。
- 模型文本与 UiPlan 候选都经过输出策略和敏感数据检查；被 Model Data Policy 拒绝的字段不得通过聊天文本、Literal、Markdown、组件 Props 或错误信息重新出现。
- `modelExecutionPolicyRef` 必须约束租户允许的供应商/模型、执行区域、数据等级、供应商保留期、训练使用政策、日志策略、最大成本和故障 fallback；每次模型调用生成可审计的 Egress Receipt。
- 供应商或模型 fallback 必须仍在 Release 允许的 AgentExecutionProfile 集合内，并重新执行相同或更严格的数据策略；禁止因主模型故障把数据静默发送到未批准区域或供应商。

运行时有效 Agent Profile 固定为 `Release Manifest digest allowlist ∩ 当前租户 ModelExecutionPolicy ∩ 部署健康/预算约束`。动态策略只能删除候选或收紧数据/区域/预算，不能增加 Release 未签入的 Profile、Adapter、模型、区域或 ModelDataPolicy；交集为空时必须 fallback 或拒绝，不能静默扩大权限。

### 18.3 ModelEgressGateway

模型出境只有一条路径：

```ts
interface ModelExecutionPolicyPayload {
  policyId: string;
  policyVersion: string;
  allowedAgentExecutionProfilePayloadDigests: string[];
  allowedExecutionRegions: string[];
  allowedDataClassifications: DataClassification[];
  maximumRequestBytes: number;
  maximumInputTokens: number;
  maximumCostPerRun: number;
  providerTrainingUseAllowed: boolean;
  maximumProviderRetentionSeconds: number;
  fallbackMode: "allowed_profiles_only" | "disabled";
}

type ModelExecutionPolicyEnvelope =
  ContentAddressedEnvelope<ModelExecutionPolicyPayload>;
```

该策略由服务端 Registry 按 `TenantPartitionKey + modelExecutionPolicyRef` 解析，Gateway 独立复算 payload digest。策略更新可立即收紧后续 Run，但不能改变已发出的 Provider 请求；每次 Egress Receipt 记录当次实际决策的 payload digest。

```text
原始用户输入 / 历史消息 / READ 结果
+ Release 允许的 TrustedPromptBundle
+ Resume payload / 附件元数据 / 可展示错误
→ ModelEgressGateway.prepare（认证、用途、字段与内容策略）
→ ModelInputEnvelope + egressAuthorizationId
→ AgentRuntimePort / Certified Agent Adapter
→ 注入的 ModelEgressTransport（唯一允许的 Provider 网络出口）
→ Provider
→ Egress Receipt + Candidate Output Policy
```

`ResolvedExecutionContext` 是 server-only control context，禁止整体序列化给模型。原始来源不能直接进入 Adapter；Prompt 也不是绕过策略的可信旁路。`prepare()` 必须对每个来源记录 schema、purpose、policy digest 和 projection digest，先执行字段投影、敏感内容策略、附件类型/大小限制和 Prompt-injection 数据边界，再生成 `ModelInputEnvelope`。

```ts
interface ModelEgressReceiptPayload {
  receiptId: string;
  egressAuthorizationId: string;
  partitionDigest: string;
  platformRunId: string;
  attemptId: string;
  agentExecutionProfilePayloadDigest: string;
  modelDataPolicyPayloadDigest: string;
  modelExecutionPolicyPayloadDigest: string;
  modelInputPayloadDigest: string;
  providerRequestDigest: string;
  sourceProjectionPayloadDigests: string[];
  classificationCounts: Record<DataClassification, number>;
  requestBytes: number;
  resolvedProviderId: string;
  resolvedModelId: string;
  executionRegion: string;
  outcome: "accepted" | "rejected" | "failed";
  occurredAt: string;
}

type ModelEgressReceipt =
  ContentAddressedEnvelope<ModelEgressReceiptPayload>;

type ModelResponseReceiptPayload =
  | {
      receiptVersion: "1";
      egressReceiptRef: string;
      egressReceiptPayloadDigest: string;
      egressAuthorizationId: string;
      partitionDigest: string;
      platformRunId: string;
      attemptId: string;
      providerRequestDigest: string;
      providerResponseDigest: string;
      outcome: "completed";
      modelOutputRef: string;
      modelOutputPayloadDigest: string;
      completedAt: string;
    }
  | {
      receiptVersion: "1";
      egressReceiptRef: string;
      egressReceiptPayloadDigest: string;
      egressAuthorizationId: string;
      partitionDigest: string;
      platformRunId: string;
      attemptId: string;
      providerRequestDigest: string;
      providerResponseDigest?: string;
      outcome: "provider_error" | "transport_error" | "cancelled";
      modelOutputRef?: never;
      modelOutputPayloadDigest?: never;
      completedAt: string;
    };

type ModelResponseReceipt =
  ContentAddressedEnvelope<ModelResponseReceiptPayload>;
```

Adapter 只能通过注入的 `ModelEgressTransport` 访问 Provider；直接网络访问、把 `AgentRunControlContext` 拼入消息、添加 Envelope 未授权原文或改用其他模型 Profile 均拒绝。Transport 独占最终 Provider 请求序列化、TrustedPromptBundle 解析和附件解引用，在发出前验证 Envelope/授权/profile/区域/预算并计算最终 provider request digest，随后写内容寻址 `ModelEgressReceipt`。Provider 终态后再创建 `ModelResponseReceipt`：完成分支绑定同一 request receipt、authorization、Run/attempt、request/response digest 与唯一 ModelOutput ref/digest；错误/取消分支禁止伪造 ModelOutput。`ModelOutputEnvelope` 只反向引用请求 Receipt，不引用未来 Response Receipt，避免摘要环；OutputPolicyDecision、公开事件和 Canonical History 再引用终态 Response Receipt。数据库对 `(partition, platformRunId, attemptId, egressAuthorizationId, providerRequestDigest)` 的终态 Receipt 建唯一约束，同一 attempt 若有多次 Provider 请求必须使用不同 authorization/request digest 并保留顺序。认证测试必须拦截 Provider 边界，证明用户输入、历史、READ、Resume、附件、错误和 fallback 全部经过同一路径，并从任一公开输出反查到准确的已授权 request/response。只有对应 `OutputPolicyDecision` 允许或脱敏后的内容才能进入聊天、UiPlan、Tool 请求、日志或下一轮历史；必须包含跨 chunk 泄露测试。

### 18.4 支付与受信组件

A2UI 可以渲染 `PaymentLauncher` 或支付状态，但不得使用通用输入组件收集银行卡、支付密码、验证码等敏感凭证。

```text
A2UI PaymentLauncher
→ TrustedExecutionHost / 支付 SDK / 托管收银台
→ 服务端创建支付会话
→ 支付平台
→ Webhook
→ 服务端确认状态
→ 新的 OrderStatus Surface
```

支付成功只认服务端回调；支付会话创建必须幂等。

### 18.5 TrustedComponentLaunchEnvelope

UiPlan 与 A2UI 只能表达“启动某类受信流程”的语义 Action，不能携带收银台 URL、支付令牌、文件签名或任意跳转地址。Action Gateway 校验并提交后，才通过认证通道向 `TrustedExecutionHost` 签发启动对象：

```ts
interface TrustedComponentLaunchEnvelope {
  launchId: string;
  componentType: "payment" | "file_preview" | "map" | "identity_check";
  issuer: string;
  audience: string;
  registrationId: string;
  scenarioSessionId: string;
  surfaceId: string;
  surfaceRevision: number;
  launchCode: string;
  allowedOrigin: string;
  returnChannelId: string;
  returnStateDigest: string;
  issuedAt: string;
  expiresAt: string;
  usage: "single";
  keyId: string;
  signature: string;
}
```

约束如下：

- 整个 Envelope 由服务端签发；`issuer/audience/componentType/allowedOrigin` 必须来自 Registration 白名单，不接受模型或客户端提供的任意 URL。
- 浏览器只得到短期、一次性的 `launchCode`。Trusted Host 通过当前认证会话和相同 Tenant/Session/Surface 上下文兑换真正的外部会话；外部服务令牌永不进入浏览器通用 Runtime。
- `launchCode`、签名和外部服务令牌不得进入 Prompt、ModelContext、UiPlan、A2UI DataModel、AG-UI State 或通用日志；调试日志只保存不可逆摘要和结果码。
- `launchId/launchCode` 绑定用户、租户、Session、Surface revision、audience 和一次性消费状态；过期、重放、跨项目或跨用户使用均拒绝。
- `returnStateDigest` 绑定回跳/CSRF state；签名密钥必须支持轮换、撤销和短期重叠验证。
- 浏览器回跳只表示用户返回，不表示业务成功。Gateway 必须验证供应商 Webhook/服务端查询结果，再更新业务对象与新 Surface。
- 受信 Host 只能通过 `returnChannelId` 回报有限结果码；通用 Renderer 不接收敏感字段。

## 19. 可靠性与错误处理

### 19.1 候选输出策略

```text
模型候选 UiPlan
→ UiPlan Schema
→ Scenario Recipe / Component / Action 白名单
→ DataPath 校验
→ 资源限制
→ Compiler
→ A2UI Schema / Catalog / Graph 校验
→ 发布
```

校验失败最多允许有限次数结构化纠错；仍失败则使用固定 UiPlan、固定 A2UI 或文本错误，不渲染部分非法状态。

### 19.2 Action 可靠性

- 每个 Action 具有平台 `actionId`；业务去重使用服务端生成的 `logicalOperationKey` 和稳定 `businessCommandId`，不使用客户端 nonce。
- 每个写操作绑定第 14.4 节的 `ActionCommitContract`；没有可证明的提交与恢复模式就不能注册为 `COMMAND`。
- Action 读取服务端当前 ScenarioSession 并重新读取关联业务对象，不信任客户端阶段或缓存业务值。
- 状态转移和业务写入使用单事务或 External Command + Inbox/Outbox 对账模式。
- 前端重复发送同一 Action 只能产生一次业务结果。
- ScenarioSession 使用 `stateVersion` 做原子 compare-and-set；幂等结果、编排状态和下一 Surface Outbox 必须在同一本地事务提交。
- 外部命令结果未知时进入 `PENDING_RECONCILIATION`，禁止更换 logical operation key 或 business command ID 再次调用。
- 业务错误映射为稳定错误码，再由场景选择 ErrorState 或文本提示。

### 19.3 重连与恢复

- AG-UI Run 和 ScenarioSession ID 分离。
- 重连先读取服务端当前 Session 与活动 Surface，再决定恢复、重建或关闭。
- Agent Resume 作为同一 Thread 的新 Run，通过服务端 `PendingInterruptSet` 与平台快照恢复；必须一次覆盖全部未决 Interrupt。重复、过期、错误集合或状态版本不一致的响应必须拒绝或返回原幂等结果。
- 恢复业务流程前重新读取和授权 `businessRefs`；不得仅从 Agent、Session 或 Activity 快照推断订单、审批、支付等最终状态。
- Activity 投影不是业务事件日志。
- 不依赖浏览器最后一次 A2UI DataModel 恢复业务真相。

## 20. 可观测性与质量

### 20.1 观测指标

Telemetry 必须按载体区分基数，不能把全部关联 ID 复制为 Metric label：

- **审计/结构化日志**：按权限和保留策略保存 `tenantPartitionDigest / requestId / threadId / platformRunId / attemptId / scenarioSessionId / stateVersion / surfaceId / surfaceEpoch / actionId / logicalOperationKey / businessCommandId / releaseManifestPayloadDigest / runtimeProfilePayloadDigest / agentExecutionProfilePayloadDigest`；敏感业务字段禁止进入。`tenantPartitionDigest` 是带部署密钥的不可逆关联值，不在跨环境日志中泄露原始租户标识。
- **Trace**：可使用 request/run/session/surface 等高基数关联属性，但必须采样、脱敏并限制保留；错误 Trace 与审计记录分开授权。
- **Metric**：label allowlist 只允许环境、Release/Registration 的有限规范键、renderer/provider profile、operation class、result/error class 等有冻结上限的维度；禁止 request/thread/run/session/surface/action/command/user/tenant 原始或摘要 ID。需要钻取时只在采样点使用 exemplar/trace link，不增加时间序列基数。

Wire/Pilot 必须用最大 Registration/错误码/Provider 组合做 cardinality 预算和拒绝测试；未知 label、自由字符串或超出 allowlist 的值在采集入口丢弃并计入单一 `telemetry_label_rejected` 指标。

- 场景识别准确率和澄清率。
- 场景成功率、放弃率和平均步骤数。
- `有效曝光 → 发现入口 → 打开 → 主动开始 → 完成 → 7/14 日重复使用` 漏斗；不得只统计已经打开 Chatbox 的用户。
- Agent/Tool/Compiler/Renderer 各段耗时。
- 模型调用次数、Token和费用。
- UiPlan首次校验成功率、重试率和fallback率。
- Action拒绝、重复、过期和越级次数。
- Chatbox/Workspace建议被用户覆盖的比例。
- 双Renderer故障率与交互差异。
- Outbox lag、Action `PENDING/RECONCILIATION` 数量与年龄、Command Log lease、重复 dispatch 尝试。
- Activity sequence/digest 冲突、Checkpoint 重建失败、staging build/mount/swap 失败、Release/Profile 摘要异常。
- Pending Interrupt 年龄、Resume set 校验失败、断流和跨实例恢复结果。
- 单租户并发、Token、模型费用、Surface/Checkpoint 存储和限额拒绝。
- Auth revocation lag、BFF/OBO replay 拒绝、Business API audience/request-binding 拒绝和能力认证到期。
- Recovery epoch/high-watermark、旧主 fence 拒绝、Fence 重启/分区结果和灾备对账积压。
- Quota hold/consume/refund、Reservation 泄漏、active Session 占用和 Price Profile 偏差。
- Erasure deadline、Provider/客户端缓存回执、例外到期、Tombstone 重应用和离线清理失败。

指标的 `freezeAt/measureAt` 以 [产品假设与价值验证](product-validation.md) 的 Metric Registry 为准。Discover 只测入口、任务与理解；Wire 测协议/UI预算；Pilot 测真实模型成本和端到端延迟；Reuse 测接入边际成本。当前没有真实基线的值必须明确标为 `TBD/No-Go`，不能把原型模拟值当成实测证据。

### 20.2 Runtime Budget 与准入

```ts
type Iso4217Currency = string; // 语法 ^[A-Z]{3}$；语义另由 currencyRegistryPayloadDigest/环境 allowlist 验证

interface PilotRuntimeBudgetPolicyPayload {
  policyId: string;
  settlementCurrency: Iso4217Currency;
  currencyRegistryPayloadDigest: string;
  maxConcurrentRunsPerTenant: number;
  maxConcurrentRunsPerProvider: number;
  maxModelCallsPerTask: number;
  maxInputTokensPerTask: number;
  maxOutputTokensPerTask: number;
  maxToolCallsPerTask: number;
  maxEstimatedCostMicrosPerTask: NonNegativeSafeInteger;
  recordActualUsageAndCost: true;
  hardLimitFallbackRef: string;
}

type PilotRuntimeBudgetPolicy =
  ContentAddressedEnvelope<PilotRuntimeBudgetPolicyPayload>;

type GateType =
  | "discover"
  | "route_probe"
  | "wire_a"
  | "wire_b"
  | "implementation_v0"
  | "pilot"
  | "reuse"
  | "vue"
  | "production"
  | "workspace";

interface ActivatedContractSetBase {
  activationVersion: "1";
  routeContractRef: string;
  routeContractPayloadDigest: string;
  activatedContractPayloadDigests: [string, ...string[]];
  excludedFutureContractIds: string[];
  approvedBy: [string, ...string[]];
  activatedAt: string;
  expiresAt: string;
}

type ActivatedContractSetPayload =
  | (ActivatedContractSetBase & {
      gateType: "route_probe";
      routeDecisionRef?: never;
      routeDecisionPayloadDigest?: never;
      budgetContract?: never;
    })
  | (ActivatedContractSetBase & {
      gateType: "wire_a" | "wire_b";
      routeDecisionRef: string;
      routeDecisionPayloadDigest: string;
      budgetContract?: never;
    })
  | (ActivatedContractSetBase & {
      gateType: "implementation_v0";
      routeDecisionRef?: never;
      routeDecisionPayloadDigest?: never;
      budgetContract?: never;
    })
  | (ActivatedContractSetBase & {
      gateType: "pilot" | "reuse" | "vue" | "workspace";
      routeDecisionRef: string;
      routeDecisionPayloadDigest: string;
      budgetContract: { kind: "pilot_basic"; payloadDigest: string };
    })
  | (ActivatedContractSetBase & {
      gateType: "production";
      routeDecisionRef: string;
      routeDecisionPayloadDigest: string;
      budgetContract: { kind: "production_full"; payloadDigest: string };
    });

type ActivatedContractSet =
  ContentAddressedEnvelope<ActivatedContractSetPayload>;

interface GateActivationRecordBase {
  activationRecordVersion: "1";
  gateExecutionCharterRef: string;
  gateExecutionCharterPayloadDigest: string;
  activatedAt: string;
}

type GateActivationRecordPayload =
  | (GateActivationRecordBase & {
      gateType: "route_probe";
      activatedContractSetRef: string;
      activatedContractSetPayloadDigest: string;
      routeDecisionRef?: never;
      routeDecisionPayloadDigest?: never;
      routeContractRef: string;
      routeContractPayloadDigest: string;
    })
  | (GateActivationRecordBase & {
      gateType: "implementation_v0";
      activatedContractSetRef: string;
      activatedContractSetPayloadDigest: string;
      routeDecisionRef?: never;
      routeDecisionPayloadDigest?: never;
      routeContractRef: string;
      routeContractPayloadDigest: string;
    })
  | (GateActivationRecordBase & {
      gateType: Exclude<GateType, "discover" | "route_probe" | "implementation_v0">;
      activatedContractSetRef: string;
      activatedContractSetPayloadDigest: string;
      routeDecisionRef: string;
      routeDecisionPayloadDigest: string;
      routeContractRef: string;
      routeContractPayloadDigest: string;
    });

type GateActivationRecord =
  ContentAddressedEnvelope<GateActivationRecordPayload>;
```

`ActivatedContractSet` 是某个 Gate 真正生效的机器清单，后文未被列入的风险草图字段不能被实现自行当作当前必需能力。判别联合强制 `route_probe/wire_*/implementation_v0` 不携带 Runtime Budget；`implementation_v0` 只授权本地参考 Adapter、完整可替换平台代码和本地 E2E，不产生真实 Pilot、产品价值或生产证据；非生产 `pilot/reuse/vue/workspace` 只能使用 `pilot_basic`、`production` 只能使用 `production_full`。例外必须新建 Gate 类型/契约并重新评审，不能用 optional 字段绕过。`gateType` 必须精确，不能用宽泛名称复用授权。`GateActivationRecord` 只用于 Route Probe 与工程 Gate；Discover 只登记预注册 Charter，不伪造工程 Activation。Activation 在 Charter、ContractSet 和路线制品都已独立完成内容寻址后，以 ref+payloadDigest 成对绑定它们，避免摘要环；缺任一必需对、ref 解析摘要不等、gateType 不一致或任一制品过期都不得执行。Pilot 的 `pilot_basic` 只要求单任务硬上限、tenant/provider 并发、实际用量/费用记录和固定超限 fallback；不要求六层原子 Reservation、Session Allocation 转移、完整 Price reconciliation 或强一致全局 Budget Authority。只有 H0 激活 `production_full` 后，下面的六层 `RuntimeBudgetPolicy/QuotaReservation/SessionQuotaLease` 才成为生产准入契约。

```ts
interface RuntimeBudgetPolicyPayload {
  policyId: string;
  settlementCurrency: Iso4217Currency;
  currencyRegistryPayloadDigest: string;
  currencyAggregation: "single_currency_only";
  priceProfileSetPayloadDigest: string;
  maxConcurrentRuns: number;
  maxRunsPerWindow: number;
  windowSeconds: number;
  maxModelCallsPerTask: number;
  maxModelInputTokensPerTask: number;
  maxModelOutputTokensPerTask: number;
  maxToolCallsPerTask: number;
  maxAgentStepsPerTask: number;
  maxFallbacksPerTask: number;
  maxEstimatedCostMicrosPerTask: NonNegativeSafeInteger;
  maxSurfaceBytes: number;
  maxSurfaceNodes: number;
  maxActiveSessions: number;
  reservationTtlSeconds: number;
  quotaBuckets: QuotaBucketPolicy[];
}

type RuntimeBudgetPolicy =
  ContentAddressedEnvelope<RuntimeBudgetPolicyPayload>;

interface ModelPriceProfilePayload {
  profileId: string;
  providerId: string;
  modelId: string;
  currency: Iso4217Currency;
  costUnit: "micros";
  inputMicrosPerMillionTokens: NonNegativeSafeInteger;
  outputMicrosPerMillionTokens: NonNegativeSafeInteger;
  fixedMicrosPerRequest: NonNegativeSafeInteger;
  tokenCountingProfileDigest: string;
  rounding: "ceil_each_metered_dimension_then_sum";
  effectiveFrom: string;
  effectiveUntil?: string;
  cachePolicy: "pin_to_reservation";
}

type ModelPriceProfile =
  ContentAddressedEnvelope<ModelPriceProfilePayload>;

interface ModelPriceProfileSetPayload {
  setId: string;
  profiles: Array<{
    profileRef: string;
    profilePayloadDigest: string;
    providerId: string;
    modelId: string;
    effectiveFrom: string;
    effectiveUntil?: string;
  }>;
  selectionAlgorithm:
    "exact_provider_model_and_reservation_time_unique_interval";
}

type ModelPriceProfileSet =
  ContentAddressedEnvelope<ModelPriceProfileSetPayload>;

interface AgentFallbackCostPlanPayload {
  planId: string;
  rootAgentExecutionProfilePayloadDigest: string;
  orderedAttempts: [
    {
      agentExecutionProfilePayloadDigest: string;
      providerId: string;
      modelId: string;
      priceProfilePayloadDigest: string;
      maximumCalls: PositiveSafeInteger;
      maximumInputTokens: NonNegativeSafeInteger;
      maximumOutputTokens: NonNegativeSafeInteger;
      maximumCostMicros: NonNegativeSafeInteger;
    },
    ...Array<{
      agentExecutionProfilePayloadDigest: string;
      providerId: string;
      modelId: string;
      priceProfilePayloadDigest: string;
      maximumCalls: PositiveSafeInteger;
      maximumInputTokens: NonNegativeSafeInteger;
      maximumOutputTokens: NonNegativeSafeInteger;
      maximumCostMicros: NonNegativeSafeInteger;
    }>
  ];
  worstCaseTotalCostMicros: NonNegativeSafeInteger;
  calculationProfileDigest: string;
}

type AgentFallbackCostPlan =
  ContentAddressedEnvelope<AgentFallbackCostPlanPayload>;

interface BudgetReservation {
  reservationId: string;
  partition: TenantPartitionKey;
  taskId: string;
  platformRunId: string;
  policyPayloadDigests: string[];
  priceProfileSetPayloadDigest: string;
  fallbackCostPlanRef: string;
  fallbackCostPlanPayloadDigest: string;
  priceProfilePayloadDigests: [string, ...string[]];
  actualPriceProfilePayloadDigests: string[];
  fencingToken: number;
  sessionAdmission: "existing" | "create";
  sessionLeaseRef?: string;
  quotaReservationRefs: string[];
  reservedCostMicros: NonNegativeSafeInteger;
  spentCostMicros: NonNegativeSafeInteger;
  status: "reserved" | "active" | "released" | "exhausted";
  expiresAt: string;
}

type QuotaScope =
  | "user"
  | "tenant"
  | "project"
  | "scenario_release"
  | "provider"
  | "global";

interface QuotaBucketPolicy {
  scope: QuotaScope;
  scopeKeyDerivation: string;
  windowSeconds: number;
  maxConcurrentRuns: number;
  maxRunsPerWindow: number;
  maxInputTokensPerWindow: number;
  maxOutputTokensPerWindow: number;
  maxEstimatedCostMicrosPerWindow: NonNegativeSafeInteger;
  maxActiveSessions: number;
}

interface QuotaReservation {
  quotaReservationId: string;
  scope: QuotaScope;
  scopeKeyDigest: string;
  policyPayloadDigest: string;
  quotaBucketIndex: number;
  taskId: string;
  windowStartedAt: string;
  windowEndsAt: string;
  fencingToken: number;
  priceProfileSetPayloadDigest: string;
  fallbackCostPlanPayloadDigest: string;
  reservedRunCount: number;
  reservedConcurrentRuns: number;
  activeSession:
    | {
        disposition: "not_reserved";
        reservedActiveSessions: 0;
        sessionAllocationRef?: never;
      }
    | {
        disposition: "held_for_session_create";
        reservedActiveSessions: 1;
        sessionAllocationRef?: never;
      }
    | {
        disposition: "transferred_to_session_lease";
        reservedActiveSessions: 0;
        sessionAllocationRef: string;
      };
  reservedCostMicros: NonNegativeSafeInteger;
  reservedInputTokens: number;
  reservedOutputTokens: number;
  consumedCostMicros: NonNegativeSafeInteger;
  consumedInputTokens: number;
  consumedOutputTokens: number;
  status: "held" | "active" | "settled" | "released" | "expired";
  expiresAt: string;
}
```

“有效预算取最小值”只用于计算单 Task 上限，不能代替各层共享配额。每个必需 scope 都必须解析出一个 `QuotaBucketPolicy` 及确定性 scope key；缺少 bucket、重复冲突 bucket 或派生失败均拒绝准入。系统把该 bucket 当前窗口的 active runs、run count、input/output tokens、estimated cost 和 active sessions 与对应聚合上限比较，并按稳定顺序对 user、tenant、project、Scenario/Release、Provider 和 global 六层做原子 compare-and-reserve；任一不足则整体回滚，不创建孤立 Reservation。成功后 `BudgetReservation` 引用全部 `QuotaReservation`、精确 bucket/window、Price Profile 与 fencing token。只有创建新 Session 时各层 `activeSession.disposition=held_for_session_create` 且持有 1；已有 Session 为 `not_reserved`。Session 创建事务把每层 hold 一对一转移为第 9.6 节 `SessionQuotaAllocation` 并由 `SessionQuotaLease` 持有，同时把来源 Reservation 切为 `transferred_to_session_lease`、计数清零并记录 allocation ref；该占用不能在单个 Run 结束时释放。

Reservation 语义固定为 **hold → consume/settle → release**：准入时 hold 的 Token/费用已从可用容量中扣除；Provider 隔离流中的使用只是把同一 hold 内的 reserved 原子转换为 consumed，不得再次从 bucket 扣一遍。`run count` 成功准入后计入窗口且不退款，`concurrent run` 在标准 Run 终态释放，未使用 Token/费用在结算时退款，active Session 在 Session 关闭/过期且 lease fence 匹配时释放。实际用量不得超过 hold；重试、结构化纠错和 fallback 复用同一 `taskId` 与 Reservation，不能通过新 Run 绕过限额。

准入前 Gateway 展开当前 Agent Profile 的完整、无环 fallback 链，为每个允许 attempt 解析 Price Profile，并生成内容寻址 `AgentFallbackCostPlan`。`worstCaseTotalCostMicros` 必须覆盖“主模型失败后依次触发全部允许 fallback”的最大调用数、Token 与固定费之和，而不是只取最贵单次调用；user/tenant/project/scenario/global 层按该最坏总额持有，涉及的每个 Provider 层建立相应 contingent hold。Reservation 钉死 plan、完整 Price Profile digest 集合和实际已用集合；执行只能按 plan 顺序消费。任一 fallback 不在 plan、价格/模型变化、Provider contingent hold 不足或剩余总 hold 不够时，必须跳过该 fallback 并用固定降级，不得临时新建 Reservation 绕过 Task 上限。Provider 费用按这些版本化 Profile 结算，价格变化只能影响新 Reservation。达到硬上限时使用固定文本/UI 降级，不再调用模型生成错误。

MVP 的 `micros` 表示 `10^-6` 个 `settlementCurrency` 单位，币种字段先强制大写三位语法，再必须命中 Policy 钉死的 ISO-4217 Registry payload digest 或更窄环境 allowlist；仅通过正则的不存在代码拒绝。所有 Token/费用/计数 Schema 强制非负 JSON safe integer，禁止 NaN、Infinity、小数、负值和溢出。Budget Policy 钉死唯一 `ModelPriceProfileSet.payloadDigest`；准入按每个主/备 provider/model 与 Reservation 时间分别只允许命中一个半开有效区间，集合内区间重叠、空洞、ref/digest 不一致或币种不同全部 fail closed，并把 set、全部解析 Profile 与 Fallback Cost Plan digest 一起钉入 Reservation。所有 Price Profile 与 Budget settlementCurrency 必须完全相同，禁止把不同币种直接聚合。需要跨币种时必须另行冻结内容寻址 FX Profile、来源/时点/舍入和失败策略，本基线默认拒绝。Provider 返回的最终计量与账单按实际使用的 profile/token-counting digest 对账，估算和实际偏差、迟到调账及无法归属费用进入 FinOps 告警；不能只记录本地 Token 估计并声称成本准确。

Reservation TTL 过期采用带 fencing token 的单次回收；仍在运行或持有旧 fence 的 Worker 不能继续 consume/settle/release。异常回收必须区分 run hold、窗口累计量和仍存活的 Session lease，不能把已实际消费的费用/Token或仍活跃 Session 当余额退回。多数据库部署如果不能证明六层原子预留，就必须由单一强一致 Budget Authority 串行化准入，不能用最终一致计数器声称硬上限。共享 bucket 的 key、窗口算法、并发语义、价格精度、超额边界和故障恢复在 H0 冻结。

COMMAND 在领取/dispatch 前执行普通准入；一旦 dispatch，对账、Outbox 和状态查询使用独立受保护的运维预算与 `CommandReconciliationIdentity`，不能因交互额度耗尽、用户凭证过期、灾备或主体 SUSPENDED 而遗弃。该预算只允许按身份绑定的既有 `businessCommandId` 集合查询/终结，不能创建新命令。Circuit breaker 表示依赖健康，与预算拒绝使用不同错误码。H0 冻结分层配额、总容量、价格变化、成本归属与 Reservation 回收策略。

### 20.3 测试层级

1. Contract Schema 正反例。
2. Scenario State Machine 单元测试。
3. UiPlan Compiler 确定性与稳定ID测试。
4. Tool/Auth/Data Projection测试。
5. A2UI/AG-UI协议Fixtures。
6. React Renderer Conformance；X0 才增加 React/Vue 跨 Renderer Conformance。
7. 多租户、多项目、多场景隔离测试；同一 Chatbox/thread 的不同 `EntrypointScenarioBinding` 必须形成不同 `ConversationScope`，历史、PendingInterruptSet、RunLane、Surface、Action、工具和模型投影不得串场；伪造/过期 Route Assertion、客户端 `enabledScenarios` 越权、跨 Registration checkpoint/history 重放全部拒绝。
8. 重复、过期、断线、重连和恢复测试。
9. Prompt Evals与模型兼容矩阵。
10. 支付沙箱或其他可信组件边界测试。
11. 伪造客户端 capability、Surface epoch/revision/digest、locale/theme hint 和完整 DataModel 回传的拒绝测试；Theme/Localization/Profile ref/digest 必须逐级相等，双 Renderer 对同一内容寻址 Profile 执行 token、对比度、焦点、reduced-motion、locale fallback 与时间类型一致性验收。
12. Action 提交故障注入：不同 nonce 并发、Inbox 唯一领取、业务成功后崩溃、Session CAS 冲突、Outbox 未发布、结果未知和重复对账。
13. Agent 尝试调用 `COMMAND` 或任何 `TRUSTED_SERVICE` 工具、Adapter 绕过 Tool Gateway 和模型投影越界的拒绝测试。
14. Interrupt 终态、内容寻址 State/Messages Snapshot、非空唯一 ID、新 Run 顶层 `resume[]` 全覆盖、responseMode 与 allowCancellation 正交的 resolved/cancelled 合法联合、同 `ConversationScope` open Set partial-unique + 串行化锁域、open 时 TEXT/ACTION/SYNC 全阻塞，以及“规范 NormalizedResumeEntry/Envelope → 有损 ModelSafeResumeProjection → 强绑定 ModelInput”单向证据链、RunAdmissionCreation + RunEventJournal initial head + consumed CAS 同事务、Event Record ref/digest hash chain 先存后发/序号连续/同 journal+run/单终态封口、SurfacePublication 强绑 sealed Head，以及 gap/cross-journal/head-mismatch/崩溃/重复/过期/跨租户/跨 Registration/错误状态版本和跨实例负例。
15. Activity cumulative replacement、重复/乱序/同序不同 digest、staging 中间通知不可见、Apply/mount/swap/ACK 丢失故障、Portal/autoFocus/aria-live/全局副作用、尺寸测量、dirty barrier、旧 handle 只读与 LKG/resync 测试。
16. Catalog Runtime Plugin、Pure Function 副作用拒绝、Component/Child/Binding/Action 结构 Schema；Action profile 的 `trustedCapabilityId` 与非法笛卡尔组合、模型伪造 Pair、Pair Set 外/跨 Session Catalog 选择、内容寻址 Client Capability 声明替换/过期、ValidatedCompileInput 的 Plan/ViewData 置换和 Checkpoint 三摘要不一致均拒绝；`ResolvedCatalogRuntimeIdentity` 的 Catalog/Renderer/runtimePlugin 四元组必须从 Release、Pair、Session/Runtime Selection、Resolved Release、CompileInput 到 Checkpoint 逐字段相等，旧 Plugin、同 Catalog 换 Plugin、Target/Plugin 错配均拒绝；双 Renderer Fixtures 在 X0 执行。
17. Model Egress 覆盖用户输入、历史、Trusted Prompt、READ、Resume、附件、错误与 fallback；Adapter 直连网络、控制上下文泄露、伪 system 指令、最终序列化加料、跨 chunk 输出泄露和未授权输出回流全部拒绝；正反 Schema 证明所有 outputKind 只能 buffered，完整 Provider response/ModelOutput/Decision 形成前公开任何文本前缀都拒绝；请求 Egress Receipt → Provider request/response → ModelOutput → OutputDecision → 公开事件/Canonical History 的 ref/digest、attempt 唯一性和崩溃恢复必须闭合；`ModelDataProjection` 缓存按授权主体/epoch/membership/row-level receipt 隔离且命中时重验，restricted 数据跨用户复用拒绝；主/备模型完整 Fallback Cost Plan、最坏总价和 Provider contingent hold 不足时禁止 fallback。
18. Release Payload 规范化、digest、签名 scope、Profile membership、fallback 环和 tamper Fixtures；`locked_nonproduction` 进入生产/Trusted 路径必须拒绝。
19. RunIngress TEXT/ACTION/RESUME/SYNC/A2UI_ERROR 混合载荷拒绝、首次 TEXT 的服务端入口绑定、empty History Head create-if-absent、首 Record `sequence=1` 与并发 genesis、History append/RunAdmission/initial Journal 同事务、标准顶层 resume 与 sidecar 分路、open Interrupt 时 TEXT/ACTION/SYNC 全拒绝且拒绝日志按 requestKey 幂等重放、RunAdmission 重复/并发/取消、只读 Run 禁止写历史/发布；标准 A2UI client error 原样入站且不进模型，只有当前 writer lease 可形成控制报告，客户端本地失败只隔离该客户端，服务端独立复现失败才可全局 supersede，并验证固定 fallback/新 epoch 不进入 resync 死循环；用户消息与批准后的 assistant/tool 输出通过 Canonical History Head CAS、sealed Run journal 和 policy/response receipt 形成可恢复提交；业务结果与 ready Outbox 原子提交、两级 Outbox 的 ready/claimed/projected/published/superseded 状态联合、claim lease 接管、事件日志封口与终态 event digest、通知重复/丢失/提交后崩溃、客户端 sync 恢复、禁止 Run 外 Activity/服务器伪造标准 Run、迟到 Surface/Interrupt CAS 和多 Tab writer lease 测试。
20. 内容寻址 `HostGatewaySessionContract` 的 issuer/audience、精确 Origin、Cookie SameSite/CSRF、Bearer 传输、BFF→Gateway 委托、流重连、登出/角色撤销；Registration、Deployment Admission 与 Resolved Context 的 ref/digest 不一致拒绝；Signed Artifact/Ephemeral Envelope 的 domain separation、算法 allowlist、RequestBinding、重放及凭证不进 URL/日志测试。
21. ActionEffect/ExecutionBoundary 正交分支、Action Router 漏截获 fail closed、Action Run 完整生命周期；只有 `COMMAND` 有 businessCommandId/Commit/Capability Certification，`TRUSTED_HOST` launch 单独验证。
22. Business Command Certification 的重复 ID/不同 payload、去重窗口、结果查询、外部成功响应丢失、认证过期和降级测试。
23. Command Ledger 的 ACTIVE/DR/offboarding 三类对账身份、旧主 fencing、Fence high-watermark 重启/回退/分区、PITR、外部成功本地未提交、恢复期重试与先对账后开放写入故障演练。
24. 签名 Offboarding Request、逐状态 predecessor/必填/禁止字段、Suspend 与 dispatch 竞争、旧 Worker 复活、Journal 延迟和 commandScopeEpoch fence；pending Command drain、`command_pending/data_retention_only` Hold 转换、`ERASURE_PAUSED_LEGAL_HOLD` 前进支线、Receipt generation/predecessor、Hold 到期实际删除后才最终 ERASED、Erasure Success/Failure 联合、版本化 Dataset Manifest、Provider/客户端缓存回执、详细证据过期后 permanent fence 仍有效/可续签验证、共享制品引用，以及“早于擦除的主库+缓存同时回退”后从独立 Authority 补齐 Tombstone、未补齐前拒绝读写的恢复演练。
25. Pilot `pilot_basic` 预算只验证单任务上限、tenant/provider 并发、真实用量/费用和固定超限 fallback；H0 激活 `production_full` 后才验证 Budget Reservation 并发、hold→consume/settle→release、Run Reservation 到六层 `SessionQuotaAllocation` 原子转移、Session/Lease 双向外键与完整集合、主/备 Provider 最坏成本/contingent hold、流式超额、重试/fallback 共用预算、Price Profile Set 区间重叠/空洞/币种 Registry/安全整数、旧 fence 泄漏回收和额度耗尽后对账继续。
26. Basic Signed Offline Bundle 验证签名、闭包、SBOM/许可证、撤销快照和 inventory；只有发行 Profile 选择 High-Assurance Offline Channel 时，才验证 Install State Authority locator/attestation 的 initial/successor 联合、签名 preimage、旧磁盘恢复、墙钟回退、代际/闭包/过期/受限模式。两者均验证签名 `ArtifactLifecycleRecord` 的 current/superseded/revoked/EOL 状态、例外和安装拒绝。H0 另验证 PartitionControlRoot Bootstrap 的一次 genesis/独立 journal、无摘要闭环的 successor+双签 proof 原子 CAS、全部新 SignedControlScope 正反 Schema、常规 old_root_cas 禁止修改 Authority、每个 Root transition 与 normal Fence root digest 同事务前进、Root 之上的 MigrationFence Authority `normal→frozen→quiesced→normal` CAS、所有真实 egress/offboarding/erasure/restore 边界动态拒绝旧 root/fence epoch、`Frozen Fence → ACK/ACK Set/High-watermark → Quiesced Fence → Proof` 无摘要环顺序、Bootstrap 钉死 RequiredMigrationComponentSet 及缺失/额外 ACK 拒绝、Domain Snapshot/Quiescence ACK Set/High-watermark Manifest 精确集合、High-watermark `migrate/remove` 源水位与 `add` successor genesis 水位正反例、Deployment Authority `migrate/add/remove` 联合与全局 Authority 只 migrate、分 domain Authority migration 在 freeze 下转移 head/fence/high-watermark/Tombstone 并受新旧 Authority + Root 三方证明、中断/签名取消/旧 Worker 复活故障，Root rekey/PITR/旧 Journal 联合恢复/旧 Profile 复活/跨 Registration 一致性，Deployment/Business/Offboarding 三类 Activation Authority 的 current-head 回滚/分叉/分区、外部 Drain Policy 上限、跨币种拒绝与账单对账。
27. 可观测性负载测试：Audit/Log 可携带完整关联 ID，Trace 仅受控采样，Metric 标签只允许有限维度；高基数字段必须进入 exemplar/Trace Link，禁止成为时序标签，并验证 tenant/user/thread/run/surface/action/command 数量增长时的基数、成本和查询退化上限。
28. 扩展契约测试：Collection Binding 验证 definition/manifest 唯一、相对路径、数值 index 绝对指针、稳定 item key、重排与 Draft 身份；Presentation 验证 Requirement 到唯一 Theme/Localization/i18n/Renderer Profile 的满足关系；ModelData 共享验证签名 Authorization 的 Data Owner、范围、分类、有效期与撤销。未知 collection、缺 Presentation 解、缺共享授权或能力不匹配均 fail closed，且新增场景/Renderer/Agent/Presentation Host 不得让既有 Fixtures 回归。
29. 项目接入契约测试：Business Port/Binding 的 ref+digest、effect 与认证证据；Gateway READ Assembly 的唯一节点/槽位、DAG 无环、依赖与 read-output 等价、required/optional、deadline、主体私有缓存、snapshot token、Evidence→ViewData 单向摘要链；多 COMMAND Assembly、隐藏写 fan-out 与迟到 stateVersion 全拒绝。Host Component 验证 Semantic Schema 禁止逃逸字段、Binding/Action Slot 唯一映射、Registration binding、构建期安装、网络/存储/全局副作用为零，以及 Extension/Adapter/Runtime Plugin/Catalog Identity/CompilerTarget/Conformance 的精确闭包。基础正例与反例以 [Project Integration Schema/Fixtures](contracts/) 为起点；真实 Pilot 仍需连接实际 API 与最终构建制品重新取证。

## 21. 建议物理结构与技术选型

### 21.1 项目结构

以下目录只代表 Build 路线候选结构，不是 `assemble/adopt` 的强制产物；后两者由已批准的 Route Contract 给出最小物理结构：

```text
a2ui-mesh/
├── README.md
├── docs/
│   ├── architecture.md
│   ├── product-validation.md
│   ├── project-integration-v1.md
│   └── contracts/                    # 机器 Schema、Gate 契约与内容寻址正反 Fixtures
├── packages/
│   ├── contracts/                   # Runtime-neutral Schema/类型/内容寻址
│   ├── project-integration/         # Port/Binding/Assembly/Extension 严格校验边界
│   ├── business-runtime/            # 授权 READ、DAG/项目 BFF Assembly 与 Evidence
│   ├── scenario-runtime/            # Entry/Conversation/Session/Surface/Action 状态权威
│   ├── agent-runtime/               # ModelData/Prompt/Adapter/Egress/Output Policy 边界
│   ├── gateway-core/                # Scenario/Validator/Assembly/Compiler 内部模块
│   ├── conversation-runtime/        # History/Run/Surface 对话状态
│   ├── generative-ui-core/          # Plan Validator/Normalizer/Compiler
│   ├── semantic-catalog/            # React/Vue 共用可执行语义 API
│   ├── react-antd/                  # Bridge/Store/Commit Gate/Renderer
│   └── vue-element/                 # Vue/Element Renderer Adapter
├── apps/
│   ├── mesh-gateway/                # 生产中立、部署期组装的服务边界
│   ├── demo-gateway/                # 私有 Demo 服务
│   ├── demo-business-api/           # 私有 Demo REST 数据
│   └── react-demo/                  # 私有 Host-only 浏览器
├── tests/fixtures/conformance/        # 无业务词汇的协议/Renderer 技术输入
└── deploy/mesh-gateway/               # 基础镜像/离线构建上下文
```

当前 Assemble 实现按 `contracts`、Gateway/Scenario/Business/Agent/Command/Conversation/Generative Runtime、共享 Semantic Catalog、React/Vue Renderer 与 Host SDK 分包；业务 Scenario 不进入这些包。私有 Demo 在独立服务中组合查询和订餐 Registration，技术 Fixtures 单独位于 `tests/fixtures/conformance`。后续 `assemble/adopt` 接入不得因本节重新引入未被 Route Contract 选择的模块，也不得把 Demo 迁回平台包。

### 21.2 技术选型

| 区域 | 选择 |
|---|---|
| 主要语言 | TypeScript |
| 后端运行时 | Node.js |
| 包管理 | pnpm monorepo |
| Schema | JSON Schema + TypeScript，Zod 可作为实现工具 |
| Agent | `AgentRuntimePort`；Direct Provider Adapter 与 Mastra 候选经 Pilot ADR 选择 |
| 通信 | AG-UI |
| UI协议 | A2UI specification release 0.9.1；标准 wire discriminator 固定 `v0.9` |
| Web核心 | `@a2ui/web_core/v0_9` |
| React | React + Ant Design |
| Vue | Vue 3 + Element Plus，仅在 X0 Gate 有真实宿主需求后实施 |
| Session存储 | 首选 PostgreSQL；内存实现仅用于测试 |
| Redis | 仅在验证出分布式锁、限流或短期缓存需求后加入 |
| 测试 | Vitest + Playwright + Contract Fixtures |
| 观测 | OpenTelemetry + 选定 Agent Adapter 的可选 Tracing Bridge |

### 21.3 Extension Matrix

“可拔插”指编译期或部署期受控替换，不建设统一动态 Plugin Manager：

| 扩展类型 | 形态 | 安装阶段 | 必需治理 |
|---|---|---|---|
| Scenario Pack | 内容寻址声明式数据；H0 签名 | Registry 发布 | Manifest、Schema、能力 Profile、兼容范围、Fixture、EOL |
| Agent Adapter | 可信服务端代码 | Gateway 构建/部署 | AgentRuntimePort、健康检查、Profile digest、超时/失败隔离 |
| Business Port | 默认远程版本化 API；认证的进程内模块为例外 | 宿主服务/ Gateway 构建 | Tool Schema、授权、出站 allowlist、Secret、logical operation、对账、审计 |
| ViewData Assembly | 内容寻址 READ DAG 或项目 BFF 聚合 READ | Registration/部署期绑定 | effect、依赖、deadline、必需/可选、snapshot、授权缓存、Projection、Evidence |
| Host Component Extension | 宿主信任的语义叶组件与构建期 Adapter | 宿主构建 | Props/Binding/Action Slot、纯度、Runtime Plugin、a11y、Conformance、Registration binding |
| Catalog Runtime/Renderer | 可信客户端代码 | 宿主构建 | Catalog Schema、Runtime Plugin、peer profile、Conformance |
| PresentationHost | 宿主客户端接口 | 宿主构建 | 生命周期、单一所有权、无障碍 |
| TrustedExecutionHost | 宿主预安装安全能力 | 宿主构建/原生 SDK | capability allowlist、launchCode、origin/audience、回调验证 |

每类扩展都有独立 Manifest、配置 Schema、能力、兼容范围、启动健康检查、失败隔离、下线和 EOL。第三个真实实现出现前，只使用普通 TypeScript 接口和 Registry，不抽象通用插件 SDK。

Renderer SDK 必须声明明确 `peerDependencies` 范围和命名认证 Profile，安装期检查宿主版本、运行时握手 digest；不得打包第二份 React/Vue 或绕过宿主 UI Provider。精确认证版本用于证据，兼容 peer range 用于安装，两者不能互相替代。

### 21.4 Pilot 部署拓扑与存储模型

Pilot 固定为企业网络内的中央 Gateway，而不是每个业务项目部署一套：

```text
多个宿主 SDK
→ 一个环境级无状态 Agent Gateway
→ 一个环境级 PostgreSQL
→ 各宿主业务 API / DB（仍是业务真相）
```

- Development/Test/Production 物理或账号隔离；所有表、复合主/外键、唯一索引和查询以 `TenantPartitionKey` 为前缀。任何共享多租户数据库强制 RLS/等价策略、事务级租户上下文和连接池归还清理，并测试连接复用、事务回滚及缺少租户上下文时 fail closed；只有本地物理单租户开发实例可豁免。
- Gateway 实例无本地权威状态；GatewayAuthSession、InteractionLease、RunAdmission、ScenarioSession、SurfaceCheckpoint、Inbox/Result、Command Log/Journal、Outbox、PendingInterruptSet、BudgetReservation 和 Offboarding 运行状态落 PostgreSQL 或认证的等价存储。Erasure Tombstone 可在该库保留查询投影，但权威副本必须进入第 15.5 节独立的 RPO=0 `ErasureAuthority/TombstoneJournal`，不得与会被同一次 PITR 回退的 Gateway/业务数据库共用唯一故障域。
- 默认采用数据库事务、唯一约束和显式 CAS，不依赖进程锁。Outbox Worker 使用可恢复 lease、批次去重和 at-least-once 发布；消费者按 digest/sequence 幂等。
- Gateway Schema 使用 expand-contract 迁移；回滚不得要求恢复旧业务数据结构。Pilot 只冻结非生产数据恢复边界；备份恢复演练、密钥轮换、分类 RPO/RTO 和容量预算在 Production 冻结。
- Self-hosted/客户独立部署是后续发行 Profile，不在 Pilot 同时支持。

### 21.5 分发与离线能力

在线内部发行使用公司 npm Registry、OCI/制品仓库和签名 Release Manifest。**不能访问 GitHub 不等于高保证 air-gap**：普通公司内网优先使用私有 npm/OCI Registry；需要移动介质或断网交付时使用 `BasicSignedOfflineBundle`。只有发行方明确要求离线 anti-rollback、长期撤销证明或受监管隔离环境，才启用后述 `HighAssuranceOfflineChannel`。

```text
闭包 npm tarballs
OCI image digest / image archive
lockfile 与 CertifiedRuntimeProfile
ReleaseManifestEnvelope / SBOM / LICENSE / NOTICE / provenance
Offline Trust Bundle / trusted public keys / revocation snapshot
signed bundle/kit manifest（digest / issuedAt / expiresAt；高保证分支另含 generation/trust epoch）
闭包制品 checksums / 安装后 inventory / 签名验证报告
数据库迁移与环境先决条件
安装验证、健康检查和回滚说明
```

```ts
interface BasicSignedOfflineBundlePayload {
  bundleVersion: "1";
  bundleId: string;
  releaseChannel: string;
  releaseManifestPayloadDigest: string;
  certifiedRuntimeProfilePayloadDigest: string;
  lockfileDigest: string;
  artifactInventoryDigest: string;
  provenanceDigest: string;
  sbomDigest: string;
  licenseNoticeBundleDigest: string;
  trustBundleDigest: string;
  revocationSnapshotDigest: string;
  migrationBundleDigest: string;
  verifierProfileDigest: string;
  installationReportSchemaPayloadDigest: string;
}

type BasicSignedOfflineBundle =
  SignedArtifactEnvelope<BasicSignedOfflineBundlePayload> & {
    scope: "a2ui-basic-offline-bundle-v1";
  };

interface OfflineReleaseKitBase {
  assurance: "high_assurance_anti_rollback";
  kitId: string;
  releaseChannel: string;
  releaseManifestPayloadDigest: string;
  certifiedRuntimeProfilePayloadDigest: string;
  lockfileDigest: string;
  artifactInventoryDigest: string;
  provenanceDigest: string;
  sbomDigest: string;
  licenseNoticeBundleDigest: string;
  trustBundleDigest: string;
  trustSnapshotEpoch: NonNegativeSafeInteger;
  migrationBundleDigest: string;
  verifierProfileDigest: string;
  requiredInstallStateAuthorityProfileDigest: string;
  maxOfflineAt: string;
}

type OfflineReleaseKitPayload =
  | (OfflineReleaseKitBase & {
      kitGeneration: 1;
      predecessorKitPayloadDigest?: never;
    })
  | (OfflineReleaseKitBase & {
      kitGeneration: PositiveIntegerAtLeast2;
      predecessorKitPayloadDigest: string;
    });

type OfflineReleaseKitEnvelope =
  SignedArtifactEnvelope<OfflineReleaseKitPayload> & {
    scope: "a2ui-offline-release-kit-v1";
  };

interface OfflineInstallStateAuthorityProfilePayload {
  profileId: string;
  authorityId: string;
  authorityLocator: string;
  monotonicStateRef: string;
  stateHeadKeyDerivation: "installation_id_plus_release_channel";
  issuerTrustPolicyDigest: string;
  attestationVerifierProfileDigest: string;
  attestationKeySetDigest: string;
  rollbackResistance:
    | "hardware_monotonic_storage"
    | "external_append_only_attested_log";
  trustedTime:
    | "hardware_secure_clock"
    | "external_attested_timestamp";
  stateUpdate: "compare_and_swap_generation_and_predecessor";
  consistency: "linearizable_monotonic";
  rpoSeconds: 0;
  failureDomain:
    "independent_from_host_disk_snapshot_and_application_database";
  unavailablePolicy: "fail_closed" | "restricted_no_install_or_sensitive_run";
}

type OfflineInstallStateAuthorityProfile =
  ContentAddressedEnvelope<OfflineInstallStateAuthorityProfilePayload>;

interface OfflineInstallStateBase {
  installationId: string;
  releaseChannel: string;
  authorityProfilePayloadDigest: string;
  monotonicStateRef: string;
  highestKitGeneration: PositiveSafeInteger;
  highestKitPayloadDigest: string;
  highestTrustSnapshotEpoch: NonNegativeSafeInteger;
  attestedTime: string;
  attestationEvidenceDigest: string;
}

type OfflineInstallStatePayload =
  | (OfflineInstallStateBase & {
      authorityCounter: 1;
      predecessorStatePayloadDigest?: never;
    })
  | (OfflineInstallStateBase & {
      authorityCounter: PositiveIntegerAtLeast2;
      predecessorStatePayloadDigest: string;
    });

type OfflineInstallState =
  ContentAddressedEnvelope<OfflineInstallStatePayload> & {
    scope: "a2ui-offline-install-state-v1";
    issuedAt: string;
    expiresAt: string;
    authorityAttestation: {
      verifierProfileDigest: string;
      attestationKeyId: string;
      algorithm: string;
      value: string;
    };
  };
```

`BasicSignedOfflineBundle` 只要求从信任根验证签名、Release/Profile、闭包 checksums、SBOM/许可证、撤销快照有效期和安装后 inventory/report；它适用于普通开发、测试和公司内网分发，不声称抵抗宿主磁盘回滚。`offline-kit.json` 对应的现有 `OfflineReleaseKitEnvelope + OfflineInstallStateAuthorityProfile` 明确属于 `HighAssuranceOfflineChannel`：Envelope `expiresAt` 不得晚于 payload `maxOfflineAt`，所有 ref 的内容摘要必须属于 `artifactInventoryDigest` 闭包。高保证 Kit 还必须定义漏洞修复、Trust Bundle/撤销快照更新和紧急制品撤销的带外流程。每个 installation/channel 必须先配置与 Kit 所需 profile 相等的 `OfflineInstallStateAuthorityProfile`，并从其精确 locator/state ref 读取由 TPM/硬件单调存储或外部追加式认证日志**直接出具 attestation** 的 `OfflineInstallState`；普通软件签名、本地文件、业务数据库快照和系统墙钟不能替代该证明。计数器、Kit generation 和 trust epoch 都使用规范非负 JSON safe integer；仅初始 State 的 authorityCounter=1 且禁止 predecessor，所有后继必须 counter+1 并强制 predecessor=current head。`attestationEvidenceDigest` 引用的 evidence 不得包含当前 `authorityAttestation.value`；attestation 的签名 preimage 固定为 `UTF8(scope) || 0x00 || UTF8(algorithm) || 0x00 || UTF8(attestationKeyId) || 0x00 || HEX-DECODE(payloadDigest) || 0x00 || UTF8(issuedAt) || 0x00 || UTF8(expiresAt)`，算法/key 必须属于 profile allowlist。Verifier 同时校验 installation/channel head key、authority counter、profile/locator、attestation key set、可信时间和 predecessor CAS，再比较最高 `kitGeneration/trustSnapshotEpoch`，拒绝更低代际、同代不同 digest、错误 predecessor、签名/attestation 无效、制品闭包不匹配或超过 `maxOfflineAt` 的 Kit。Authority 或可信时间不可用时必须按 profile fail closed，或进入“禁止安装、升级、模型/Trusted/COMMAND 运行”的明确受限模式；不能继续全功能运行。降级例外必须由独立 Break-glass Owner 签名、限定 installation/channel/期限并留审计，不能用恢复旧磁盘、修改本地记录或墙钟绕过。安装后 inventory digest、Kit digest 与新 Install State 一并回执，后续更新继续单调。无法获得新撤销状态时按项目离线宽限期 fail closed 或进入同样受限模式。“离线安装”不等于“离线运行”：若选择外部模型、支付或业务 API，运行时仍需要到已批准端点的网络。完全离线运行必须另行认证本地模型、模型 Profile、制品镜像和数据策略。Production Gate 只验证被发行 Profile 实际激活的 Basic 或 High-Assurance 分支，不默认要求两者同时实现。

### 21.6 资源边界

目标用户和宿主尚未冻结前，不给出虚假的固定工期。若实际团队只有 1–2 名工程师，强制收缩为 React、一个宿主、一个语言、一个 query/transactional 场景、无 Workspace、无持久 Resume、无真实 Trusted Host；不能同时承诺双 Renderer、第二场景与生产硬化。D-UX 通过后再按冻结范围估算人力、日历时间和持续维护预算。

### 21.7 平台 Operating Model、RACI 与 EOL

中央 Gateway 是持续运营责任，不只是代码制品。每个扩展和 Registration 必须有真实 Owner、升级联系人、SLO 与升级路径；H0 的责任表必须至少落实 R/A，并记录 Consulted、Informed 和值班升级渠道：

| 能力 | Responsible | Accountable | 必需协作/升级 |
|---|---|---|---|
| Gateway、SDK、核心契约、Runtime Profile、Registry | 平台工程与当班 SRE | 平台负责人 | 宿主/Scenario Owner；事故值班 |
| Pack、Recipe、Prompt Fixture、场景回归 | 场景团队 | Scenario Owner | 产品、业务 API、支持团队 |
| Business API、授权、幂等认证、业务对账 | 业务 API 团队与对账值班 | Business API Owner | 平台、业务运营、事故指挥 |
| SSO、Allowed Origin、宿主升级、主题和 fallback | 宿主工程 | 宿主 Owner | IAM、平台、支持团队 |
| Model/Data Policy、供应商区域和合规 | 模型治理与安全执行人 | 数据/安全负责人 | 法务、隐私、平台 |
| 签名、SBOM、OCI/npm、Offline Kit | Release/Supply-chain 工程 | Release Owner | 安全响应、离线部署 Owner |
| 预算、配额、价格档案与成本异常 | FinOps/平台运营 | Budget Owner | Sponsor、Provider Owner |
| 退场、擦除、例外与回执逾期 | Privacy Ops/数据 Owner | Erasure Owner | 宿主、Provider、法务 |
| 重大事故与恢复开放写入 | 事故指挥/当班 SRE | Incident Owner | Business/API/Security Owner |

同一可移植代码/Release artifact digest 从 Dev→Test→Prod 晋级，禁止按环境重新构建；环境特定 Certification、Activation、Recovery/Topology Profile 单独验证，不要求跨环境同 digest。生命周期固定为 `candidate → active → deprecated → blocked → eol`。H0 必须冻结 `minimumNoticeDays`、支持版本窗口、通知渠道、迁移/fallback、最后支持日和例外审批人；正常弃用依次通知、禁止新 Registration、禁止新 Session、等待 DRAINING、结束支持。安全紧急撤销可以绕过最短通知期，但必须由安全 Incident Owner 批准，限定受影响清单/期限，给出审计原因和安全 fallback。Gateway 与宿主 SDK 使用已认证兼容窗口，不能等生产握手拒绝后才发现不兼容；Offline Kit 另有最后支持日期、补丁 SLA 和紧急撤销渠道。

H0 将生命周期文字落实为可查询、单调的签名记录：

```ts
interface ArtifactLifecycleRecordPayload {
  artifactPayloadDigest: string;
  artifactKind: "sdk" | "gateway" | "release" | "runtime_profile" | "catalog_runtime" | "offline_bundle";
  generation: PositiveSafeInteger;
  predecessorRecordPayloadDigest?: string;
  status: "candidate" | "active" | "deprecated" | "blocked" | "eol";
  admitNewRegistrations: boolean;
  admitNewSessions: boolean;
  allowExistingSessionsToDrain: boolean;
  effectiveAt: string;
  lastSupportAt?: string;
  replacementArtifactPayloadDigest?: string;
  reasonCode: string;
  exceptionApprovalRef?: string;
}

type ArtifactLifecycleRecord =
  SignedArtifactEnvelope<ArtifactLifecycleRecordPayload> & {
    scope: "a2ui-artifact-lifecycle-v1";
  };
```

Registry 对每个 artifact 只允许一个 current generation，predecessor CAS、代际递增与状态前进失败即拒绝；`blocked/eol` 强制禁止新 Registration/Session，`deprecated` 按记录字段决定是否只允许已有 Session drain。文字通知不能替代该机器效果。

## 22. Chatbox 到 Workspace 的演进

本节 W-1–W-4 是非规范研究假设，不是承诺路线。默认产品仍是 Chatbox Only；只有真实数据越过预先冻结的触发阈值，才进入对应 Gate。

### 22.1 W-0：Chatbox Only

- 只实现 `INLINE`。
- 预留 `PresentationHost`、`PresentationDecision` 和 `scenarioSessionId`。
- 不开发Workspace持久化、标签和布局系统。

### 22.2 W-1：用户手动打开

- “在右侧打开”。
- “收回聊天”。
- 一次只允许一个活动 Workspace。
- 切换时转移单一 Surface 所有权，原位置变只读摘要。

### 22.3 W-2：规则驱动

- 表格、分页、编辑、多步骤和持续草稿进入 Workspace。
- 小卡片、一次确认和只读结果留在 Chatbox。

### 22.4 W-3：模型辅助

- 模型只输出 `recommendedTarget`、`reasonCode` 和 `confidence`。
- Presentation Policy 审核。
- 用户明确选择和安全规则始终具有更高优先级。

### 22.5 W-4：业务对象恢复

- Workspace绑定报表、审批单等业务引用。
- 重新打开时重新授权并从业务系统重建Surface。
- 是否需要多标签、分屏或协作由真实需求验证后决定。

### 22.6 Workspace 触发条件

授权 W0 前至少记录并冻结阈值：任务持续时长、可编辑字段数、分页/横向比较需求、用户在对话中反复引用同一结果的次数、滚动回找次数、移动端完成率、Chatbox 放弃率和“打开完整页面”比例。阈值当前均为 `TBD/No-Go`，由 D-UX/V0 数据确定。

先用 Chatbox 原型与右侧工作区原型做同任务对比。若用户主要问题能通过更好的 Recipe、摘要或传统页面 fallback 解决，则不建设 Workspace。即使启用 Workspace，也由 Presentation Policy 选择唯一最合适的宿主，不在 Chatbox 和右侧同时保留可操作副本。

## 23. 分 Gate 契约冻结（历史基线与外部验证）

> **新主线说明：** 本节保留旧 Draft 0.9 的产品、接入和生产门禁，因为这些边界仍约束真实 Pilot 与生产发行；它不再定义本地对话生成式实现顺序。新的本地工程 Gate 以[对话生成式 UI 架构决策 v1 第 10 节](decisions/conversational-generative-architecture-v1.md#10-实施-gate)及 Beads 根 Epic `a2m-on6` 为权威。旧 T0-A PASS 只能作为 AG-UI/A2UI、Renderer、Action 和 Checkpoint 底座证据，不能关闭 G1–G5。

对外阶段采用有向无环 Gate，而不是强制七段直线；括号内 D-UX/T0/V0/S0/X0/H0/W0 仅作为既有内部代号，不能与协议 P0/P1 风险等级混用：

```text
产品证据：Discover ──────────────────┐
技术证据：Route Decision → Wire ─────┴─→ Pilot
                                        ├─→ Limited Production（指定范围）
                                        ├─→ Reuse → Platform Scale
                                        ├─→ Vue Optional
                                        └─→ Workspace Optional → 受影响范围重新进入 Production
```

Reuse、Vue 与 Workspace 都是按证据触发的可选分支；Limited Production 不以平台规模 Reuse 为前置，但只能认证命名项目/场景/容量。任何 Vue、Workspace、Trusted 或新 COMMAND 分支改变攻击面、恢复边界或容量后，在投产前必须重新执行受影响的 Production 认证。

规范不再一次性冻结整个平台。每个 Gate 只冻结下一步必需的契约；只有当前 Gate 清单是规范性输入，后续 Gate 的字段与策略均为 `non-normative risk sketch`，到达对应 Gate 时必须重新冻结，禁止以“预留”为由提前实现。

### 23.1 Discover（D-UX）：产品与交互契约

进入真实 Pilot、业务接入或产品 Runtime 实现前必须冻结；纯技术 R0/Wire Fixture 不以本节产品证据为输入：

1. `ProductHypothesis / EntrypointHypothesis / ScenarioAdmission`：目标用户、真实任务和流程、Chatbox 入口、主动/重复使用假设、宿主/API/风险准入、业务结果和 Kill 标准。
2. `FallbackRouteContract`：传统页面或人工入口、允许携带的已验证上下文、pending/unknown outcome 展示与返回规则。
3. A/B/C/D 公平性协议、Discovery/Confirm 实验设计和 Metric Registry；订餐只作为 Fixture，除非它被正式选为真实 Pilot。
4. `EconomicHypothesis` 的 Sponsor、测试预算和停止责任；完整 ROI 在 Production 决策前完成。

### 23.2 Wire（T0）：最小线协议契约

Wire 的 0 号决策点先冻结实现无关的验收结果，再完成 `Route Decision`：认证/身份与 Action 完整性、标准 AG-UI/A2UI 往返、受控 UI、错误 fail closed、Surface 更新对用户原子可见且失败可恢复、React 宿主可用，以及依赖/定制/资源/升级成本上限。`R0` 只做纸面/依赖/许可证/上游能力筛选，可与 Discover 独立执行；仍有会改变路线的未知项时，另行授权一次性 `R1 Route Probe`，只探测差异且不得形成产品代码；路线选定并评审 `WireRouteContract` 后，`T0-A` 用 fixed recipe 打通标准 wire 与无副作用 Action；只有 build 路线且 Pilot 确需动态组合时，`T0-B` 才验证 constrained dynamic Compiler/Catalog。不得构建三套完整产品。

决策输出与后续契约固定为：

1. `assemble/adopt`：先生成并评审该路线专属 `WireRouteContract`，逐项映射上述结果及证据；只冻结该路线实际需要的 Port、状态与恢复机制，不强制实现本文的 UiPlan、权威 Registry、RunAdmission 或双缓冲类名。
2. `build`：当前设计作为默认候选；T0-A 只冻结 `TenantPartitionKey / ResolvedExecutionContext / HostGatewaySessionContract` 的 Mock 子集、精确 wire、fixed Recipe、React Catalog Runtime、一个无副作用 Action、最小 Checkpoint/commit 证据和 Fixtures。正式 Business Integration、ViewData Assembly 与 Host Component Extension 必须列入 `excludedFutureContractIds`，只输入冻结的 ViewData Fixture。`RunAdmission` 完整接管、constrained dynamic Recipe/CompositionPolicy/UiPlan/Compiler、完整 Registry/双缓冲故障矩阵属于 T0-B 或 Pilot 按需项，不能默认塞进 T0-A。
3. `stop`：不执行 Wire Spike。

替代路线仍必须证明等价的身份/Action 完整性、标准 wire、原子可见性、旧交互防护、失败恢复和可观测性；这是结果约束，不是指定实现。R0 v1 已选择 Assemble、不需要 R1；[机器决策](contracts/r0-route-decision-v1.json)、[WireRouteContract](contracts/wire-route-contract-v1.json)和[FixtureSet](contracts/wire-a-fixture-set-v1.json)已冻结。WireRouteContract 仍为 `reviewed_not_activated`，不授权实现。

T0 不冻结真实业务 Command、外部命令 Outbox/接管、完整 RunEventJournal、持久化 Interrupt、Trusted Host、Vue、离线分发或 Workspace。锁定 middleware 的 building/retrying Activity 只能作为内部进度，不能当 committed A2UI replacement；只有封口、累计、自足且摘要完整的 Checkpoint 专用 Activity type 能进入 A2UI bridge。

### 23.2.1 Local Implementation（V0-code）：完整代码但非真实 Pilot

Wire 通过后允许使用独立 `implementation_v0` Route Contract、Charter、ActivatedContractSet 和 GateActivationRecord 实现可替换平台代码与本地参考应用。该 Gate 可以实现 Business Port/Assembly、Scenario Session、Agent Adapter 接口、模型数据/输出策略、本地幂等 Command、受信 Host 接口和完整场景，但外部 SSO、真实 Business Endpoint、模型 Provider、支付 Provider 与生产基础设施必须使用明确的 Port/Adapter 边界且默认不联网。本地 deterministic/mock/reference Adapter 只能证明代码契约和恢复行为，不能证明真实 Pilot、产品价值、外部服务兼容或生产可用。

`implementation_v0` 的输出必须能够原样替换为真实 Adapter，不允许在 Scenario、Renderer 或组件中硬编码 Mock；任何真实凭证、外部调用或用户数据进入前仍须创建 `pilot` Gate。当前机器权威为 [`v0-implementation-route-contract-v1.json`](contracts/v0-implementation-route-contract-v1.json) 及其独立 Activation。

### 23.3 Pilot（V0）：真实场景契约

Wire 选定的路线必须先晋级为并通过评审的 `PilotRouteContract`；`assemble/adopt` 不能在没有新 ADR 的情况下被当前 Build 类名锁回。所有路线进入首个真实 React 宿主非生产试点时共同冻结的是结果级契约：

1. 真实 SSO、Token 续期/登出/角色撤销、多 Tab 单 writer，以及当前用户/租户/任务的可验证隔离。
2. 标准 AG-UI/A2UI 链路上唯一合法流程控制、业务真相不在 UI/模型、候选输出验证和错误恢复。
3. 模型输入最小化、Trusted Prompt、唯一模型出境、原始输出隔离与公开前 Output Policy；实际 Adapter 经 ADR 选择。
4. READ 与场景需要的 COMMAND；写入必须具备业务幂等、唯一领取、未知结果、对账和 durable Activity 交付的等价证据。
5. 版本/依赖/策略组合可复现锁定，预算、单一语言/主题/时区、Observability、真实 fallback、Suspend 与 2–4 周自然使用窗口。
6. Interrupt/Resume、Trusted Host 只在场景确实需要时冻结，否则保持关闭。

Build 路线按场景需要使用本文的 `ScenarioPack/Registration/Session/RunAdmission`、Release/Runtime/Agent Profile、ViewData/ModelData/Prompt/Input/Output Envelopes、Tool/ActionCommit/Inbox/Outbox、AgentRuntimePort 与 `ActivatedContractSet` 来证明上述结果；Pilot 默认激活 `PilotRuntimeBudgetPolicy`，不激活完整六层 RuntimeBudgetPolicy。`assemble/adopt` 由 `PilotRouteContract` 映射到所选方案的等价机制和证据，不要求复制这些类型；无法逐项映射就不能从 Wire 晋级 Pilot。

### 23.4 Reuse（S0）：多场景与多项目复用契约

复用证据矩阵至少覆盖：项目 A × 场景 1（Pilot）、项目 A × 差异场景 2（场景复用）、项目 B × 同一场景 1 和同 Pack digest（宿主复用）；若要宣称平台规模复用，还必须由项目 C 或第二独立团队运行已有场景并验证预注册的边际成本曲线与知识依赖。项目 B 只允许更换 Registration、Business API、身份/数据/展示策略和主题，不得 fork Pack 或增加项目专属协议字段。

每格记录核心 Runtime diff、宿主定制 LOC、人日、首次成功时间、缺陷、升级/回归和支持成本，并验证故障、限流、Suspend/Erasure 与数据完全隔离。仅完成项目 A 的第二场景只能宣称“多场景”；项目 B 同 Pack 通过后只能宣称“两个项目已复用”；完成项目 C/独立团队并达到成本曲线后，才能宣称“具备平台规模复用证据”。重复使用且两端均有合理语义的能力才候选晋升 Portable Core。

### 23.5 Vue Optional（X0）：Vue/Element 认证契约

只有存在真实 Vue 宿主或已承诺交付时才冻结：Element Catalog Runtime、Vue Renderer Registry、peer/CSS/theme/overlay 约束、Binding/Action/a11y/响应式 Conformance，以及与 React 共享的 Recipe/UiPlan Fixtures。不得为 Vue 分叉协议 Runtime。

### 23.6 Production（H0）：生产与分发契约

生产上线前始终冻结 `signed_production` ReleaseManifestEnvelope、信任根/provenance/SBOM，以及批准范围实际需要的多实例存储、迁移与回滚、N/N-1 兼容、密钥轮换、审计、灾备、SLO、用户/租户退场和备份擦除、分层预算/容量/circuit breaker、Operating Model/RACI/EOL、紧急撤销与 Sponsor ROI。只有 `ActivatedContractSet` 含 COMMAND 时才冻结 Command Ledger 零丢失/独立 Journal、failover fencing、恢复对账和对应 Worker；未激活 COMMAND 的范围必须反向证明命令入口、命令凭证和 Worker 不存在。发行能力只认证实际选中的在线 Registry、Basic Signed Offline 或 High-Assurance Offline 分支；持久化 Interrupt、Trusted Host、自托管与其他未激活能力同样不进入本次认证。有限生产只覆盖命名项目/场景/容量；要宣称平台规模，还须叠加 Reuse 的跨项目/独立团队证据和完整 Platform Economics Case。

`PlatformEconomicsCase` 至少包含承诺项目/场景数、固定建设成本、年度平台/安全/制品支持成本、模型与基础设施成本、实测边际接入成本、独立实现基线、量化收益、风险准备金、最大回收期和决策。只计算已有 Owner 与预算承诺的项目；Vue 未通过 X0 时不能计入 Vue 收益。采用率下降、模型价格上涨、接入工时上升和事故成本必须做敏感性分析。

### 23.7 Workspace Optional（W0）：Workspace 契约

只有第 22.6 节指标证明 Chatbox 不足时，才冻结 Surface 所有权转移、打开/收回、生命周期、恢复和持久化。拖拽、多标签、协作和任意布局不自动进入 W0。

当前 W0 仅完成本地非生产技术实现：React 与 Vue 通过同一 `PresentationOwnershipCoordinator` 在 inline/Workspace 间显式转移同一已验证 Checkpoint，参考宿主验证唯一 Action 源、失败保留 LKG、session-only 恢复与清理。该结论不修改 H0；H0 Profile 继续保持 `workspace=false`。生产影响与重新认证边界以 `docs/operations/w0-production-impact-audit.md` 为准。

### 23.8 依赖矩阵

必须锁定并记录：

- A2UI协议族和精确 npm 包版本。
- AG-UI Client 与选定 Bridge 依赖；A2UI middleware 或 Agent integration 只有实际选中时才进入认证。
- 只有 ADR 选中 Mastra 时才锁定 Mastra Core、Storage与相关Adapter版本。
- React、Ant Design、Vue和Element Plus精确认证版本。
- 浏览器、Node、TypeScript、测试工具与构建工具版本。

Peer Range 不能代替已认证精确版本。

每条依赖认证记录至少包含：

```ts
interface DependencyCertification {
  packageName: string;
  exactVersion: string;
  integrity: string;
  sourceCommit: string;
  runtimeLocation: "client" | "gateway" | "build_only";
  spdxLicense: string;
  licenseDigest: string;
  noticeDigest?: string;
  transitiveObligations: string[];
  certifiedAt: string;
  fixturesDigest: string;
}
```

R0 的 `WireRouteContract` 只冻结未安装候选包的 `DependencySnapshot`：精确版本、registry integrity、声明许可证、来源仓库、已知 source commit 与运行位置。它不能冒充本节的完整 `DependencyCertification`。T0-A 激活或关闭前必须补齐实际安装制品、transitive obligations、license/NOTICE digest、fixtures digest 与认证时间；任一结果改变路线、直接依赖数或许可边界时回到 R0，不得静默更新快照。

2026-08-12 调研过程中观察到的版本包括 `@mastra/core 1.58.0`、`@mastra/memory 1.26.1` 和 `@ag-ui/mastra 1.1.1`；这些只是调研快照，不是本项目已认证组合。正式认证还必须记录制品 integrity、源码 commit、许可证/NOTICE、客户端最低版本与 Fixtures；移动的 `main` 链接不能作为 Release 证据。

## 24. 开发门禁与验证顺序（旧路线记录）

### 24.1 当前状态

```text
旧 Draft 0.9 固定/约束式 Runtime 与项目接入契约：PASS（历史实现证据）
对话生成式 UI 架构 v1：设计修订与 G0 本地终审 PASS（P0=0、P1=0、P2=0）
新架构实现状态：CG-G1～G5 本地技术验收 PASS；Conversation、Provider Adapter、受控 READ Tool Loop、Generative UI、Guarded Workflow、React/Vue 一致性和本地生产恢复均有直接代码、Fixture 与内容寻址证据
Discover 产品假设与实验：本轮按用户要求忽略，不形成产品价值证据
R0 Route Decision：已完成，选择 Assemble；R1 不需要
旧 WireRouteContract/T0-A：已通过，只证明固定 Recipe 历史线协议与可复用安全底座
新 Beads 根 Epic：a2m-on6；G1 授权决策：a2m-on6.1.2
本地对话生成式产品代码：G1～G5 已完成；固定路由仅是私有 Demo 调试入口，旧 Recipe API 只保留兼容读取和 `fixed_fallback`
真实产品/Pilot 开发：No-Go
```

### 24.2 门禁原则

```ts
interface GateExecutionCharterBase {
  charterVersion: "1";
  gateId: string;
  hypothesisVersion: string;
  hypothesisRef: string;
  hypothesisPayloadDigest: string;
  owner: string;
  accountable: string;
  approvedBy: [string, ...string[]];
  inputEvidence: Array<{ ref: string; payloadDigest: string }>;
  authorizedDeliverables: [string, ...string[]];
  explicitlyExcludedWork: [string, ...string[]];
  maxCalendarDays: number;
  maxPersonDays: number;
  cashBudgetMinorUnits: NonNegativeSafeInteger;
  budgetCurrency: Iso4217Currency;
  maxIterationCount: number;
  maxRouteProbeCount: number;
  successCriteriaRef: string;
  successCriteriaPayloadDigest: string;
  stopConditionsRef: string;
  stopConditionsPayloadDigest: string;
  evidenceRepositoryRef: string;
  authorizedAt: string;
  expiresAt: string;
}

type GateExecutionCharterPayload =
  | (GateExecutionCharterBase & {
      gateType: "discover";
      routeDecisionRef?: never;
      routeDecisionPayloadDigest?: never;
      routeContractRef?: never;
      routeContractPayloadDigest?: never;
      activatedContractSetRef?: never;
      activatedContractSetPayloadDigest?: never;
    })
  | (GateExecutionCharterBase & {
      gateType: "route_probe";
      routeDecisionRef?: never;
      routeDecisionPayloadDigest?: never;
      routeContractRef: string;
      routeContractPayloadDigest: string;
      activatedContractSetRef: string;
      activatedContractSetPayloadDigest: string;
    })
  | (GateExecutionCharterBase & {
      gateType: Exclude<GateType, "discover" | "route_probe">;
      routeDecisionRef: string;
      routeDecisionPayloadDigest: string;
      routeContractRef: string;
      routeContractPayloadDigest: string;
      activatedContractSetRef: string;
      activatedContractSetPayloadDigest: string;
    });

type GateExecutionCharter =
  ContentAddressedEnvelope<GateExecutionCharterPayload>;
```

- D0 只修订设计、契约草案和评审记录，不写产品代码。
- 后续每个 Gate 都需要单独明确授权；R0 技术选路不自动授权 Wire，Wire 技术通过也不自动授权 Pilot。
- 每个 Gate 都有独立范围、成功标准和停止条件，禁止为了后续愿景提前夹带 Vue、第二场景或 Workspace。
- 任何会产出代码、部署或真实用户数据的 Gate/Probe 在开始前必须有未过期的 `GateExecutionCharter`；Discover-Discovery 与 Discover-Confirm 在第一位参与者进入前分别冻结独立 Charter。Charter 的假设、输入证据、路线决策/契约、ActivatedContractSet、成功/停止标准均使用 ref+payloadDigest；工程 Gate 再由唯一 `GateActivationRecord` 将这些摘要和精确 gateType 联合绑定。日历、人日、现金、迭代或 Probe 上限任一耗尽立即停止并提交现有证据，不能默认扩期。修改目标、路线、必需能力或成功标准必须新建 Charter/Activation 版本并重新批准。
- 测试代码必须走与未来生产一致的 AG-UI Endpoint 和核心 Port，不能通过专用 Demo 旁路证明。

### 24.3 Discover Gate（D-UX）：先验证入口与交互价值

先做 Discovery：在真实宿主壳中不提示“请使用 Chat”，观察入口发现、主动选择、任务、fallback 和上下文恢复；5–8 人只输出问题，不宣称胜出。再做 Confirm：在同一目标人群与等价平行任务上，预注册组间随机或组内难度校准/顺序平衡设计、最低样本、最大样本或序贯停止规则、最小有效差异与胜出规则，公平比较真实当前流程 A、Chat 路由 B、Chat + Recipe A2UI C，以及可完成同一终点时的纯文本 D。便利样本或未达到停止规则只能 ITERATE。

决策固定为：C 胜出且护栏通过，才可提议真实 Pilot；B 胜出则收缩为 Chat Router；D 胜出则收缩为文本助手；A 胜出则停止改变现有流程；结果不明确最多进行一次有界修订，不自动授权。R0 与纯技术 Wire 可独立取证，但不能替代产品判断；真实 P95、模型成本和生产失败率在后续 Gate 测量。

### 24.4 Wire Gate（T0）：React 最小线协议 Spike

范围：R0 只使用非用户技术证据，已经选择 Assemble，且现有证据足够、不需要 R1。任何 `assemble/adopt/build` 路线都必须先形成并评审自己的 `WireRouteContract`，再以独立 `wire_a` Charter、ActivatedContractSet 和 GateActivationRecord 开始 T0-A。技术 Wire 不要求先补录旧原型或 5–8 人结果，但所有路线都不接真实模型、业务写入、持久化 Interrupt、Trusted Host、Vue 或 Workspace，也不能据此宣称产品价值或进入 Pilot。

所有 route-specific contract 必须验证：

1. Mock 身份的 Origin/CSRF 与 Action 身份完整性，伪造/过期客户端输入 fail closed。
2. T0-A 只验证精确 AG-UI/A2UI wire、React + Ant Design 的 fixed Recipe 受控 UI 和一个无业务副作用 Action 往返；使用冻结 ViewData Fixture，三类正式项目接入契约均不激活。
3. Surface 更新对用户原子可见；重复、乱序、摘要冲突、非法 Catalog/Graph/Binding 与旧交互不能造成误提交。
4. apply/mount/切换失败可恢复，Overlay/焦点/a11y 等隐藏副作用受控，且资源和定制成本不越过冻结上限。
5. 同一生产 Endpoint 完成往返，不重写或分叉 A2UI 协议/Binding 语义；Build 默认复用 `@a2ui/web_core/v0_9`，assemble/adopt 使用所选方案已认证的等价实现。

T0-A 只实现同步/本地事务与最小累计 Checkpoint，不要求外部 COMMAND、takeover、完整 RunEventJournal、两级 Outbox 或全故障矩阵。只有 `build` 路线、真实 Pilot 需要动态组合且 T0-A 已通过时，才可在独立 `wire_b` Charter 下执行 T0-B，验证 constrained dynamic Recipe/CompositionPolicy/受限 UiPlan/Compiler、Catalog Runtime Identity、必要 Registry 与动态失败降级；Staging/LKG 只验证 Pilot 实际需要的故障边界。`assemble/adopt` 可以用不同内部机制，但必须在 WireRouteContract 中逐项给出等价证据。任一路线无法满足结果约束时停止并重新评审，不进入 Pilot。

### 24.5 Pilot Gate（V0）：真实 React 宿主纵向试点

前提：Discover 已通过首场景准入，且 Discover-Confirm 按预注册规则证明 C 相比最佳适用基线胜出并满足护栏；已经选定真实用户、任务、React 宿主、产品/业务/API Owner。Wire 已选定 Build/Assemble 路线并通过，且 `WireRouteContract` 已晋级为逐项覆盖 Pilot 共同结果的 `PilotRouteContract`；当前 `ActivatedContractSet` 与 `pilot` GateExecutionCharter 已评审。`assemble/adopt` 不得在未重做路线 ADR 的情况下被迫引入 Build 类名。Pilot 必须使用版本化非生产 Business Port，具备接近真实的认证、权限、错误、延迟与 fallback 契约；可验证替身只用于 Discover。首场景默认优先查询+选择+草稿/低风险提交，不因订餐 Fixture自动选择事务型。

范围：在非生产环境接入真实 SSO、一个经 ADR 选择的模型 Adapter 和真实 Business Port；只实现 `ActivatedContractSet` 列出的场景必需能力。Build 路线的项目接入默认上限为一个版本化 Business Port、一个确定性 ViewData Assembly、零个 Host Component Extension；基础 Catalog 有书面语义能力缺口时，才能新建 Charter/Activation 版本加入最多一个 React-only host extension。所有路线证明身份/授权、受控 UI、模型出入境、Pilot basic budget、fallback、审计和自然使用证据；COMMAND 必须先证明业务幂等、唯一领取、durable 投影、未知结果和对账。`assemble/adopt` 依其 PilotRouteContract 提供等价证据，不要求复制本文类名。

通过标准：

1. 按产品 Metric Registry 预注册真实任务结果：优先使用同期并行对照；不可随机时只可使用已冻结且证明口径可比的历史/队列基线。无法校准时只报告绝对表现和采用证据，不重复宣称 C 胜出。
2. 重复/越权业务写入为 0，错误可 fallback，未知结果不诱导重复提交。
3. Agent 只能使用允许的 READ Tool；COMMAND 与任何 TRUSTED_SERVICE 调用由状态机与 Action Gateway 发起。
4. 实测延迟、模型成本、接入工时和运行预算不越过冻结护栏。
5. 在 2–4 周受控窗口记录有效曝光、主动开始、7/14 日重复使用、传统页面回退和支持工单；重复使用只以自然发生的 Eligible Event 为分母，安排的复测任务单列，并预先冻结 cohort、入组窗和晚入组删失规则。

未通过则迭代或停止，不进入第二场景、Vue 或 Workspace。

Pilot 通过后只产生“可分别提议 Limited Production、Reuse、Vue 或 Workspace”的资格，不要求按固定顺序全部执行，也不自动授权任一分支。Limited Production 可以先于 Reuse，但不能声称平台规模；Vue/Workspace 若在生产认证后加入，必须让受影响范围重新进入 H0。

### 24.6 Reuse Gate（S0）：多场景与多项目复用

证据矩阵固定为：项目 A × 场景 1（Pilot）、项目 A × 差异场景 2（场景复用）、项目 B × 同一场景 1/同 Pack digest（宿主复用）。项目 A × 场景 2 可按新场景需求新增经评审的 Recipe/Catalog 能力；项目 B × 场景 1 只允许变化 Registration、Business Binding、身份/数据/展示策略、主题和已认证宿主适配，不得修改 Recipe、fork Pack、增加项目专属协议字段或修改 Gateway 主链。如要宣称平台规模复用，项目 C 或第二团队重复已有场景并达到预注册边际成本曲线是强制证据。

通过标准：每格的核心 diff、定制 LOC、人日、首次成功时间、缺陷、升级与支持成本满足预注册阈值；跨项目数据、Session、Surface、预算、故障、限流和退场串扰为 0。只完成项目 A 第二场景只能宣称多场景；项目 B 同 Pack 通过后只能宣称两个项目已复用；项目 C/独立团队通过后才可宣称具备平台规模复用证据。

### 24.7 Vue Optional Gate（X0）：按需 Vue/Element 兼容

触发条件：存在真实 Vue 宿主、明确负责人和交付承诺。复用已冻结的 Recipe/UiPlan 与 Portable Core Fixtures，实现 Element Catalog Runtime 和 Vue Renderer Adapter；复杂能力可使用 Renderer Catalog Family，不强求最终 A2UI 字节相同。

通过标准：Schema、Binding、Action、状态、键盘、无障碍、主题和响应式降级语义一致，不分叉协议 Runtime。若维护成本不成立，产品范围保持 React，不以扩展 Runtime 掩盖问题。

### 24.8 Production Gate（H0）：生产加固与企业分发

只有 Pilot 达标且获得明确上线授权，才验证该发行范围实际激活的多实例、密钥、升级、签名、SLO、模型出境、分发 Profile 和安全审计。`LimitedProductionGO = Base Technical PASS + Security/Data PASS + Activated Capability PASS + Selected Distribution Profile PASS + Operating Model Ready + 该有限范围 Sponsor ROI PASS`，只认证指定项目/场景/容量，不得宣传平台规模复用。只有 ActivatedContractSet 含 COMMAND 时，`Activated Capability PASS` 才要求 Command Ledger RPO/fencing/恢复对账、Outbox/Reconciliation SLO；未激活 COMMAND 时必须反向证明命令入口、凭证和 Worker 不存在。只有选择 Basic/High-Assurance Offline 分发时才认证对应 Offline 分支，在线 Registry 不实现 Offline Kit。`PlatformScaleGO` 还必须叠加 Reuse Gate 的项目 B 证据、拟宣称规模对应的项目 C/独立团队成本曲线，以及 Sponsor 签署的 Platform Economics Case。所有范围仍覆盖其实际数据的租户退场/备份擦除、对应预算容量、RACI/EOL；技术通过但 ROI 不成立时不进入生产，有限生产通过也不自动平台化。

### 24.9 Workspace Optional Gate（W0）：Workspace 决策

只有第 22.6 节真实数据证明 Chatbox 对复杂任务不足，才授权 Workspace。首期只做“用户手动打开/收回”和单一 Surface 所有权转移，不做拖拽、多标签、协作或任意布局。W0 先在非生产环境验证；若投产会改变攻击面、恢复或容量边界，必须重跑受影响的 H0 认证。H0 后新增 X0 Renderer 或 Trusted Host 也遵循同一规则。

本地 W0 技术 Gate 已通过，但不代表 Workspace 产品价值或生产上线。任何生产启用必须新建 Workspace-aware Production Activation，绑定确切 Renderer/Runtime Plugin/浏览器/容量/回滚/Owner，并重新执行受影响的 H0 认证；不得改写既有 H0 证据。

## 25. 主要风险与处置

| 风险 | 等级 | 处置 |
|---|---|---|
| 未选择真实目标用户与高频任务 | P0 | Discover 未通过前不做真实 Pilot、业务接入或产品价值声明；纯技术 Wire 必须保持冻结 Fixture |
| 实验预先要求用户使用Chat，产生入口选择偏差 | P0 | 真实宿主壳无提示发现测试 + 主动/重复使用漏斗 |
| A2UI 只是把已有表单搬进 Chat | P0 | 同任务比较真实现状、Chat Router、Recipe A2UI和可选纯文本 |
| 5–8人定性测试被误写为指标胜出 | P0 | Discovery只发现问题；Confirm预注册样本和胜出规则 |
| 方案能做但不值得自研 | P0 | R0 已选择 Assemble；Wire 只验证一条路线，不构建三套产品 |
| 同项目第二场景被误称多项目复用 | P0 | Reuse矩阵同时验证项目B使用同Pack digest |
| 没有Sponsor或ROI却进入平台化生产 | P0 | Production Economics Case与技术Gate并列通过 |
| A2UI/AG-UI包与协议版本名称混淆 | P0 | 冻结精确兼容矩阵和wire fixtures |
| Vue Renderer成熟度或投入回报不足 | P1 | Pilot 通过后，只有存在真实 Vue 宿主、负责人和交付承诺才可独立提议 X0；不以 S0 为前置，失败则保持 React |
| Scenario与Mastra Workflow形成双控制者 | P0 | Scenario 状态机唯一控制；未来 Workflow 只能经从属 Port |
| Interrupt错误复用旧 Run 或漏掉未决项 | P0 | 旧 Run 以 interrupt 终止；同 ConversationScope 新 Run 的 resume[] 覆盖全部 PendingInterruptSet |
| 并发Run/多Tab同时发布或操作Surface | P0 | RunAdmission单发布者 + Interaction Lease单writer + 发布CAS |
| Action漏截获后被合成为Agent消息 | P0 | RunIngress互斥联合；ActionRouter在消息合成前fail closed |
| Agent绕过状态机调用业务命令 | P0 | Effect与ExecutionBoundary正交；模型只见允许的READ；统一Tool Gateway |
| 两个不同 nonce 并发产生两次外部写入 | P0 | 服务端 logicalOperationKey + 唯一 Inbox/Command Log，领取后才 dispatch |
| 外部命令超时后换键重试 | P0 | 稳定 businessCommandId + unknown outcome 对账；冻结冲突操作 |
| Activity replacement 只含 delta 或 staging 产生隐藏副作用 | P0 | 累计Checkpoint、StagingSafeComponent、单次swap、失败只读与LKG/resync |
| Schema 校验通过但 Catalog 客户端不能执行 | P0 | Release 必含 Catalog Runtime、Registry、纯函数、主题和 peer 清单 |
| 同 Catalog Schema 被旧版或错误 Renderer Plugin 解释 | P0 | 内容寻址 Catalog Runtime Identity 四元组贯穿 Release、Pair、Selection、CompileInput 与 Checkpoint |
| Release 签名未覆盖实际 Runtime/模型 Profile | P0 | 规范化 Payload 签名覆盖 Runtime/Agent digest；验证 membership 后派生 Resolved Release |
| Session钉死摘要但旧 Release 数据或代码不可用 | P0 | Manifest 钉死数据；CertifiedRuntimeProfile 管代码；引用期禁止GC |
| 模型别名或参数漂移导致结果不可复现 | P0 | AgentExecutionProfile 钉死 provider/model revision/parameters/region |
| 仅靠 ID 查询导致跨租户串数据 | P0 | TenantPartitionKey 强制 Repository 前缀并加数据库 RLS |
| UiPlan膨胀成第二套低代码协议 | P0 | 限制为Recipe、Binding、Action和有限变体 |
| Prompt被误认为组件库适配器 | P0 | Prompt只见 Recipe；Catalog Resolver/Compiler/Adapter 负责组件库 |
| Workspace重新引入旧Mesh复杂度 | P1 | 当前只预留Host接口，按W-0→W-4研究假设渐进 |
| 双端追求像素一致导致成本失控 | P1 | 只认证语义、行为、a11y和响应式降级 |
| 模型输入通过历史/Resume/错误绕过字段投影 | P0 | 唯一 ModelEgressGateway；所有来源先投影并生成 Receipt |
| ModelData 投影缓存跨用户复用导致越权泄露 | P0 | 缓存键绑定授权主体、auth epoch、membership 与行级授权回执；命中时重验，restricted 禁止共享 |
| Provider流式输出在策略判断前泄露 | P0 | 原始输出隔离；ModelOutputEnvelope + OutputPolicyDecision后才公开 |
| Provider 请求、响应、公开输出与历史无法追溯到同一授权调用 | P0 | Request Receipt、Response Receipt、ModelOutput、Decision、Run Journal 与 Canonical History 形成不可变链 |
| AuthProvider占位导致会话、Origin和撤销不确定 | P0 | HostGatewaySessionContract + auth epoch + CORS/CSRF/重连契约 |
| 多菜单首条消息靠模型猜场景或历史/Interrupt串场 | P0 | 服务端 Entrypoint Binding + 签名 Route Assertion + Registration 级 ConversationScope，默认禁止跨场景共享 |
| 客户端拒绝坏 A2UI 后服务端反复重放同一 Checkpoint | P1 | 接收当前 writer 的标准 A2UI error；客户端失败只局部隔离，只有服务端独立复现才全局 supersede；错误不进模型 |
| 重复 ChoiceGroup 使用根绝对 Binding 导致组选项互相覆盖 | P0 | BindingPath 区分 root/collection item；编译保存每项 resolved absolute path 证据 |
| A2UI Action缺少平台事务与旧 Surface 防护 | P0 | Sidecar 强制 epoch/revision/digest + ActionCommitContract/Outbox/对账 |
| 远程业务API不支持幂等却注册COMMAND | P0 | BusinessCommandCapabilityCertification；不满足则READ/fallback |
| 组件因“需要多个接口”而自行发请求或持有凭证 | P0 | 组件只消费 ViewData/dispatch Action；Gateway READ Assembly 或项目 BFF 聚合，网络/存储 Fixture 必须为零 |
| Gateway 为接入方便把多个独立 COMMAND 藏进一次 Assembly | P0 | Assembly Schema 只接受 READ；一个 Action 只绑定一个可查询、幂等的业务事务边界，多写由业务系统内部事务/Saga负责 |
| 多 READ 缺少依赖、一致性与来源证据而生成错误 ViewData | P0 | 有界 DAG、required/optional、snapshot token、主体私有缓存、封口 Assembly Evidence 与 sourceRevisionSetDigest |
| 宿主组件进入 Catalog 后跨项目误启用或旧 Plugin 被复用 | P0 | Host Extension Registration binding + Extension/Adapter/Runtime Identity/CompilerTarget/Conformance 精确摘要闭包 |
| 灾备回退丢失Command Ledger导致重复dispatch | P0 | 零丢失Ledger/Journal、recovery fencing、先对账后开放 |
| Trusted Host接收模型生成URL或令牌 | P0 | 只认服务端签名、短期、一次性Launch Envelope |
| 依赖快速演进或企业许可误用 | P1 | 锁版本、审许可证、优先开源核心能力 |
| Theme/locale 只有 ID、内容漂移使双 Renderer 认证失效 | P1 | Theme/Localization 内容寻址，Registration/Release/Checkpoint 钉 ref+digest并逐 Profile 认证 |
| 时序指标携带 user/thread/run 等高基数标签导致成本失控 | P1 | 全 ID 仅进 Audit/Log/Trace；Metric 只允许有限维度与 exemplar |
| 普通内网分发被高保证离线防回滚能力拖垮 | P1 | 拆 Basic Signed Bundle 与 High-Assurance Offline Channel，只认证实际发行分支 |
| 首个技术切片一次建设生产级 Journal、Outbox、预算与灾备 | P1 | ActivatedContractSet 按 Gate 激活；T0-A 只证 fixed Recipe 线协议，T0-B/生产可靠性分阶段开启 |

## 26. 明确否决项

- 首期建设场景市场、在线插件系统或运行时远程代码。
- 为未来扩展预先建设动态 Plugin Manager；扩展先用显式 Port/Registry 与构建期包。
- 为AntD和Element Plus分别编写业务Prompt。
- 把UI库原生组件和props直接暴露给模型。
- 让 A2UI 客户端函数访问网络、存储、业务状态或产生副作用。
- 让模型直接生成所有A2UI业务流程。
- 让模型调用订单、审批、退款等 COMMAND，或任何 TRUSTED_SERVICE 工具。
- 让 Agent Adapter 绕过 ModelEgressGateway 直连 Provider，或把控制上下文、原始历史/Resume/错误拼入模型请求。
- 让 Adapter 自行增加 system 指令、完成 Provider 最终序列化，或把未经 Output Decision 的 delta 直接公开。
- 把UiPlan扩展成任意布局、脚本和数据查询DSL。
- 所有按钮点击都重新调用LLM。
- 把A2UI DataModel、AG-UI State、Agent Memory或Workspace快照当作业务真相。
- 同一Surface在Chatbox和Workspace同时可操作。
- 让两个 Tab/设备同时持有同一 Surface 的 writer lease，或让多个 Run 同时发布交互 Surface。
- 首期实现拖拽布局、多标签、协作工作台或多Agent网络。
- 自研SSE、AG-UI事件累计、A2UI MessageProcessor和Data Binding。
- 将多条 A2UI replacement 消息直接应用到已挂载的 `web_core` Processor 后再伪装成原子提交。
- 由两个并列状态机共同控制同一场景，或把Mastra Workflow Snapshot当作恢复真相。
- 复用已结束的 AG-UI Run 执行 Resume，或只提交部分未决 Interrupt 响应。
- 使用客户端 nonce 作为业务幂等键，或在领取唯一 Inbox 之前调用外部服务。
- 用 Gateway 外围缓存、Redis 或队列假装解决宿主业务 API 的幂等与灾备 exactly-once。
- 通过运行时下载 Catalog 代码，或让签名 Manifest 隐式改变已安装代码。
- 使用未钉死的模型别名、默认参数或不可审计 fallback 组成生产 Release。
- 没有项目A第二场景就宣称多场景，或没有项目B复用同一Pack就宣称多项目平台。

## 27. 推荐实施顺序

### 阶段 D0：设计修订（Draft 0.9 定向终审 PASS）

- 修正架构事实、边界、门禁和风险。
- 输出下一 Gate 所需的契约清单，不一次性设计完整平台。
- 保持产品代码No-Go。

### 阶段 Discover（D-UX）：入口与价值验证（可与技术轨道并行）

- 填写产品、入口、场景准入与初始经济假设。
- 先做无提示Discovery，再以预注册Confirm比较真实现状、Chat Router、Recipe A2UI和可选纯文本。
- 只有C胜出且护栏通过，才可提议真实Pilot；旧原型和5–8人报告不进入证据集。

### 阶段 Wire（T0）：React 最小线协议（T0-A 已单独授权）

- R0 已选择 Assemble；R1 不需要；WireRouteContract 保持不可变的 `reviewed_not_activated` 发布状态，由 [`wire_a` Charter](contracts/t0a-gate-execution-charter-v1.json)、[ActivatedContractSet](contracts/t0a-activated-contract-set-v1.json) 与 [GateActivationRecord](contracts/t0a-gate-activation-record-v1.json) 在外部精确激活。
- T0-A 只验证冻结的 Mock 身份、fixed Recipe、标准 wire、最小累计 Checkpoint/commit、基础 React/AntD Catalog 与一个无副作用 Action；完整 RunAdmission/Activity/Registry、真实项目接入和模型后移。

### 阶段 Pilot（V0）：首个真实 React 宿主

- 接入真实SSO、目标任务、经ADR选择的模型 Adapter 与业务测试环境。
- 依据场景需要实现 READ，必要时再实现 COMMAND/Interrupt/Trusted。
- 用预注册指标和2–4周主动/重复使用窗口比较，未通过则停止或收缩。

### 阶段 Reuse（S0）：多场景与多项目

- 验证项目A第二场景与项目B复用同一Pack的隔离和边际成本。
- 前者只能证明多场景；后者通过后才能宣称多项目。

### 阶段 Vue Optional（X0）：按需 Vue/Element

- 只有真实 Vue 宿主与承诺需求才实施。
- 复用 Recipe/UiPlan 与 Core Fixtures，不分叉 Runtime。

### 阶段 Production（H0）：生产加固与分发

- 完成生产存储、Command灾备、擦除、预算、RACI/EOL、SLO、签名、升级/回滚、离线分发和ROI决策。
- 非生产试点不能跳过本阶段直接宣称生产可用。

### 阶段 Workspace Optional（W0）：Workspace 演进

- 基于真实复杂任务数据，从用户手动打开开始。
- 不提前实现完整工作台。

## 28. 决策摘要

| 决策项 | 当前决策 |
|---|---|
| 产品形态 | 待 Discover 与 Reuse 分层验证的轻量 Agent UI Runtime 假设 |
| 当前交互 | Chatbox Only |
| 后续展示 | PresentationHost扩展Workspace/Fullscreen |
| 场景扩展 | 版本化Scenario Pack |
| UI生成 | 低风险状态约束式动态组合；交易关键状态固定Recipe；确定性编译A2UI |
| Prompt适配 | 只看可行 Recipe/Catalog Pair 的Recipe契约；不认识具体组件库 |
| Catalog策略 | 少量 Portable Core + 可分族的 Renderer Catalog Runtime |
| React | Ant Design Adapter |
| Vue | Pilot 通过后，有真实 Vue 宿主、负责人和交付承诺时可独立提议 Element Plus X0；不以 Reuse 为前置 |
| Agent | Direct Provider Adapter 与 Mastra 候选经Pilot ADR选择，均可替换 |
| 确定流程 | Scenario状态机唯一控制；首期不使用Mastra Workflow |
| 通信 | AG-UI |
| UI协议 | A2UI specification release 0.9.1；Wire `version`/capability discriminator 固定为 `v0.9` |
| Web核心 | 复用`@a2ui/web_core/v0_9` |
| 业务真相 | 宿主业务系统 |
| 持久化 | ScenarioSession编排检查点 + 业务对象引用；恢复时重读业务真相 |
| Release | Pilot digest-locked Manifest；Production签名Envelope + 已安装Runtime/Agent Profile |
| 部署 | 首期公司统一 Gateway；自托管与离线 Runtime 按真实约束再评审 |
| 分发 | 内部npm/制品/离线包，不依赖GitHub |
| 当前开发状态 | Wire T0-A 已通过并封存证据；真实产品/Pilot 仍须建立独立 Pilot 契约与激活记录 |

## 29. 参考资料与事实基线

本文在2026-08-13以 R0 Route Decision 重新核对官方资料，并在 WireRouteContract 冻结精确包版本、integrity 与兼容边界；T0-A 激活前仍须确认制品可取得：

- [A2UI Renderer Development](https://a2ui.org/guides/renderer-development/)
- [A2UI Catalogs](https://a2ui.org/catalogs/)
- [A2UI Defining Your Own Catalog](https://a2ui.org/guides/defining-your-own-catalog/)
- [A2UI Actions](https://a2ui.org/concepts/actions/)
- [A2UI Data Binding](https://a2ui.org/concepts/data-binding/)
- [A2UI Theming](https://a2ui.org/guides/theming/)
- [AG-UI Events](https://docs.ag-ui.com/concepts/events)
- [AG-UI State](https://docs.ag-ui.com/concepts/state)
- [AG-UI Interrupts](https://docs.ag-ui.com/concepts/interrupts)
- [AG-UI A2UI Middleware](https://github.com/ag-ui-protocol/ag-ui/tree/main/middlewares/a2ui-middleware)
- [AG-UI Mastra Integration](https://github.com/ag-ui-protocol/ag-ui/tree/main/integrations/mastra/typescript)
- [Mastra Agents](https://mastra.ai/docs/agents/overview)
- [Mastra Workflows](https://mastra.ai/docs/workflows/overview)
- [Mastra Repository and Licensing](https://github.com/mastra-ai/mastra)

## 30. 当前完成状态与下一步

R0、Wire T0-A、V0、S0、X0、H0、W0、对话生成式 CG-G1～G5 与
`A2M-ARCH-CLOSE-V1` 的本地技术实现均已完成。[对话生成式最终审计](audits/conversational-generative-final-audit.md)
和[架构收口最终本地验收](evidence/architecture-close/final-acceptance.md)把当前主链逐项绑定到代码、
契约、Fixtures、分发闭包、真实 HTTP/SSE 浏览器交互和本地恢复；当前冻结范围的本地门禁通过。
该结论不扩大任何真实 Pilot、用户价值、制品发布或生产上线声明。

后续如进入真实使用，下一步不是继续补本地 Runtime，而是单独建立真实 PilotRouteContract、Charter、ActivatedContractSet 与 GateActivationRecord，连接公司 IdP、非生产业务 Port、企业 Provider/Secret 或支付渠道并取得独立环境证据。公司 Git/Beads 远程备份仍等待批准的内部地址。订餐与业务查询的本地参考实现不代替真实目标用户、业务宿主、生产 SLO 或商业证据。
