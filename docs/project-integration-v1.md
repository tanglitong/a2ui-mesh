# Project Integration Contract v1

> 文档状态：旧接入契约已实现并通过定向终审；对话生成式迁移规则由新 ADR 接管
> 更新日期：2026-08-15
> 实施状态：本地契约、Validator、Host SDK 与参考 Runtime 已实现；尚未接入任何真实业务系统，不构成 Pilot 或生产授权

> **迁移说明：** [对话生成式 UI 架构决策 v1](decisions/conversational-generative-architecture-v1.md)是新主线。Business Port、Assembly、Host Component Extension、权限与发布闭包继续有效；固定 `Scenario Pack + Recipe` 不再是所有项目的默认入口。新项目优先登记 Conversation entrypoint、Tool/Action allowlist、可选 WorkflowGuard、UI Projection Policy 与语义 Catalog Extension；Recipe 只作为 `fixed_fallback` 或接入方主动选择的模板。
> 当前物理包、生产中立 Gateway、Host-only 浏览器与证据边界见
> [`current-architecture.md`](current-architecture.md)。

## 1. 结论

项目接入不是把业务接口或组件代码动态上传给中央 A2UI，也不是让组件自行请求接口。V1 将接入面冻结为三个相互独立、在 Registration 中联合解析的契约：

1. `Business Integration Contract`：项目提供哪些版本化业务能力，以及环境中绑定到哪里。
2. `ViewData Assembly Contract`：多个 READ 如何并行或按 DAG 聚合成一个 ViewData。
3. `Host Component Extension Contract`：项目内置组件如何以语义 Schema、Binding Slot、Action Slot 和构建期 Renderer Adapter 加入项目 Catalog。

三者的机器结构位于 [`project-integration-v1.schema.json`](contracts/project-integration-v1.schema.json)，跨制品规则由 [`project-integration-v1.validator-profile.json`](contracts/project-integration-v1.validator-profile.json) 固定版本，内容寻址测试清单位于 [`project-integration-v1.fixture-set.json`](contracts/project-integration-v1.fixture-set.json)，正反例位于 [`contracts/fixtures/`](contracts/fixtures/)。它们是设计期 JSON Schema、Validator Profile 与 Fixtures，不是已发布 SDK。

### 1.1 平台、技术 Fixture 与业务 Demo

三个层次必须保持物理隔离：

| 层次 | 位置 | 允许内容 | 禁止内容 |
|---|---|---|---|
| 平台 Runtime/SDK | `packages/*`（排除 `demo-contracts`）、`apps/mesh-gateway` | 协议、状态、验证、Renderer、Host SDK、通用扩展接口与生产中立 Gateway 组装边界 | 任何内置业务场景、Mock 记录或 Demo 组件 |
| 技术 Conformance | `tests/fixtures/conformance` | 无业务词汇的 Surface、Binding、Action、Checkpoint 与 Renderer 生命周期输入 | 用户旅程、业务状态机、Mock API |
| 私有体验应用 | `apps/react-demo`、`apps/demo-gateway`、`apps/demo-business-api`、`packages/demo-contracts` | Host-only 浏览器、订餐/查询 Demo Registration、确定性 REST 数据与可选本地 Provider | npm/通用 Gateway 镜像导入、生产凭证或真实业务调用 |

Demo 当前的订餐与业务查询只用于演示编排形态，不是平台模式枚举。React Demo 不再包含内存 Gateway、业务 Runtime 或浏览器 Scenario handlers；真实 HTTP/SSE Demo Gateway 与传统 REST Demo Business API 是私有示例进程，不是生产 Mesh Gateway。接入项目可以定义任意其他流程和语义组件，只要继续满足本契约的 Owner、数据、Action、发布和失败边界。平台分发门禁会检查 npm tarball 与通用 Gateway 构建上下文，避免 Demo 代码反向变成平台依赖。

## 2. 唯一职责边界

| 问题 | 权威 Owner | A2UI 的职责 |
|---|---|---|
| 下一步显示什么、哪些 Action 合法 | Conversation Runtime / 可选 WorkflowGuard | Agent 提出候选；服务端限制 Tool/Action、业务顺序、ViewData 与 A2UI 编译 |
| 项目接口地址、凭证和字段适配 | 项目 Integration Owner | 只从 Registration/Deployment Admission 解析已登记 Binding |
| 多个独立 READ 的并行、依赖和局部降级 | `ViewDataAssemblyContract` | 只在已验证 DAG 内执行，生成 Assembly Evidence |
| 项目特有 Join、一致性快照、跨微服务聚合 | 项目 BFF / Business Port | 将其视为一个版本化 READ Port，不知道内部服务拓扑 |
| 创建订单、锁库存、创建支付等事务 | 业务系统 | 只调用一个已认证 COMMAND Port；不串联多个写接口 |
| UI 展示、Binding 和 Action 事件 | 宿主组件 Adapter | 组件不得访问网络、存储或直接改变业务状态 |
| 业务真相和最终权限 | 业务系统 | 每次调用携带当前授权主体，由业务 API 重新授权 |

判断顺序固定为：

```text
纯 UI 状态变化              → Scenario TRANSITION
单个或多个独立查询          → READ Port / Gateway Read Assembly
项目特有聚合或一致性查询    → Project BFF 聚合 READ Port
任意业务写入或多资源事务    → 一个业务系统 COMMAND Port
宿主安全能力                → TRUSTED_HOST / TRUSTED_SERVICE
```

组件数量、接口数量或页面视觉复杂度不能改变上述归属。

## 3. 发布与环境绑定必须分离

### 3.1 可移植业务 Port 契约

`BusinessPortContract` 只描述稳定业务语义，不包含 URL、Secret 或环境：

