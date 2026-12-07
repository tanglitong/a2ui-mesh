# A2UI Mesh 架构设计方案

> 版本：2026-08-19
>
> 文档定位：说明系统分层、数据如何流动、模型输出如何受控、组件如何正确渲染
>
> 安装与接入：[《A2UI Mesh 使用与接入指南》](usage.md)
>
> 完整字段与当前状态：[架构权威索引](current-architecture.md)

## 0. 先用一页看懂

A2UI Mesh 解决的是：**让模型理解用户任务并动态组合界面，同时不把业务权限、接口调用和前端代码交给模型。**

它不是让模型生成 React、Vue、HTML 或 CSS，而是让模型在项目登记的能力范围内生成一棵“语义组件图”。系统校验后将其编译为 A2UI 消息，再由 React/Ant Design 或 Vue/Element Plus 渲染器落地。

```mermaid
flowchart LR
    U["用户自然语言"] --> D["模型理解任务"]
    D --> T["受控读取工具"]
    T --> B["传统业务接口"]
    B --> P["授权数据投影"]
    P --> G["模型规划语义组件图"]
    G --> V["校验与编译"]
    V --> R["React / Vue 渲染"]
    R --> A["用户操作"]
    A --> T
```

系统只允许模型做两类事：

1. 判断需要澄清、回答，还是建议调用一个已登记的读取工具。
2. 在已授权的数据、组件、绑定和操作清单内，提出界面组合方案。

模型不能：

- 指定接口地址、凭证或用户权限。
- 直接执行创建、修改、支付等写操作。
- 生成前端源码或任意组件属性。
- 读取未经投影的业务原始数据。
- 把候选界面直接发布到浏览器。

三个运行边界：

| 边界 | 负责什么 | 不负责什么 |
| --- | --- | --- |
| 业务前端 | 对话体验、A2UI 渲染、本地草稿、即时校验 | 模型密钥、业务权限、接口选择 |
| Mesh 服务网关 | 会话、模型、工具、投影、界面编译与发布 | 订单、库存、金额等业务真相 |
| 业务系统 | 接口、权限、事务、业务规则和数据 | 动态界面协议与跨框架渲染 |

一句话概括各自的产物：

```text
业务系统提供“可以做什么、返回什么数据”
Mesh 决定“模型可以看到什么、界面候选是否合法”
前端决定“批准后的语义组件如何用当前框架显示”
```

## 1. 架构分层

为便于理解，正文把运行主链归纳为七个步骤；仓库中的九层权威职责仍然有效，没有被合并或删除。

```mermaid
flowchart TB
    S1["1. 宿主与会话"] --> S2["2. 模型决策"]
    S2 --> S3["3. 工具执行"]
    S3 --> S4["4. 数据投影"]
    S4 --> S5["5. 界面规划"]
    S5 --> S6["6. 校验与编译"]
    S6 --> S7["7. 协议渲染与操作回传"]
    C["横向控制：身份、版本、摘要、预算、证据、恢复"] -.约束.-> S1
    C -.约束.-> S2
    C -.约束.-> S3
    C -.约束.-> S4
    C -.约束.-> S5
    C -.约束.-> S6
    C -.约束.-> S7
```

| 步骤 | 输入 | 主要处理 | 输出 |
| --- | --- | --- | --- |
| 1. 宿主与会话 | 用户消息或界面操作 | 身份、历史、运行、取消、单活跃任务 | 有序的一次运行 |
| 2. 模型决策 | 已提交历史、任务上下文、工具说明 | 澄清、回答或读取工具候选 | 决策候选或原生工具候选 |
| 3. 工具执行 | 模型候选 | Schema、权限、登记、预算校验 | 规范化调用和业务结果回执 |
| 4. 数据投影 | 授权后的业务结果 | 分别裁剪界面数据和模型数据 | 两份用途不同的数据制品 |
| 5. 界面规划 | 界面数据、语义目录、绑定、操作清单 | 生成语义组件图 | 界面计划候选 |
| 6. 校验与编译 | 候选及权威制品 | 图、属性、绑定、操作、预算、稳定标识 | A2UI 累计检查点 |
| 7. 渲染与回传 | 累计检查点 | 暂存验证、组件映射、原子切换 | 可操作界面和标准 Action |

横向控制层贯穿全部步骤。任何一个关键引用、摘要、权限版本或界面版本不一致，都应拒绝继续，而不是“尽量渲染”。

## 2. 一条消息如何变成界面

下面以“查询 2026-08-07 创建的用户，使用表格展示”为例。

```mermaid
sequenceDiagram
    autonumber
    participant U as 用户
    participant H as 前端宿主
    participant M as Mesh 服务网关
    participant L as 模型
    participant B as 业务接口
    participant R as 渲染器

    U->>H: 输入自然语言
    H->>M: 消息 + 历史游标 + 运行标识
    M->>L: 最小化历史 + 可用读取工具
    L-->>M: business.search 工具候选
    M->>M: 校验工具、参数、权限和预算
    M->>B: 普通 JSON 查询请求
    B-->>M: 授权后的业务结果
    M->>M: 分离界面数据与模型安全数据
    M->>L: 数据结构 + 语义组件目录 + 绑定清单
    L-->>M: 语义组件图候选
    M->>M: 校验、规范化并编译
    M-->>H: AG-UI 事件 + A2UI 累计检查点
    H->>R: 暂存并验证检查点
    R-->>U: 原子切换为 Ant Design / Element Plus 界面
```

主链有八个关键交接点：

1. 前端提交消息时携带当前历史游标，避免基于旧对话运行。
2. 决策模型只收到允许的上下文和工具说明。
3. 模型返回的是“候选”，服务端重新校验后才执行。
4. 业务接口仍接收普通 JSON，并执行最终权限和业务规则。
5. 同一业务结果被裁成界面数据和模型数据，二者不能混用。
6. 界面规划模型只看语义能力，不接触 Ant Design 或 Element Plus 原生属性。
7. 编译器把不确定候选变成带摘要、版本和稳定标识的确定结果。
8. 前端先在暂存区验证，全部成功后才替换当前界面。

以下各节只解释这八个交接点所需的最小契约。

## 3. 从自然语言到安全业务调用

### 3.1 前端消息

以下为简化类型，省略身份凭证细节：

```ts
interface SendMessageInput {
  conversationId: string; // 哪个对话
  messageId: string; // 本次消息的幂等标识
  platformRunId: string; // 本次运行的唯一标识
  baseHistoryCursor: string; // 客户端看到的最后一版历史
  clientInstanceId: string; // 区分浏览器标签页或宿主实例
  content: string; // 用户原始文本
}
```

服务端只会把“已经提交”的历史交给模型。消息、运行准入和初始事件日志必须处于同一原子边界，避免出现“历史里有消息，但实际没有运行”的状态。

### 3.2 模型决策不是自由 JSON

决策阶段的结构化输出只有两个公开分支：

```ts
type AgentTurnDecisionCandidate =
  | {
      kind: 'clarification'; // 信息不足，先向用户追问
      publicQuestion: string;
      missingSlots: string[];
      options: Array<{ optionId: string; label: string; value: string }>;
    }
  | {
      kind: 'respond'; // 已能回答，或已有数据可继续规划界面
      publicText: string;
      resultSource: 'active_task' | 'none' | 'tool_result';
      requiresUiPlanning: boolean;
      presentationMode: 'auto' | 'cards' | 'list' | 'statistics' | 'table';
    };
```

工具调用不塞进这个联合。它使用模型服务原生的 Tool Candidate，再由独立的读取工具运行时解析。这样“模型想调用工具”和“系统决定执行工具”是两个不同动作。

### 3.3 工具候选如何变成业务请求

模型可能提出以下候选。此处为**说明性 JSONC**，注释不会进入实际协议：