```ts
interface Owner {
  teamId: string;
  serviceOwnerId: string;
}

type BusinessPortContract =
  | {
      contractVersion: "1";
      portId: string;
      portVersion: string;
      toolId: string;
      effect: "READ";
      executionBoundary: "STANDARD" | "TRUSTED_SERVICE";
      inputSchema: ArtifactIdentity;
      outputSchema: ArtifactIdentity;
      authorizationPolicy: ArtifactIdentity;
      dataAccessPolicy: ArtifactIdentity;
      errorSchema: ArtifactIdentity;
      owner: Owner;
      maxAttemptDurationMs: number;
      maxResponseBytes: number;
      maxRecords: number;
      resultKind: "business_data" | "view_data";
      readSemantics: {
        sideEffectFree: true;
        sameInputRetrySafe: true;
        maxAttempts: number;
        sourcePosition: "revision" | "snapshot_token" | "observed_only";
        snapshotToken:
          | { mode: "none" }
          | { mode: "issue" | "consume" | "issue_and_consume"; tokenSchema: ArtifactIdentity };
        cacheCapability:
          | { mode: "no_store" }
          | { mode: "subject_private_revalidate"; maxAgeMs: number; reauthorizeOnHit: true; staleIfError: false };
      };
    }
  | {
      contractVersion: "1";
      portId: string;
      portVersion: string;
      toolId: string;
      effect: "COMMAND";
      executionBoundary: "STANDARD" | "TRUSTED_SERVICE";
      inputSchema: ArtifactIdentity;
      outputSchema: ArtifactIdentity;
      authorizationPolicy: ArtifactIdentity;
      dataAccessPolicy: ArtifactIdentity;
      errorSchema: ArtifactIdentity;
      owner: Owner;
      maxAttemptDurationMs: number;
      maxResponseBytes: number;
      maxRecords: number;
      transactionOwner: "business_system";
      clientSideFanoutAllowed: false;
      idempotencyContract: ArtifactIdentity;
      queryByBusinessCommandIdContract: ArtifactIdentity;
      unknownOutcomePolicy: "reconcile_same_business_command_id";
    };
```

Scenario Release 只携带可移植 Tool/数据需求；Port ID、版本、输入、输出、授权、幂等和查询契约作为 Registration 解析出的内容寻址实现闭包，必须逐字段满足 Release 需求。模型、组件和浏览器不能声明或修改 Port，环境 Binding 也不能反向改变 Release digest。

`READ` 的无副作用和安全重试不是靠字段自证：进入 Pilot 前必须用认证 Fixture、重复/并发调用和真实 Egress 观测证明；无证据时 Registration 不得激活该 Port。`COMMAND` 的“一个操作”指一个逻辑操作键、一个 `businessCommandId`、一个幂等域和一个可查询结果；业务系统内部可以更新多表或执行 Saga，但 Adapter 不能隐藏两个互相独立的业务命令。

### 3.2 环境 Business Port Binding

`BusinessPortBinding` 属于项目环境，不进入可移植 Release digest：

```ts
type BusinessPortBinding =
  | {
      bindingVersion: "1";
      bindingId: string;
      partition: TenantPartitionKey;
      registrationId: string;
      environment: string;
      connector: "versioned_remote_bff";
      portContractRef: string;
      portContractPayloadDigest: string;
      endpointRef: `service-registry://${string}`;
      credentialRef: `secret://${string}`;
      audience: string;
      transportContract: ArtifactIdentity;
      requestProjection: ArtifactIdentity;
      responseProjection: ArtifactIdentity;
    }
  | {
      bindingVersion: "1";
      bindingId: string;
      partition: TenantPartitionKey;
      registrationId: string;
      environment: string;
      connector: "certified_in_process";
      portContractRef: string;
      portContractPayloadDigest: string;
      adapterArtifact: ArtifactIdentity;
      certifiedRuntimeProfilePayloadDigest: string;
    };
```

默认只允许远程 BFF。进程内 Adapter 必须由平台团队构建、审计并进入 `CertifiedRuntimeProfile`；普通项目不能通过 Registration 上传或执行代码。`partition` 必须与 Bundle、Registration、Resolved Context 逐字段相等，`environment` 必须等于 `partition.environment`；Binding 的唯一键固定为 `(partition, registrationId, bindingId)`。`endpointRef` 必须来自服务注册表，禁止任意 `http(s)` URL。`credentialRef` 只保存 Secret 位置，调用时仍使用主架构的短期工作负载身份和用户委托身份。

## 4. 多 READ 聚合契约

### 4.1 Gateway Read Assembly

只有 READ 可以进入 Gateway Assembly：

```ts
interface ViewDataRequirement {
  requirementId: string;
  effect: "READ";
  portContractRef: string;
  portContractPayloadDigest: string;
  dependsOn: string[];
  importance: "required" | "optional";
  inputBindings: Array<{
    targetPointer: string;
    source:
      | { kind: "trusted_input"; pointer: string }
      | { kind: "read_output"; requirementId: string; pointer: string }
      | { kind: "snapshot_token"; producerRequirementId: string; tokenSchema: ArtifactIdentity };
  }>;
  timeoutMs: number;
  maxAttempts: 1 | 2;
  cachePolicy:
    | { mode: "no_store" }
    | { mode: "subject_private_revalidate"; maxAgeMs: number; reauthorizeOnHit: true; staleIfError: false };
  consistencyGroup?: string;
  resultSlot: string;
}

interface SnapshotConsistencyGroup {
  groupId: string;
  mode: "same_snapshot_token";
  tokenProducerRequirementId: string;
  memberRequirementIds: [string, ...string[]];
}

interface GatewayReadAssemblyContract {
  assemblyVersion: "1";
  assemblyId: string;
  assemblyOwner: "gateway_read_assembler";
  scenarioRelease: ArtifactIdentity;
  allowedOrchestrationStates: [string, ...string[]];
  executionMode: "parallel" | "dag";
  requirements: [ViewDataRequirement, ...ViewDataRequirement[]];
  consistencyGroups: SnapshotConsistencyGroup[];
  totalDeadlineMs: number;
  maxConcurrency: number;
  outputViewDataSchema: ArtifactIdentity;
  outputProjectionManifest: ArtifactIdentity;
  requiredFailure: "fixed_error" | "host_fallback";
  optionalFailure: "explicit_unavailable_status" | "omit_if_schema_optional";
  provenanceRequired: true;
  commandsAllowed: false;
}
```

机器校验和语义校验同时强制：

- `requirementId`、`resultSlot` 唯一，所有 `dependsOn` 必须存在并形成无环 DAG。
- 每个节点的 `targetPointer` 必须唯一；根指针 `""` 只能作为该节点唯一输入绑定，禁止与子路径混用或由后续绑定覆盖。
- `executionMode=parallel` 时全部 `dependsOn=[]`；有依赖时必须使用 `dag`。
- 所有引用 Port 的 `effect` 必须是 `READ`，零个 COMMAND 是硬不变量。
- 节点的 timeout、maxAttempts 和 cachePolicy 只能收窄 Port capability；禁止 Port `no_store` 而节点启用缓存，节点 maxAge 也不得超过 Port。
- `dependsOn` 必须精确覆盖全部 `read_output` 与 `snapshot_token` 引用；不能在 Projection 中隐藏另一条顺序依赖。
- 总 deadline 不小于关键路径的最小可执行预算，单步 timeout 不得超过总 deadline。
- Required 失败只能进入登记的固定错误或宿主 fallback；不得用缺失数据继续生成正常 ViewData。
- Optional 失败必须在 ViewData 中显式标记 unavailable，或目标字段在 Schema 中确实可省略；不能伪造空业务结果。
- 输出只能通过签入 Release 的 Projection Manifest 从规范 Tool Result 生成，禁止内联脚本、表达式和动态字段映射。
- 每次执行生成内容寻址 `ViewDataAssemblyEvidence`，记录输入版本、授权摘要、每项结果/错误、开始结束时间、Projection/ViewData Schema 和所用 Contract digest；最终 ViewData 再单向引用该 Evidence。

需要跨源一致性时只能使用各 Port 共同支持、可验证的 snapshot token；token 使用专门的 `snapshot_token` 输入源，不能伪装成普通业务 `read_output`。Consumer Invocation/Receipt 必须绑定 Producer 的 token ref/digest 和 token Schema，Evidence 对同组逐项核对完全相等。没有共享 token 就必须声明为独立观察结果，不能用“请求时间接近”推断一致性。COMMAND 提交仍由业务系统对价格、库存、权限和版本重新校验。

`ViewDataAssemblyEvidence` 先于 ViewData 封口，避免摘要环：

```ts
type ReadSourcePosition =
  | { mode: "revision"; sourceRevision: string }
  | { mode: "snapshot_token"; snapshotToken: ArtifactIdentity }
  | { mode: "observed_only"; observedAt: string };