```jsonc
{
  "toolId": "business.search", // 只能选择当前会话已登记的工具
  "toolVersion": "1",
  "arguments": {
    "entity": "user",
    "filters": [
      {
        "field": "createdAt",
        "operator": "on_date",
        "value": "2026-08-07"
      }
    ],
    "select": ["userId", "displayName", "email", "status"],
    "page": 1,
    "limit": 20
  }
}
```

服务端会拒绝以下内容：

- 未登记的工具或版本。
- `COMMAND` 工具；模型主链只能自动建议 `READ`。
- `endpoint`、`url`、`headers`、`credentialRef` 等传输字段。
- `partition`、`authEpoch`、`registrationId` 等服务端权威字段。
- 不符合工具输入 Schema 的参数。
- 超出当前用户授权域、调用次数或时间预算的请求。

通过后才形成规范化调用。下面只保留能说明信任链的字段：

```ts
interface NormalizedReadToolInvocationPayload {
  effect: 'READ'; // 机器上锁死为无副作用读取
  toolId: string;
  toolVersion: string;
  normalizedInput: JsonObject; // 通过 Schema 后的业务参数
  normalizedInputDigest: string; // 防止执行前被替换

  integrationSet: ArtifactIdentity; // 当前项目允许使用的接入集合
  portContract: ArtifactIdentity; // 接口能力和输入输出契约
  portBinding: ArtifactIdentity; // 当前环境的真实服务绑定
  subjectAuthorizationScope: ArtifactIdentity; // 用户和数据授权证据

  registrationId: string;
  platformRunId: string;
  toolCallId: string; // 将一次模型候选绑定到一次真实调用
  authEpoch: number; // 登录或授权变化后旧调用失效
}
```

业务系统最终收到的仍是传统参数，例如：

```ts
interface BusinessSearchQuery {
  entity: 'customer' | 'user';
  filters: Array<{
    field: string;
    operator: 'eq' | 'contains' | 'on_date' | 'between' | 'gte' | 'lte';
    value: unknown;
  }>;
  select: string[];
  sort: Array<{ field: string; direction: 'asc' | 'desc' }>;
  page: number;
  limit: number;
}
```

Mesh 证明请求从哪里来、通过了什么校验；业务系统仍负责最终权限、字段合法性和查询规则。

## 4. 业务数据为何必须投影两次

业务接口返回的数据不能直接同时用于界面和模型。两种用途的风险不同：

```mermaid
flowchart LR
    B["授权后的业务结果"] --> U["界面数据投影"]
    B --> M["模型数据投影"]
    U --> UI["用于绑定和渲染\n可以包含允许展示的详细字段"]
    M --> AI["用于模型理解\n仅包含策略允许的最小字段"]
```

| 投影 | 面向谁 | 典型内容 | 约束重点 |
| --- | --- | --- | --- |
| 界面数据投影 | 编译器和渲染器 | 列表行、详情字段、选项、合计 | 字段可展示、绑定可验证、版本未过期 |
| 模型数据投影 | 外部模型 | 摘要、枚举、脱敏字段、统计 | 目的匹配、数据分类、最小化、用户授权 |

简化示例：

```ts
interface ModelDataProjectionPayload {
  purpose: 'classify_intent' | 'extract_slots' | 'propose_ui_plan' | 'write_text';
  data: JsonObject; // 仅包含策略允许给模型的数据
  policyPayloadDigest: string; // 证明用了哪一版数据策略
  sourceDataPayloadDigest: string; // 绑定原始授权结果
  subjectAuthorizationScopePayloadDigest: string; // 绑定用户授权域
  expiresAt: string; // 过期后不能继续复用
  sharingClass: 'subject_only'; // 当前实现禁止跨用户共享
}
```

关键规则：

- “前端可显示”不等于“模型可读取”。
- 模型数据策略按用途生效，查询理解和界面规划可以使用不同字段。
- 投影必须绑定源数据摘要、授权域、策略版本和过期时间。
- 缓存命中后仍要重新检查当前授权，不能只凭旧摘要复用。

## 5. 模型怎样生成可控的界面

### 5.1 界面规划模型实际收到什么

```ts
interface SafeUiPlanningPrompt {
  uiData: JsonObject; // 已授权的界面数据，不是业务原始响应
  uiDataSchema: JsonObject; // 数据形状
  catalog: JsonObject; // 可用语义组件及属性结构
  bindingManifest: {
    bindings: UiPlanningBindingDefinition[]; // 数据可以绑定到哪里
    collections: UiPlanningCollectionDefinition[]; // 哪些数组允许重复渲染
  };
  actionAllowlist: UiPlanningActionDefinition[]; // 当前状态允许出现的操作
  presentationMode: 'auto' | 'cards' | 'list' | 'statistics' | 'table';
  locale: string;
  previousFailureCode?: string; // 有限重试时只给稳定错误码
}
```

它不会收到：

- 接口地址、凭证和请求头。
- Ant Design、Element Plus、DOM 或 CSS 原生属性。
- 未投影的业务响应。
- 任意 JavaScript 函数。
- 未登记的 Action 或支付地址。

### 5.2 模型输出什么

模型输出 `GenerativeUiPlanCandidate`，即一棵框架无关的语义组件图：

```ts
interface GenerativeUiPlanCandidate {
  planVersion: '1';
  intent: string; // 本次界面表达目的，仅用于说明和证据
  rootLocalKey: string; // 候选图根节点
  nodes: Array<{
    localKey: string; // 只在本次候选图内引用，不能成为最终组件 ID
    capabilityId: string; // 必须存在于当前语义组件目录
    slotId: string; // 组件放在父节点哪个语义槽位
    semanticKey: string; // 稳定业务含义，例如 user-email
    props: JsonObject; // 只能使用该语义组件允许的属性
    children?: string[];
    repeat?: {
      collectionId: string; // 必须引用登记集合
      templateLocalKey: string;
    };
  }>;
}
```

简化的用户卡片候选如下。仍是说明性 JSONC：

```jsonc
{
  "planVersion": "1",
  "intent": "使用卡片展示用户结果",
  "rootLocalKey": "result-list",
  "nodes": [
    {
      "localKey": "result-list",
      "capabilityId": "Grid", // 语义能力，不是 Ant Design Row
      "slotId": "content",
      "semanticKey": "user-results",
      "props": { "columns": 3 },
      "repeat": {
        "collectionId": "business-results", // 只能重复登记的数据集合
        "templateLocalKey": "user-card"
      }
    },
    {
      "localKey": "user-card",
      "capabilityId": "Card", // React 可映射到 AntD Card，Vue 可映射到 ElCard
      "slotId": "item",
      "semanticKey": "user-card",
      "props": {
        "title": { "$binding": "result.displayName" }, // 引用绑定 ID，不写数据路径
        "description": { "$binding": "result.email" }
      }
    }
  ]
}
```

模型能改变组件组合、层级、顺序和展示形态，但不能改变数据来源、操作权限和业务状态。

### 5.3 为什么提示词还不够

模型输出经过四道控制：

```mermaid
flowchart LR
    P["受信提示词"] --> L["模型服务"]
    S["输出 Schema"] --> L
    L --> R["响应解析"]
    R --> V["候选校验"]
    V --> O["输出内容策略"]
    O -->|通过| N["进入编译"]
    R -->|失败| X["拒绝"]
    V -->|失败| X
    O -->|失败| X
```

即使模型服务支持结构化输出，服务端仍会重新解析和校验。提示词负责提高成功率，Schema 和运行时校验才负责建立边界。

## 6. 候选如何变成正确组件

### 6.1 编译器使用四类权威输入

| 制品 | 证明什么 |
| --- | --- |
| 界面候选 | 模型想怎样组合界面 |
| 界面数据投影 | 本次可以展示哪些数据 |
| 数据绑定证据 | 每个绑定 ID 对应哪个受控路径和作用域 |
| 操作清单 | 当前状态允许哪些 Action、参数从哪里取 |