interface ReadExecutionReceiptBase {
  receiptVersion: "1";
  resolvedProjectIntegrationSet: ArtifactIdentity;
  assemblyContract: ArtifactIdentity;
  requirementId: string;
  businessPortContract: ArtifactIdentity;
  businessPortBinding: ArtifactIdentity;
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
    token: ArtifactIdentity;
    tokenSchemaPayloadDigest: string;
  };
  startedAt: string;
  completedAt: string;
}

type ReadExecutionReceiptPayload = ReadExecutionReceiptBase & (
  | {
      status: "success";
      businessResult: ArtifactIdentity;
      sourcePosition: ReadSourcePosition;
      cacheEvidence:
        | { mode: "not_used" }
        | { mode: "subject_private_revalidated"; cacheKeyDigest: string; reauthorizedAt: string; storedAt: string; expiresAt: string };
      expiresAt: string;
    }
  | { status: "denied"; code: string }
  | { status: "business_error"; code: string; retryable: boolean }
  | { status: "timeout" | "cancelled" }
);

type SourceRevisionEntry =
  | {
      requirementId: string;
      status: "success";
      readExecutionReceipt: ArtifactIdentity;
      sourcePosition: ReadSourcePosition;
    }
  | {
      requirementId: string;
      status: "typed_absence";
      readExecutionReceipt: ArtifactIdentity;
      typedAbsence: ArtifactIdentity;
    };

interface SourceRevisionSetManifestPayload {
  manifestVersion: "1";
  resolvedProjectIntegrationSet: ArtifactIdentity;
  assemblyContract: ArtifactIdentity;
  platformRunId: string;
  assemblyAttemptId: string;
  entries: SourceRevisionEntry[];
}

interface ViewDataAssemblyEvidenceBase {
  evidenceVersion: "1";
  assemblyContractRef: string;
  assemblyContractPayloadDigest: string;
  resolvedProjectIntegrationSet: ArtifactIdentity;
  registrationId: string;
  scenarioSessionId: string;
  orchestrationState: string;
  stateVersion: number;
  platformRunId: string;
  attemptId: string;
  subjectAuthorizationScopePayloadDigest: string;
  startedAt: string;
  deadlineAt: string;
  sealedAt: string;
  sourceRevisionSet: ArtifactIdentity;
  effectiveExpiresAt: string;
  projectionRef: string;
  projectionPayloadDigest: string;
  viewDataSchemaPayloadDigest: string;
  resultDisposition:
    | { mode: "normal_view_data" }
    | { mode: "fixed_error"; safeRecipe: ArtifactIdentity }
    | { mode: "host_fallback"; fallbackRoute: ArtifactIdentity };
}