每个制品都以 `ref + payloadDigest` 标识：

```ts
interface ArtifactIdentity {
  ref: string; // 从哪个内容地址加载
  payloadDigest: string; // 加载后重算并核对内容
}
```

编译器不会因为某个对象名字叫 `validated` 就信任它，而是重新加载制品、重算摘要并执行完整校验。

### 6.2 校验顺序

```mermaid
flowchart LR
    A["结构闭包"] --> B["会话与授权"]
    B --> C["组件目录"]
    C --> D["图完整性"]
    D --> E["绑定作用域"]
    E --> F["操作清单"]
    F --> G["资源预算"]
    G --> H["稳定标识"]
    H --> I["A2UI 编译"]
```

主要检查包括：

- 候选只能包含允许字段，不能携带平台权威字段。
- 根节点唯一，无环、无悬空引用、无不可达节点。
- `capabilityId` 和属性必须存在于选定语义目录。
- 绑定必须存在，集合绑定只能在对应重复作用域内使用。
- Action 必须存在，且只能放在允许的组件能力上。
- 节点数、深度、文本、绑定、操作和重复项不超过预算。
- 当前授权、状态版本、界面版本和过期时间仍然有效。

### 6.3 数据绑定如何变成可解析路径

模型只引用绑定 ID：

```jsonc
{ "text": { "$binding": "result.email" } } // 模型不知道真实 JSON Pointer
```

编译器根据受信绑定证据转换：

```jsonc
{ "text": { "path": "email" } } // 重复集合内的相对路径
```

根数据使用绝对路径：

```jsonc
{ "text": { "path": "/summary/total" } }
```

集合根必须指向数组，集合绑定必须处于正确模板作用域。渲染器暂存时还会用真实数据再次解析路径，防止“Schema 合法但当前数据不可解析”。

### 6.4 Action 如何被限制

模型同样只引用 Action ID：

```jsonc
{ "action": { "$action": "item.select" } }
```

编译器根据受信操作清单生成标准事件：

```jsonc
{
  "event": {
    "name": "item.select", // 来自操作清单，不来自模型自由文本
    "context": {
      "dishId": { "path": "dishId" } // 参数来自受信绑定
    }
  }
}
```

因此模型不能自己创造 `order.submit`，也不能把任意文本塞进业务参数。

### 6.5 稳定组件标识

最终组件 ID 由编译器根据界面身份、父组件、槽位、语义能力和语义键生成。模型提供的 `localKey` 只用于候选图内部引用。

稳定标识用于：

- 多轮重新规划后继续关联同一字段草稿。
- 证明 Action 来自哪个组件和哪版界面。
- 防止重复列表排序变化后错误复用组件状态。
- 比较前后两版界面而不依赖模型随机命名。

## 7. A2UI 检查点与前端渲染

### 7.1 累计检查点

```ts
interface WireCheckpoint {
  surfaceId: string; // 哪个可交互界面
  catalogId: string; // 必须使用哪个已安装组件目录
  surfaceEpoch: number; // 界面生命周期代际
  surfaceRevision: number; // 同一代际内的版本
  checkpointDigest: string; // operations 的内容摘要
  operations: A2uiServerMessage[]; // 可独立恢复完整界面的累计操作
}
```

编译结果通常包含：

```ts
const operations = [
  createSurface({ sendDataModel: false }), // 禁止客户端自动把完整数据回传给模型
  updateComponents({ components }), // 完整语义组件集合
  updateDataModel({ path: '/', value: viewData }), // 本次界面的完整数据模型
];
```

使用累计检查点而不是依赖零散增量，原因是任何一次重连只要拿到最新检查点，就能恢复完整界面。摘要用于识别重复、冲突和被替换的内容。

### 7.2 渲染器如何工作

React/Ant Design 渲染链：