type ViewDataAssemblyEvidencePayload = ViewDataAssemblyEvidenceBase & (
  | {
      nodeOutcomes: Array<{
        requirementId: string;
        importance: "required" | "optional";
        status: "success" | "denied" | "business_error" | "timeout" | "cancelled" | "typed_absence";
        readExecutionReceipt: ArtifactIdentity;
        typedAbsence?: ArtifactIdentity;
      }>;
      projectBffOutcome?: never;
    }
  | {
      nodeOutcomes?: never;
      projectBffOutcome: {
        aggregateRequirementId: string;
        resultSlot: string;
        status: "success" | "denied" | "business_error" | "timeout" | "cancelled";
        readExecutionReceipt: ArtifactIdentity;
      };
    }
);
```

Gateway Evidence 的 requirementId 必须唯一且与 Contract requirements 精确同集合；每个 Receipt 必须和该节点的 Integration Set、Port、Binding、input、toolCall 和授权证据相等。required 非 success 时 `resultDisposition` 只能是已登记的 `fixed_error | host_fallback`，不得生成正常 ViewData；全部 required success 且 optional 为 success/typed absence 时才允许 `normal_view_data`。Project BFF 使用 Contract 中固定的 `aggregateRequirementId/resultSlot`，不临时发明节点。`SourceRevisionSetManifest` 必须从最终 outcome/Receipt 规范派生：正常分支的 entry 与实际使用的 success/typed absence 精确同集合；固定错误/宿主 fallback 没有消费任何业务来源时允许 `entries=[]`，但仍须保存完整失败 Evidence。Manifest 的 Integration Set、Assembly、Run、attempt、Receipt 与 Evidence 逐字段相等，不得以一个不可解析的裸摘要代替。最终 `ViewDataEnvelope` 只引用已经封口的 Evidence ref/digest 与该 Manifest ref/digest；Evidence 不反向引用未来的 ViewData digest。单 READ 是单节点 Assembly，不建立另一条特殊数据通路。

主体私有缓存键至少覆盖 `partition + registrationId + subject authorization scope/authEpoch/membershipVersion + ResolvedProjectIntegrationSet + Port/Binding + normalizedInputDigest + policy/schema/source version`；命中时仍重新授权，不能跨用户、跨 Binding、跨输入或跨 Integration Set 复用。`timeoutMs` 是单次 attempt 上限；每次重试都必须同时满足节点与 Assembly 的绝对 `deadlineAt`，预算不足时不启动下一次。`ViewData.expiresAt` 必须等于 Evidence 的 `effectiveExpiresAt`，Checkpoint 的 `expiresAt` 不得晚于 ViewData；任一来源更早过期时取最早值。

`customer-detail` 正例的执行顺序是：`customer.get + permission.resolve + order.recent` 首轮并行；`department.get` 从 customer 业务结果取得 `departmentId`，并通过专门的 `snapshot_token` 输入取得同一 token 后执行。customer/permission 是 required，任一失败进入固定错误；department/orders 是 optional，失败只能显示明确 unavailable。最终组件只拿到一份经 Schema 验证的 CustomerDetail ViewData，看不到四个 endpoint、credential 或调用时序。

### 4.2 Project BFF Assembly

以下任一条件满足时，不使用 Gateway fan-out：

- 需要项目内部 Join、共享事务或一致性快照。
- 需要隐藏内部微服务拓扑或大量请求。
- 需要项目特有缓存、熔断、配额或数据驻留策略。
- 多个源的权限必须在同一业务边界联合判断。

此时项目提供一个聚合 READ Port：

```ts
interface ProjectBffAssemblyContract {
  assemblyVersion: "1";
  assemblyId: string;
  assemblyOwner: "project_bff";
  scenarioRelease: ArtifactIdentity;
  allowedOrchestrationStates: [string, ...string[]];
  aggregateReadPortContractRef: string;
  aggregateReadPortContractPayloadDigest: string;
  aggregateRequirementId: string;
  resultSlot: string;
  internalFanoutOpaqueToGateway: true;
  totalDeadlineMs: number;
  outputViewDataSchema: ArtifactIdentity;
  outputProjectionManifest: ArtifactIdentity;
  requiredFailure: "fixed_error" | "host_fallback";
  provenanceRequired: true;
  commandsAllowed: false;
}
```

Gateway 只验证聚合 Port 的输入输出、身份、版本和数据投影，不推断其内部接口数量。

### 4.3 多写操作绝不进入 Assembly

下面的设计在 V1 中非法：

```text
组件点击提交
→ order.create COMMAND
→ inventory.reserve COMMAND
→ payment.create COMMAND
```

项目必须提供一个业务事务边界：

```text
order.create_with_payment_attempt@1 COMMAND
→ 业务系统内部事务 / Saga
→ 按同一 businessCommandId 查询和对账
```

如果宿主不能提供该能力，Registration 必须 No-Go，或者发布显式的新状态机版本；Gateway 不得为了“接入方便”隐藏串联多个写接口。

## 5. 宿主业务组件扩展契约

### 5.1 组件扩展只描述 UI 能力

```ts
interface HostComponentExtensionManifest {
  extensionId: string;
  extensionVersion: string;
  ownerNamespace: string;
  capabilityId: string;
  capabilityVersion: string;
  portability: "host_only";
  semanticPropsSchema: ArtifactIdentity;
  semanticSchemaPolicy: {
    rootType: "object";
    additionalProperties: false;
    remoteRefs: "forbidden";
    externalChildren: "forbidden";
    escapeFields: ["callback", "className", "componentType", "html", "moduleUrl", "script", "style"];
  };
  bindingSlots: BindingSlotContract[];
  actionSlots: ActionSlotContract[];
  rendererAdapters: [RendererAdapterManifest];
  installMode: "build_time_effective_catalog";
  networkAccess: "forbidden";
  browserStorageAccess: "forbidden";
  businessStateMutation: "forbidden";
  stagingSafe: true;
  trustedCodeOnly: true;
  conformanceFixtureSet: ArtifactIdentity;
  accessibilityContract: ArtifactIdentity;
  runtimeEffectContract: ArtifactIdentity;
  maxRenderedInstances: number;
}
```

组件扩展不得携带 Business Port、endpoint、credential 或数据查询定义。组件需要数据时，由 Scenario 的 ViewData/Projection 提供；需要操作时，只触发已绑定的 A2UI Action。

语义 Props 根必须是 `object + additionalProperties:false`，禁止远程 `$ref`，并拒绝 `className/style/html/script/componentType/moduleUrl/callback` 等逃逸字段。V1 不接受组件自行声明外部 children；组合关系由 Recipe/Expansion Template 决定。宿主扩展与页面同 Realm 运行，不是真正沙箱，因此只接受宿主信任、评审并签名的代码；不可信第三方插件不在 V1 范围。

### 5.2 Binding Slot

```ts
interface BindingSlotContract {
  slotId: string;
  semanticPath: string;
  valueSchema: ArtifactIdentity;
  direction: "read" | "draft_two_way";
  allowedScopes: ["root" | "collection_item", ...Array<"root" | "collection_item">];
  required: boolean;
}
```

`semanticPath` 只定位组件自身语义 Props，不是业务 DataModel 路径。Binding Slot 不包含具体业务 JSON Pointer；Recipe/Scenario Binding 再把 Slot 映射到 root Binding 或 Collection Binding，Compiler 生成 resolved absolute-path evidence。业务组件不能自行计算或改变业务数据路径。

### 5.3 Action Slot

```ts
interface HostStandardActionProfile {
  effect: "TRANSITION" | "READ" | "COMMAND" | "CONVERSATIONAL";
  executionBoundary: "STANDARD";
}

interface ActionSlotContract {
  slotId: string;
  contextSchema: ArtifactIdentity;
  allowedProfiles: [HostStandardActionProfile, ...HostStandardActionProfile[]];
  dispatch: "client_action_bridge_only";
}
```

Slot 只声明允许的完整 Action Profile，不能把 effect 与 boundary 拆开后做笛卡尔积。`ComponentScenarioBinding` 必须把每个 Slot 精确绑定到当前 Scenario Release 中的一个 ActionDefinition ref/digest；Renderer 只能 dispatch 标准 Action，不得调用 Tool 或业务 API。

### 5.4 Renderer Adapter

```ts
interface RendererAdapterManifest {
  manifestVersion: "1";
  adapterId: string;
  adapterVersion: string;
  rendererTarget: "react_antd" | "vue_element";
  adapterArtifact: ArtifactIdentity;
  runtimePluginManifest: ArtifactIdentity;
  frameworkPeerProfilePayloadDigest: string;
  themeAdapterPayloadDigest: string;
  localizationAdapterPayloadDigest: string;
  stagingSafetyEvidencePayloadDigest: string;
  accessibilityEvidencePayloadDigest: string;
  dependencyLock: ArtifactIdentity;
  sbom: ArtifactIdentity;
  loading: "build_time_static";
  networkAccess: "forbidden";
  storageAccess: "forbidden";
  globalEffects: "forbidden";
  dynamicCode: "forbidden";
}
```

`RuntimePluginArtifactManifest` 内容寻址保存规范化文件清单（相对路径、媒体类型、字节长度、SHA-256）、唯一静态 entrypoint、完整 package、dependency lock 与 SBOM 的可加载 ref+digest，并把远程入口、符号链接和 dynamic import 固定为 forbidden。`entrypointPath` 必须恰好命中一条规范文件记录；文件路径必须唯一、按 UTF-8 字典序排列，且 `files[]` 必须与 `packageArtifact` 的规范包清单无多无少。设计期宿主组件正例还必须把 package 文件字节、lock payload、SBOM payload 和 CertifiedRuntimeProfile 的 `certifiedHostComponentExtensions` 精确投影内联到 Registry Snapshot，才能离线复算；只保存外部 URN+摘要不能宣称 semantic PASS。`HostComponentConformanceEvidence` 也必须是可加载的 ref+digest 制品，精确绑定 Extension、Adapter code、Runtime Plugin Manifest、Catalog Runtime Identity、CompilerTarget、FixtureSet 与 rendererProfile，并记录 network/storage/global effect/dynamic-code 均无访问、staging/a11y 均通过。裸摘要不能替代可重建证据。

```ts
interface RuntimePluginArtifactManifestPayload {
  manifestVersion: "1";
  pluginId: string;
  pluginVersion: string;
  rendererTarget: "react_antd" | "vue_element";
  packageArtifact: ArtifactIdentity;
  entrypointPath: string;
  files: Array<{ path: string; mediaType: string; byteLength: number; sha256: string }>;
  dependencyLock: ArtifactIdentity;
  sbom: ArtifactIdentity;
  remoteEntrypoints: "forbidden";
  symbolicLinks: "forbidden";
  dynamicImport: "forbidden";
}

interface HostComponentConformanceEvidencePayload {
  evidenceVersion: "1";
  extensionContract: ArtifactIdentity;
  rendererAdapterArtifact: ArtifactIdentity;
  runtimePluginManifest: ArtifactIdentity;
  catalogRuntimeIdentity: ArtifactIdentity;
  compilerTarget: ArtifactIdentity;
  fixtureSet: ArtifactIdentity;
  rendererProfileDigest: string;
  observations: {
    network: "no_access_observed";
    storage: "no_access_observed";
    globalEffects: "none_observed";
    dynamicCode: "none_observed";
    staging: "pass";
    accessibility: "pass";
  };
}
```

Adapter 只负责语义 props 到本地组件 props、Binding 更新和 Action dispatch。它必须满足：

- 不访问网络、Cookie、LocalStorage、业务 Store 或全局 DOM。
- 不在 mount/staging 中 autoFocus、弹 Portal、修改 `body/html` 或发 live announcement。
- 不根据文案猜 Action 意图、权限、价格、状态或组件库差异。
- Project Integration v1 只接受单一宿主 Renderer 的 `host_only` 扩展；React 项目可安装 React+AntD Adapter，Vue X0 项目可安装 Vue+Element Adapter。跨 Renderer 的 `portable_candidate` 不在本契约中偷偷晋升，只有出现真实双端需求、同一语义 Fixtures 和两端 Conformance 证据后，才允许发布显式的 v2/晋升契约并重新评审。

Catalog Runtime Identity 中的 `runtimePluginDigest` 必须等于可加载 `RuntimePluginArtifactManifest.payloadDigest`；Manifest 覆盖规范化本地 package、唯一且有序的文件路径、媒体类型、字节长度、SHA-256、dependency lock 与 SBOM，并禁止远程 entrypoint、符号链接和运行时 dynamic import。Renderer Adapter 的 `adapterArtifact/dependencyLock/sbom` 必须与 Manifest 的 `packageArtifact/dependencyLock/sbom` 逐项相等。Conformance Evidence 必须用 ref+digest 绑定 Extension、Adapter、最终 Catalog Runtime Identity、CompilerTarget 和 Runtime Plugin Manifest，而不是只证明源代码或保存裸摘要。

### 5.5 组件与场景的绑定

`ComponentScenarioBinding` 是单独制品：

```ts
type ComponentBindingMapping =
  | { slotId: string; recipeBindingId: string; scope: "root" }
  | { slotId: string; recipeBindingId: string; scope: "collection_item"; collectionBindingId: string };