```text
校验 Checkpoint 摘要和版本
→ 核对 catalogId 是否已安装
→ 校验 createSurface / 组件图 / 数据路径
→ A2UI MessageProcessor 建立 Surface
→ 语义能力映射到 Ant Design 组件
→ 暂存区完成挂载和表单注册
→ 成功后原子替换当前界面
```

例如同一个语义能力可以有不同框架实现：

```ts
const reactCatalog = {
  Card: AntdCardAdapter, // 接收平台语义属性，再转成 Ant Design props
  ChoicePicker: AntdSelectAdapter,
};

const vueCatalog = {
  Card: ElementCardAdapter, // 语义保持一致，实现由 Vue/Element Plus 负责
  ChoicePicker: ElementSelectAdapter,
};
```

模型从未看到 `AntdCardAdapter`、`ElCard` 或它们的原生属性。适配器只消费已经校验的语义属性。

React 和 Vue 可以共享语义候选、绑定与 Action 规则，但最终检查点必须绑定所选渲染器的精确 `catalogId`。跨框架追求的是语义一致，不是字节完全相同。

### 7.3 为什么要暂存再切换

新检查点先在不可见区域完成以下检查：

- 目录是否匹配。
- 图是否能完整挂载。
- 所有绑定是否能解析。
- 表单字段和 Action 是否能注册。
- 组件是否抛出运行时错误。

全部成功才替换当前界面。失败时丢弃候选，继续展示最后一版有效界面，避免用户看到半张页面。

## 8. 用户操作、表单与业务写入

### 8.1 Action 回传

渲染器产生标准 A2UI Action；权限和版本信息放在独立的服务端控制旁路。

```ts
interface ClientActionMessage {
  version: 'v0.9';
  action: {
    name: string;
    surfaceId: string;
    sourceComponentId: string;
    timestamp: string;
    context: JsonObject; // 由已登记绑定解析，不接受模型临时拼接
  };
}

interface ActionIngressSidecar {
  origin: string; // 宿主来源校验
  csrfTokenDigest: string;
  authEpoch: number;
  actionNonce: string; // 防重复提交
  surfaceEpoch: number;
  surfaceRevision: number;
  checkpointDigest: string; // 必须来自当前权威界面
  expiresAt: string;
}
```

处理顺序：

```text
本地表单校验
→ 按钮进入加载态
→ 标准 Action + 控制旁路发往 Mesh
→ 校验来源、身份、Nonce、界面版本、操作清单和流程守卫
→ 调用业务接口
→ 返回新检查点，或安全公开错误与字段错误
→ 结束加载态
```

### 8.2 表单规则由项目提供，不由模型决定

以下为说明性 JSONC：

```jsonc
{
  "manifestId": "food-customization",
  "manifestVersion": "1",
  "fields": [
    {
      "capabilityId": "ChoicePicker", // 规则只能作用于登记的语义组件
      "fieldKey": "spicyLevel",
      "formId": "food-customization",
      "valueBindingId": "draft.spicyLevel", // 必须精确匹配受信绑定
      "rules": {
        "required": true,
        "minSelections": 1,
        "maxSelections": 1
      }
    }
  ],
  "submissions": [
    {
      "actionDefinitionId": "quote.refresh",
      "allowedCapabilityIds": ["Button"],
      "formId": "food-customization"
    }
  ]
}
```

该清单在模型生成候选后、候选校验前强制写入。模型省略 `required` 或试图放宽范围都不会生效。前端做即时体验校验，服务端再次做权威校验；业务系统最后仍执行业务规则。

### 8.3 不同操作的边界

| 类型 | 示例 | 模型能否自动执行 |
| --- | --- | --- |
| 对话结果 | 澄清、切换展示方式 | 可以作为受控结果 |
| 状态转换 | 选择菜品、编辑草稿 | 只能走登记的界面操作 |
| 读取 | 查用户、查菜单、算报价 | 可以提出候选，必须经过读取工具循环 |
| 业务命令 | 创建订单、修改客户 | 不可以；必须由用户显式操作 |
| 受信宿主 | 支付、文件、身份核验 | 不可以；必须由宿主能力显式打开 |