interface ComponentScenarioBinding {
  bindingVersion: "1";
  bindingId: string;
  partition: TenantPartitionKey;
  registrationId: string;
  scenarioRelease: ArtifactIdentity;
  recipe: ArtifactIdentity;
  expansionTemplate: ArtifactIdentity;
  componentExtension: ArtifactIdentity;
  bindingMappings: ComponentBindingMapping[];
  actionMappings: Array<{
    slotId: string;
    actionId: string;
    actionDefinition: ArtifactIdentity;
  }>;
}
```

Extension Manifest、Scenario Binding、Renderer Adapter、Runtime Plugin Manifest 和 Conformance Evidence 一起进入项目 Effective Catalog/CertifiedRuntimeProfile。业务项目是在自己的构建中注册扩展，不是把代码注入中央 Gateway，也不允许运行时下载组件。

每份 `ComponentScenarioBinding` 必须针对其 Expansion Template 的组件 Action Slot 提供唯一 `slotId → actionId` 注入；同一映射还要进入 Expansion Template 的 `actionInjections`，两处统一使用字段名 `slotId`。`actionId` 必须存在于当前 Action Manifest且 Profile 与 Slot 完全相等。Validator 生成内容寻址 `ResolvedComponentScenarioBindingSet`，绑定完整 partition、Registration、Release、Template、Extension、Plugin/Evidence 与全部映射，并贯穿 ValidatedUiPlan、ValidatedCompileInput、Checkpoint/canonical digest；Compiler 只从该 Set 解析 Action，不读取散装 Binding。所有 `host_only` 扩展都要有 Registration 级精确绑定；同一 capability 的另一 Renderer 实现是另一份 host binding，不因名字相同自动获得跨项目或跨 Renderer 权限。

## 6. Project Integration Bundle

一个项目环境的 Registration 解析以下闭包：

```text
Scenario Pack / Release
+ BusinessPortContract[]
+ environment BusinessPortBinding[]
+ ViewDataAssemblyContract[]
+ HostComponentExtensionManifest[]
+ ComponentScenarioBinding[]
+ RuntimePluginArtifactManifest[]
+ HostComponentConformanceEvidence[]
+ Auth / Data / Presentation Policy
→ Registration Validation
→ Server Compiler Target + Client Effective Catalog
```

机器 Bundle 只保存 ref/digest 和可验证声明；环境 Secret 不进入可移植 Release。缺失引用、多解、同 ID 不同 digest、Binding 指向错误 Port/组件/Action、组件 Adapter 未安装或任一契约过期，都必须在创建 Session 前 fail closed。

`ProjectIntegrationBundle` 是发布/Registration 校验用的闭包投影，根必须携带完整 `TenantPartitionKey`。生产 Registry 中的 Port Contract、Assembly、Extension、Binding、Plugin Manifest 和 Evidence 仍分别内容寻址；Bundle 不能成为可原地修改的巨型配置。`ScenarioRegistration.toolBindings`、Assembly Binding 与 Host Extension Binding 必须全部使用 `ref + payloadDigest`，禁止只保存裸 `bindingRef`。Bundle、ComponentScenarioBinding、ScenarioRegistration 与当前 Resolved Context 的 partition/registrationId 必须逐字段相等，唯一键为 `(partition, registrationId, bindingId)`。

Schema Fixture 中用 `{ref, payloadDigest, payload}` 同时展示制品身份与声明内容；`payloadDigest` 只对规范化 `payload` 计算，不把外层 ref/digest 自身放回哈希输入。正式 Registry 可只返回 ref/digest，再按摘要解析唯一不可变 payload。

### 6.1 两阶段验证

JSON Schema 先关闭局部非法状态；随后由内容寻址 `ProjectIntegrationSemanticValidatorProfile` 执行跨制品校验，顺序固定为：

```ts
interface ProjectIntegrationSemanticValidatorProfilePayload {
  profileVersion: "1";
  validatorId: "a2ui.project-integration";
  validatorVersion: string;
  canonicalization: "RFC8785_JCS";
  digestAlgorithm: "SHA-256";
  invariantIds: [string, ...string[]];
}
```

1. 规范化并重算所有 payload digest，确认 ref 唯一解析。
2. 检查同类 ID、Binding、resultSlot、Slot 和 Renderer target 唯一；Runtime Plugin 文件路径唯一且排序，入口恰好存在一条，package/lock/SBOM 与 Adapter 逐项相等。
3. 解析每个 Binding 到同 partition/Registration 的精确 Port Contract，并核对 effect/版本，生成 `ResolvedProjectIntegrationSet`。
4. 验证 Assembly 只含 READ、DAG 无环、`dependsOn` 等于 `read_output` 来源、parallel 无依赖；节点 timeout/retry/cache 不超过 Port；snapshot producer/consumer capability 与 token Schema 相容。
5. 运行时验证 Receipt 精确绑定 Integration Set、Port/Binding/input/toolCall/授权；Gateway outcomes 与 requirements 一一覆盖，required/optional failure 与目标 ViewData Schema、Projection/Evidence/expiry 顺序一致。
6. 验证 Component Slot 到 Recipe Binding/Action Definition 唯一，Action Profile 完全相等，并生成 `ResolvedComponentScenarioBindingSet`。
7. 验证 Extension/Adapter/Runtime Plugin Manifest/Conformance Evidence/Catalog Identity/CompilerTarget/Certified Profile/客户端安装项的 ref+digest 闭包。
8. 对照 Release、Registration、ActivatedContractSet 和 Gate Charter，拒绝未激活或超出本 Gate 的制品。

Semantic Validator 不是运行任意脚本的扩展点；Profile 只选择已认证的确定性 Validator 版本与 invariant 集合。认证测试套件使用单向内容寻址 `ProjectIntegrationValidationSuiteManifest` 引用按 RFC 8785 规范化计算的 Contract Schema payload digest、Profile digest 和 Fixture 原始文件 SHA-256；Profile 不反向引用 Suite，Fixture 只引用 Profile，从而避免 `Profile → Suite → Fixture → Profile` 摘要循环。需要解析宿主组件外部制品的语义正例必须同时绑定内容寻址 `HostComponentFixtureRegistrySnapshot`，由它冻结 ActionDefinition、ExpansionTemplate、Catalog Runtime Identity、CompilerTarget、CertifiedRuntimeProfile 与客户端安装声明；Validator 禁止读取未列入该 Snapshot 的本机 Registry 状态。任一阶段失败即整体拒绝，不允许留下部分 Port、部分 ViewData 或部分 Catalog。

## 7. 运行时数据流

```mermaid
flowchart LR
    U["用户文本或 Action"] --> S["Scenario Runtime"]
    S --> A["ViewData Assembly"]
    A --> T["Tool Gateway"]
    T --> P["项目 Business Port / BFF"]
    P --> B["业务系统"]
    B --> P --> T
    T --> E["Assembly Evidence"]
    E --> V["Validated ViewData"]
    V --> C["Recipe / Compiler"]
    C --> X["A2UI Checkpoint"]
    X --> R["宿主 Catalog Adapter"]
    R --> U
    V --> M["ModelDataPolicy"]
    M --> L["Agent 可见最小投影"]
```

组件永远不位于 Tool Gateway 与 Business Port 之间。Agent 只在当前场景明确允许时看到经过 ModelDataPolicy 裁剪的结果；完整 ViewData 不因组件需要而自动进入模型。

## 8. 接入流程

### 8.1 Build 路线的 Pilot 默认 READ 接入（零自定义组件）

这是项目团队应优先执行的最小 happy path，字段入口见主架构的 [SDK 配置](architecture.md#52-sdk-配置草案) 与 [安装和注册](architecture.md#16-多项目与多场景接入)：

0. Discover/Wire 已通过，且 `PilotRouteContract + GateExecutionCharter + ActivatedContractSet + GateActivationRecord` 已冻结、签署并处于有效期内。需要新建 BFF 时，它必须已列入 `authorizedDeliverables`、预算和停止条件；复用既有 BFF 时，将其精确版本与证据摘要登记为 `inputEvidence`。未满足时不安装、编码或部署。
1. 宿主安装 `@company/a2ui-react-antd`，挂载 Chatbox，并只提交服务端登记的 `entrypointId`。
2. 产品/平台 Owner 交付已评审的 Conversation capability/Tool/Action 清单、可选 WorkflowGuard、测试环境 Registration 需求和 `entrypointId`；客户端不直接选择未经授权的能力。
3. 项目 API Owner 提供一个版本化、非生产、无副作用 READ BFF，并冻结授权、输入、输出、错误和超时语义。
4. Integration Owner 发布一个 `BusinessPortContract` 与同环境 `BusinessPortBinding`；URL 进服务注册表，Secret 只用引用。
5. 发布一个单节点 `ViewDataAssemblyContract`，把授权后的结果确定性投影为目标 ViewData；`hostComponentExtensions=[]`、`componentScenarioBindings=[]`。
6. 平台登记 Registration，唯一绑定 Pack、Port/Binding、Assembly、入口、身份、数据和 Presentation Policy。
7. 在 test 环境验证 SSO/撤销、权限、Schema、错误、timeout、fallback、业务终点和审计；只使用基础 Catalog，不执行 Extension Linker/Extension Conformance。
8. 汇总技术接入证据，只做 `Pilot Technical Admission READY | NOT_READY`；这不是 Pilot Gate GO。NOT_READY 不得开放真实用户窗口。
9. READY 后，在同一份未过期 Pilot Charter/ActivatedSet 的人数、时间、数据和 fallback 上限内开放 2–4 周受控窗口，记录自然 eligible exposure、主动开始、完成、7/14 日重复使用、传统页面回退和支持工单。
10. 窗口结束后才按完整 Pilot Gate 做 `GO | ITERATE | STOP`。技术接入完成与 Pilot 通过是两个事实；前者不能以“接口已通”代替，后者必须包含真实授权用户完成登记业务终点和自然使用证据。

最小机器示例是 [`single-read-no-extension.valid.json`](contracts/fixtures/single-read-no-extension.valid.json)。如果这条路径仍要求项目写通用 mapper 平台、自定义组件或 Runtime 代码，应停止并回到 Route Decision，而不是扩大 Pilot。

本节的 `BusinessPortContract / BusinessPortBinding / ViewDataAssemblyContract / Registration Validator` 是 **Build 路线默认类名**。`assemble/adopt` 复用同一结果级步骤：先授权、绑定真实业务能力、产生经过授权与验证的展示数据、登记宿主路由、通过 Technical Admission、运行受控窗口、最后做 Pilot 决策；但其具体 Port、Data Mapping、Extension 与验证制品必须由 `PilotRouteContract` 映射，不要求复制本文类型或建设 Build Validator。无法给出等价来源、权限、失败、过期和 fallback 证据时，替代路线不能晋级 Pilot。

### 8.2 平台验证与可选高级接入

1. 能力 Owner 发布 Conversation capability manifest，声明需要的语义 Port、UI/Model Data Projection、Binding、Action 与可选 WorkflowGuard；只有 fallback/强模板才声明 Recipe。
2. 项目 Integration Owner 为每个 Port 实现 BFF/Adapter，并发布环境 Binding。
3. 多个独立 READ 需要平台聚合时发布 Gateway Assembly；项目特有聚合则提供单一 BFF READ Port。超过默认一个 Port 的真实 Pilot 必须由 Gate Charter 明确列出数量和预算，不自动形成通用聚合平台。
4. 只有基础 Catalog 存在经确认的语义能力缺口时，项目才发布 Host Component Extension、Renderer Adapter 和 ComponentScenarioBinding。
5. 仅当 `hostComponentExtensionBindings` 非空时，Build-time Linker 才把项目扩展链接进自包含 Effective Catalog，并对该 Extension 执行附加 Conformance；零扩展场景直接使用已认证基础 Catalog。
6. Registration Validator 校验 Release、Port、Assembly、Catalog、身份、数据和 Presentation 的唯一闭包。
7. 基础 Runtime Conformance 以及所有已激活 Extension 的附加 Conformance 通过后，Registration 才能创建 Session；客户端缺少精确已激活 Runtime Plugin 时进入固定 fallback。

默认接入上限是“一个真实 Port、一个确定性 Assembly、零个自定义组件”。基础 Catalog 确有书面能力缺口时，才能在新的 Charter/Activation 版本中增加最多一个 React-only host extension；不能在 Pilot 中事后扩成通用 Plugin SDK。

### 8.3 对话生成式 UI 接入主链

业务项目不再预先选择一张固定查询页面。宿主只提交服务端登记的 `entrypointId` 和用户文本；Agent Adapter 产生的 Query/Tool/UI 候选分别经过独立可信校验，不能把自然语言或模型 JSON 直接转发给业务 API。一次 READ 型生成式交互按以下顺序执行：

1. Agent 将当前请求转换为已登记 Tool 的候选输入；Tool Input Validator 按传统 API 所需 JSON Schema 生成规范参数。
2. Gateway 通过当前环境 `BusinessPortBinding` 调用项目原有 BFF/API。业务接口仍接收普通 JSON，权限、分页、错误和业务真相仍由业务系统负责。
3. 已验证的 `ReadExecutionReceipt` 经 `ViewDataAssembly` 产生 UI Data Projection；完整接口响应不能直接进入模型或 Renderer。
4. 模型或规则只从当前认证语义 Catalog 选择组件、布局、Binding 和已登记 Action，形成不可信 `GenerativeUiPlan` 候选。
5. Validator/Normalizer/Compiler 注入服务端权威身份与 Action，输出完整累计 A2UI Checkpoint；Renderer 只接受通过 Catalog、Graph、Binding、资源预算和摘要校验的结果。
6. 后续用户消息继续使用同一 Conversation 的已提交历史与业务查询计划，可改变条件、字段或布局；每次业务调用仍重新校验输入与授权。

接入方提供的是 Business Port、Schema、权限和可选 Catalog Extension；平台提供 Conversation/Agent/Projection/Compiler/Renderer 安全链。查询、表单或流程只是接入方能力组合，不是 Mesh 固定场景。当前可执行参考见 [React 全栈 Demo 指南](../apps/react-demo/README.md)，它通过独立 Node Gateway 与 Mock Business API证明接线方式，不是生产 Agent 或业务实现。

## 9. Fixtures

| Fixture | 目的 | 期望 |
|---|---|---|
| [`single-read-no-extension.valid.json`](contracts/fixtures/single-read-no-extension.valid.json) | 默认 happy path：一个 READ、单节点 Assembly、零扩展 | Schema 与语义交叉校验通过 |
| [`customer-detail.valid.json`](contracts/fixtures/customer-detail.valid.json) | 高级组合正例：两个必需 READ、两个可选 READ、一个依赖边及 host-only 组件 | Schema 与语义交叉校验通过 |
| [`customer-detail.registry-snapshot.json`](contracts/fixtures/customer-detail.registry-snapshot.json) | 冻结高级正例所需的 Action/Template、package 字节、Lock、SBOM、Catalog/Compiler/Profile/客户端安装状态 | Registry Snapshot Schema 与语义闭包通过 |
| [`component-binding-propagation.valid.json`](contracts/fixtures/component-binding-propagation.valid.json) | Resolved Component Binding Set 贯穿 UiPlan、CompileInput、Resolved Release 与 Checkpoint | Propagation Schema 与逐字段相等校验通过 |
| [`component-binding-propagation.invalid.json`](contracts/fixtures/component-binding-propagation.invalid.json) | Checkpoint 换入另一份 Component Binding Set 摘要 | Propagation Schema PASS，语义 Validator 拒绝 |
| [`component-binding-plan-partition.invalid.json`](contracts/fixtures/component-binding-plan-partition.invalid.json) | ValidatedUiPlan 换入另一租户 partition | Propagation Schema PASS，语义 Validator 拒绝 |
| [`component-binding-release-registration.invalid.json`](contracts/fixtures/component-binding-release-registration.invalid.json) | ResolvedScenarioRelease 换入另一 Registration | Propagation Schema PASS，语义 Validator 拒绝 |
| [`host-action-injection.invalid.json`](contracts/fixtures/host-action-injection.invalid.json) | Template 注入 Action 与 Component Binding/注册 Action 不同 | Action Injection Schema PASS，语义 Validator 拒绝 |
| [`host-evidence-membership.invalid.json`](contracts/fixtures/host-evidence-membership.invalid.json) | 换入相同 digest 但不同 ref 的 Conformance Evidence | Membership Schema PASS，语义 Validator 拒绝 |
| [`multi-command-assembly.invalid.json`](contracts/fixtures/multi-command-assembly.invalid.json) | 把 COMMAND 放入 ViewData Assembly | Schema 直接拒绝 `/requirements/*/effect` |
| [`component-network.invalid.json`](contracts/fixtures/component-network.invalid.json) | 组件声明直接网络访问 | Schema 直接拒绝 `/networkAccess` |
| [`cache-escalation.invalid.json`](contracts/fixtures/cache-escalation.invalid.json) | 节点缓存超过 Port 上限 | Schema PASS，语义 Validator 拒绝 |
| [`snapshot-token-mismatch.invalid.json`](contracts/fixtures/snapshot-token-mismatch.invalid.json) | Consumer token Schema 与 Producer 不同 | Schema PASS，语义 Validator 拒绝 |
| [`partition-mismatch.invalid.json`](contracts/fixtures/partition-mismatch.invalid.json) | 同 registrationId 跨 tenant 复用 host binding | Schema PASS，语义 Validator 拒绝 |
| [`binding-partition-mismatch.invalid.json`](contracts/fixtures/binding-partition-mismatch.invalid.json) | 环境 BusinessPortBinding 来自另一 tenant | Binding Schema PASS，语义 Validator 拒绝 |
| [`outcome-coverage.invalid.json`](contracts/fixtures/outcome-coverage.invalid.json) | Evidence 重复一个 outcome 且遗漏其他 requirement | Evidence Schema PASS，语义 Validator 拒绝 |
| [`read-receipt-origin.invalid.json`](contracts/fixtures/read-receipt-origin.invalid.json) | Receipt 把 customer Port 与 department 环境 Binding 拼接 | Receipt Schema PASS，语义 Validator 拒绝 |
| [`required-read-failure.valid.json`](contracts/fixtures/required-read-failure.valid.json) | 唯一 required READ 超时，零业务来源但完整失败 Evidence | Failure Evidence Schema 与语义交叉校验通过，固定错误可恢复 |
| [`expiry-chain.invalid.json`](contracts/fixtures/expiry-chain.invalid.json) | ViewData/Checkpoint 有效期晚于来源 Evidence | Expiry Fixture Schema PASS，语义 Validator 拒绝 |
| [`runtime-plugin-entrypoint.invalid.json`](contracts/fixtures/runtime-plugin-entrypoint.invalid.json) | Plugin entrypoint 不在规范 package 文件清单 | Manifest Schema PASS，语义 Validator 拒绝 |
| [`runtime-package-file-integrity.invalid.json`](contracts/fixtures/runtime-package-file-integrity.invalid.json) | 内联 package 文件字节与声明 SHA-256 不一致 | Package Closure Schema PASS，语义 Validator 拒绝 |

正例不证明真实接口、组件或 Runtime 已实现；它只冻结接入契约。负例必须在读取 endpoint、加载 Adapter 或发起任何网络调用之前被拒绝。

## 10. Gate 边界

以下 T0-A/T0-B 是旧固定/约束式路线的历史门禁。它们不能关闭对话生成式 ADR 的 G1–G5；新实现通过 `a2m-on6` 图按 Conversation Wire、Tool Loop、Generative UI、Guarded Workflow 和生产回归分层激活。

- `T0-A` 不实现通用项目扩展 SDK；只验证一个 fixed Recipe、一个无副作用 Action 和内置 Catalog。
- `T0-A` 的 `excludedFutureContractIds` 必须显式排除正式 Business Integration、ViewData Assembly 和 Host Component Extension；输入只使用冻结的 ViewData Fixture。
- `T0-B` 只有 Build 路线且真实 Pilot 需要 constrained dynamic 时才执行；它可以使用冻结的多 READ 输出形状验证 collection/slot，但仍不激活正式 Business Port、Assembly 或 Host Extension。
- `Pilot` 才绑定一个真实非生产 Business Port、一个确定性 Assembly 和真实身份；Host Extension 默认 absent，只有基础 Catalog 的书面语义能力缺口会阻塞任务时才按新 Charter/Activation 版本加入。COMMAND 另需 Business Command Certification。
- `Reuse` 才证明同一 Scenario/组件扩展规范能降低第二项目成本；单个项目自定义组件不等于平台扩展性证据。
- `Vue Optional` 才增加 Vue Adapter；React-only 项目不创建 Vue 空壳。
- `Production` 只认证实际激活的 Port、Assembly、组件与发行分支。

本补充不授权真实 Pilot 或外部生产；它把后续项目接入的责任、数据流和拒绝规则从口头约定提升为设计契约。本地 CG-G1～G5 参考实现已经完成，真实项目仍需自己的 Pilot Gate 与环境证据。