以订餐为例：模型可以查询菜单、生成口味和份数组件、重新规划确认界面；但不能跳过流程守卫创建订单，也不能生成支付地址或支付成功结果。

## 9. 动态范围、项目接入与失败策略

### 9.1 什么是动态，什么必须固定

动态部分：

- 理解自由表达并决定澄清或读取。
- 根据结果选择表格、卡片、列表、指标或混合布局。
- 调整组件数量、层级、字段组合和顺序。
- 只修改展示方式时复用已有业务结果。

固定部分：

- 工具及输入输出 Schema。
- 用户权限、接口绑定和业务真相。
- 可展示字段、模型可见字段和过期规则。
- 语义组件属性、数据绑定和 Action 清单。
- 表单约束、流程守卫、预算、编译和发布规则。

所以系统既不是固定页面换数据，也不是模型任意写网页，而是**在项目明确提供的能力空间内动态编排**。

### 9.2 平台和接入项目分别提供什么

| 平台提供 | 接入项目提供 |
| --- | --- |
| 会话、事件流、取消和累计检查点 | 入口、身份和项目注册 |
| 模型适配器和读取工具循环 | 传统业务接口或 BFF |
| 语义组件目录规范 | 工具 Schema 与当前环境绑定 |
| 绑定、Action、表单和错误契约 | 界面数据投影与模型数据策略 |
| 候选校验、稳定标识和编译器 | Action、流程守卫和错误映射 |
| React/Ant Design、Vue/Element Plus 渲染器 | 主题、语言和对话框外壳 |
| 契约测试和异常 Fixture | 必要时增加业务语义组件适配器 |

业务组件扩展流程：

```text
确认基础目录确实无法表达
→ 定义框架无关的语义属性 Schema
→ 定义允许的数据绑定和 Action 位置
→ 实现 React/Ant Design 适配器
→ 按需实现 Vue/Element Plus 适配器
→ 通过一致性、异常、主题和无障碍测试
→ 构建期安装并登记
```

普通组件不能访问网络、浏览器存储、支付或文件系统。此类能力必须拆为平台 Action 或受信宿主能力。

### 9.3 失败策略

| 失败点 | 系统行为 | 用户结果 |
| --- | --- | --- |
| 模型未配置、超时或返回非法结构 | 结束本次运行，不用正则冒充模型 | 明确提示动态能力不可用 |
| 工具或参数非法 | 不调用业务接口 | 安全原因提示或继续澄清 |
| 权限或授权版本过期 | 拒绝调用 | 重新认证或重新发起 |
| 业务接口失败 | 保存失败回执，隐藏原始堆栈 | 项目登记的业务提示 |
| 界面候选非法 | 最多有限重试，仍失败则回退 | 保留旧界面并显示安全文本 |
| 检查点冲突或过期 | 前端拒绝提交 | 同步当前权威状态 |
| 新界面挂载失败 | 丢弃暂存结果 | 继续展示最后有效界面 |
| Action 重复或来自旧界面 | Nonce、版本和摘要拒绝 | 幂等结果或稳定提示 |
| 写入结果未知 | 进入对账，不换命令标识重试 | 显示处理中或人工处理 |

## 10. 当前能力与升级方向

### 10.1 已实现并有自动化验证

- OpenAI 兼容模型适配器和结构化输出校验。
- 自由对话决策、澄清和读取工具循环。
- 查询与订餐演示的真实本地 HTTP 业务接口。
- 界面数据和模型数据的独立投影。
- 动态语义组件候选、校验、规范化和 A2UI 编译。
- React/Ant Design 与 Vue/Element Plus 语义渲染。
- 表单校验、Action 加载、字段错误和最后有效界面。
- 本地三服务演示和确定性自动化测试。

本地 Demo 证明代码链可以执行，不代表真实用户价值、企业接入、生产稳定性或商业化已经成立。

### 10.2 仍需真实项目证明

- 正式前端包、服务网关镜像和离线发行物。
- 企业身份、真实非生产接口、权限与数据策略。
- 多实例持久化、灾备、预算、监控和退场擦除。
- 业务命令、支付、结果未知和恢复演练。
- 第二个真实项目的接入与复用成本。

### 10.3 推荐升级顺序

1. **正式发行**：前端包、网关镜像、离线包、物料清单和兼容矩阵。
2. **真实读取项目**：身份、项目注册、真实接口、权限、错误和数据投影。
3. **高频语义能力**：图表、树、时间轴、上传等；仍不开放任意原生属性。
4. **接入工具**：契约生成、Schema 校验、目录预览、绑定与 Action 诊断。
5. **生产可靠性**：持久化、多实例、事件日志、预算、恢复和故障演练。
6. **受控写入**：幂等命令、结果对账、受信宿主和支付生命周期。
7. **复用验证**：第二、第三个真实项目通过后，再决定是否建设插件生态。

在多个项目重复出现同一问题之前，不建设通用低代码平台、运行时组件市场或任意脚本系统。

## 附录 A：代码与契约索引

正文示例为便于理解而简化；开发和评审以以下位置为准。

| 主题 | 权威位置 |
| --- | --- |
| 会话和宿主事件 | `packages/contracts/src/host-gateway.ts` |
| AG-UI / A2UI 协议 | `packages/contracts/src/agui.ts`、`packages/contracts/src/a2ui.ts` |
| 累计检查点 | `packages/contracts/src/checkpoint.ts` |
| 模型投影和输入 | `packages/agent-runtime/src/types.ts`、`model-data.ts` |
| 对话决策契约 | `packages/agent-runtime/src/conversational-contracts.ts` |
| 模型结构化输出 | `packages/agent-runtime/src/openai-compatible.ts`、`gateway.ts` |
| 读取工具候选和执行 | `packages/agent-runtime/src/tool-input.ts`、`read-tool-loop.ts` |
| 对话编排 | `apps/demo-gateway/src/conversational-orchestrator.ts` |
| 决策与界面规划 Provider | `apps/demo-gateway/src/decision-runtime.ts`、`ui-plan-provider.ts` |
| 安全界面规划输入 | `packages/platform-gateway/src/ui-planning.ts` |
| 发布协调 | `packages/platform-gateway/src/generative-publication.ts` |
| 候选校验和编译 | `packages/generative-ui-core/src/compiler.ts` |
| 语义组件 | `packages/semantic-catalog` |
| React/Ant Design 渲染 | `packages/react-antd/src/generative-catalog.ts`、`runtime.ts`、`store.ts` |
| Vue/Element Plus 渲染 | `packages/vue-element/src/generative-catalog.ts`、`runtime.ts`、`store.ts` |
| 表单与错误 | `packages/contracts/src/form-validation.ts`、`action-execution.ts` |
| 动态模型 Schema | `docs/contracts/dynamic-v2/dynamic-v2-provider.schema.json` |
| 项目接入契约 | `docs/contracts/project-integration-v1.schema.json` |

## 附录 B：阅读和评审检查表

阅读一个新增场景或组件设计时，只需先回答以下问题：

1. 模型在这个阶段能看到哪些数据，依据哪份投影策略？
2. 模型输出的候选由哪份 Schema 和运行时解析器校验？
3. 工具、绑定、组件和 Action 是否都来自当前注册信息？
4. 业务请求是否仍经过业务系统的最终权限和规则？
5. 界面是否由内容寻址制品编译，而不是直接执行模型输出？
6. 渲染器是否只映射已安装语义能力，且不会自行访问业务接口？
7. 失败时是否保留最后有效界面并给出安全反馈？
8. 写操作和受信宿主能力是否仍需要用户显式触发？

任一问题无法明确回答，都不应把该能力加入正式接入链。
