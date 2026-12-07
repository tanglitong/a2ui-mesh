# A2UI Mesh 使用与接入指南

> 版本：2026-08-18
>
> 适用对象：前端开发、服务网关开发、业务接口开发、测试与运维
>
> 文档定位：只回答如何运行、安装、接入、配置、验证和排错
>
> 设计理由：请阅读[架构设计方案](docs/design/A2UI-MESH-架构设计方案.md)
>
> 当前状态：本地实现与自动化验证已完成；前端包和容器镜像尚未正式发布，真实企业试点与生产认证尚未完成

文中必须与代码精确对应的包名、类型名、环境变量、接口路径和枚举值保持原样；其他概念优先使用中文。例如：服务网关（Gateway）、工具（Tool）、环境绑定（Binding）、累计检查点（Checkpoint）和界面状态（Surface）。

## 1. 最短使用路径

如果只是体验仓库：

```bash
pnpm install --frozen-lockfile
pnpm demo:configure   # 可选：配置本机模型密钥
pnpm demo:dev
```

打开：

```text
React 演示前端       http://127.0.0.1:4173
演示服务网关         http://127.0.0.1:8787
演示业务接口         http://127.0.0.1:8788
```

检查服务网关：

```bash
curl http://127.0.0.1:8787/health
```

只有返回 `providerConfigured: true` 才会执行真实模型链路。未配置模型时系统会明确降级，不使用正则表达式冒充动态理解。

常用验证：

```bash
pnpm demo:check
pnpm demo:test:e2e
pnpm verify
```

详细演示配置见 [动态生成式第二版本地体验指南](docs/guides/dynamic-v2-demo.md)。

## 2. 接入方需要准备什么

一个真实项目需要准备三部分：

| 位置          | 项目需要提供                                               | A2UI Mesh 提供                                             |
| ------------- | ---------------------------------------------------------- | ---------------------------------------------------------- |
| 业务前端      | 认证、主题、入口、安全回退、可选自定义对话框               | 宿主开发包、渲染器、会话状态仓库                           |
| Mesh 服务网关 | 模型提供方配置、项目身份适配、注册信息、存储和业务环境绑定 | 智能代理、工具循环、数据投影、校验器、编译器、服务端事件流 |
| 业务系统      | 传统远程接口、权限、事务、幂等、数据库                     | 业务端口和环境绑定接入契约                                 |

推荐从以下最小范围开始：

```text
1 个读取工具
+ 1 个业务端口 / 环境绑定
+ 1 个界面数据投影
+ 基础语义组件目录
+ 0 个自定义组件
```

不要先接支付、审批或多步写流程，也不要先建设通用组件插件平台。

## 3. 当前包和发行状态

当前工作区包仍为 `private: true`。以下包名表示目标发行接口；正式发布前应使用单体仓库工作区、私有预发布仓库或本地 `pnpm pack` 产物。

React 宿主：

```text
@a2ui-mesh/react-host-sdk
@a2ui-mesh/react-antd
react / react-dom
antd
```

Vue 宿主：

```text
@a2ui-mesh/vue-host-sdk
@a2ui-mesh/vue-element
vue
element-plus
```

服务网关：

```text
@a2ui-mesh/mesh-gateway
@a2ui-mesh/platform-gateway
@a2ui-mesh/agent-runtime
@a2ui-mesh/business-runtime
@a2ui-mesh/generative-ui-core
```

基础容器见 [Mesh 服务网关镜像说明](deploy/mesh-gateway/README.md)。基础镜像不包含任何项目的模型密钥、身份系统、业务服务地址或注册信息。

## 4. React 前端接入

### 4.1 挂载默认对话框

```tsx
import { useEffect, useState } from 'react';
import {
  ConversationChatbox,
  ReactHostSdk,
  createHttpConversationGateway,
  type ReactConversationStore,
} from '@a2ui-mesh/react-host-sdk';

const gateway = createHttpConversationGateway();

export function BusinessAssistant() {
  const [store, setStore] = useState<ReactConversationStore>();

  useEffect(() => {
    let disposed = false;
    let opened: ReactConversationStore | undefined;

    void (async () => {
      const sdk = await ReactHostSdk.create({
        gateway,
        gatewayUrl: 'https://mesh.example.com',
        projectId: 'project-a',
        clientInstanceId: crypto.randomUUID(),
        environment: 'production',
        origin: window.location.origin,
        locale: 'zh-CN',
        timeZone: 'Asia/Shanghai',
        themeProfileId: 'project-a-default',
        themeProfiles: installedThemeProfiles,
        localizationProfiles: installedLocalizationProfiles,
        enabledScenarios: [],
        authProvider: {
          getCredential: async () => ({
            credentials: 'include',
            headers: { 'x-csrf-token': await getCsrfToken() },
          }),
        },
        fallback: {
          registeredRouteId: 'assistant-fallback',
          provider: {
            open: ({ reasonCode }) => navigate(`/assistant-error?code=${reasonCode}`),
          },
        },
      });

      opened = await sdk.openConversationStore({
        entrypointId: 'project-a-assistant',
      });
      if (!disposed) setStore(opened);
    })();

    return () => {
      disposed = true;
      void opened?.dispose();
    };
  }, []);

  if (store === undefined) return <AssistantSkeleton />;

  return (
    <ConversationChatbox
      store={store}
      activityRenderer={(activity) => <ProjectActivitySurface {...activity} />}
      assistantCharactersPerSecond={50}
      slots={{ header: () => <ProjectAssistantHeader /> }}
    />
  );
}
```

注意：

- `gatewayUrl` 指向 Mesh 服务网关，不是业务接口。
- `entrypointId` 只选择服务端已登记入口，不能由浏览器授权工具。
- 主题、本地化和组件目录必须是前端实际安装且摘要匹配的配置档案。
- 浏览器会话凭证、开放身份令牌、跨站请求防伪令牌和用户凭证由宿主身份方案提供。
- 模型密钥、业务服务访问凭证和秘密信息禁止进入 `VITE_*` 或前端构建产物。

### 4.2 替换对话框外壳

如果项目不使用默认对话框 `ConversationChatbox`，可以基于会话状态仓库 `ReactConversationStore` 自己实现：

- 头部、消息气泡、输入框、快捷提示和空状态；
- 阶段反馈：理解、调用工具、组装数据、规划界面、发布；
- 运行中发送按钮变停止按钮；
- 文本打字机效果；
- 历史界面状态只读展示。

不能绕过会话状态仓库自行调用服务网关私有接口，也不能让活动渲染器直接访问业务接口。

更多文件关系见 [React 演示文件与数据流指南](apps/react-demo/README.md) 和 [React 宿主开发包说明](packages/react-host-sdk/README.md)。

## 5. 服务网关接入

### 5.1 项目组装层

`apps/mesh-gateway` 只提供请求、服务端事件流、配置和生命周期。生产项目在构建期注入自己的部署组装对象 `MeshGatewayDeploymentComposition`：

```ts
import {
  createMeshGatewayApp,
  parseMeshGatewayConfig,
  type MeshGatewayDeploymentComposition,
} from '@a2ui-mesh/mesh-gateway';

const composition: MeshGatewayDeploymentComposition = {
  authenticate: async ({ headers, operation }) => {
    const principal = await projectIdentity.verify(headers, operation);
    return {
      credentials: 'omit',
      headers: {
        'x-subject': principal.subjectId,
        'x-auth-epoch': String(principal.authEpoch),
      },
    };
  },
  gateway: await createProjectConversationGateway({
    provider: createProjectModelProvider(),
    registrationRegistry,
    businessRuntime,
    uiPlanningRuntime,
    conversationStore,
    commandRuntime,
  }),
  mapActionFailure: (_error, reasonCode) => actionErrorMapping.resolve(reasonCode),
};

const app = createMeshGatewayApp(parseMeshGatewayConfig(process.env), composition);

await app.start();
```

项目组装层负责注入身份、模型提供方、注册表、数据库和业务适配器，不负责重写 Mesh 运行时。

### 5.2 基础环境变量

```bash
A2UI_MESH_GATEWAY_MODE=production
A2UI_MESH_GATEWAY_HOST=0.0.0.0
A2UI_MESH_GATEWAY_PORT=8787
A2UI_MESH_PUBLIC_GATEWAY_URL=https://mesh.example.com
A2UI_MESH_ALLOWED_ORIGINS=https://app.example.com
A2UI_MESH_DEPLOYMENT_PROFILE_ID=project-a-production-v1
A2UI_MESH_BODY_LIMIT_BYTES=65536
A2UI_MESH_HEARTBEAT_MS=15000
A2UI_MESH_MAX_BUFFERED_BYTES=262144
A2UI_MESH_REQUEST_TIMEOUT_MS=30000
```

业务服务地址应使用服务注册表引用，访问凭证应使用秘密信息管理服务或工作负载身份解析，不能直接写入环境变量模板、契约或前端配置。

### 5.3 前端宿主接口

```text
POST   /v1/conversations
POST   /v1/conversations/:conversationId/messages
GET    /v1/conversations/:conversationId/events
POST   /v1/conversations/:conversationId/actions
POST   /v1/conversations/:conversationId/sync
POST   /v1/conversations/:conversationId/runs/:runId/cancel
DELETE /v1/conversations/:conversationId
GET    /health
```

所有请求都必须校验请求来源、身份、历史游标、界面状态、操作权限和结构定义。未知字段、旧版本、过期操作与错误注册信息默认拒绝。

## 6. 业务接口接入

### 6.1 接口保持传统形态

例如查询接口：

```http
POST /api/v1/users/search
Authorization: Bearer <user-or-obo-token>
Content-Type: application/json

{
  "filters": [
    { "field": "createdAt", "operator": "on_date", "value": "2026-08-07" }
  ],
  "select": ["userId", "displayName", "email", "status"],
  "sort": [{ "field": "createdAt", "direction": "desc" }],
  "page": 1,
  "limit": 20,
  "aggregations": [{ "alias": "total", "operation": "count" }]
}
```

响应仍是普通结构化数据：

```json
{
  "items": [
    {
      "userId": "U-007",
      "displayName": "演示用户07",
      "email": "demo07@example.com",
      "status": "enabled"
    }
  ],
  "page": 1,
  "limit": 20,
  "total": 1,
  "aggregations": { "total": 1 },
  "sourceRevision": "users-revision-1842"
}
```

模型只产生工具调用候选。服务网关会依次执行：

```text
工具允许清单
→ 工具输入结构校验
→ 服务端所有字段注入
→ 权限与数据策略
→ 请求数据投影
→ 业务端口环境绑定
→ 业务接口再授权
→ 输出结构校验
```

### 6.2 业务端口与环境绑定

可移植业务端口契约 `BusinessPortContract` 定义工具语义、输入输出结构、授权、错误和读取/写入规则；环境绑定 `BusinessPortBinding` 再绑定：

- 分区 `partition`、注册标识 `registrationId` 和运行环境；
- `endpointRef` 与 `credentialRef`；
- 传输契约；
- 请求和响应投影；
- 目标受众和服务身份。

完整机器结构以 [project-integration-v1.schema.json](docs/contracts/project-integration-v1.schema.json) 为准，接入说明见 [项目接入契约](docs/project-integration-v1.md)。

### 6.3 一个界面需要多个接口

方案 A：服务网关读取组装。

- 适合独立、无副作用、可分别授权的查询；
- 可以并行或按无环依赖图执行；
- 必需节点失败进入固定错误；
- 可选节点失败必须明确标记不可用。

方案 B：项目后端聚合层。

- 适合跨服务关联、共享事务、一致性快照或复杂缓存；
- 服务网关只调用一个聚合读取端口；
- 项目后端聚合层内部拓扑仍由业务项目负责。

选择标准不是接口数量，而是谁拥有业务一致性。任何写操作都不能藏在读取组装中。

## 7. 界面数据与动态界面接入

业务结果不能直接交给渲染器或模型。项目至少定义：

1. 界面数据投影：只保留当前用户允许展示的字段。
2. 模型数据投影：只保留理解与界面规划需要的最小摘要。
3. 数据绑定清单：限定组件可以读取和编辑的数据路径。
4. 操作清单：限定当前状态允许发出的操作。
5. 组件目录配置：限定模型可以使用的语义组件。

模型输出语义组件图后，服务网关会校验结构、组件目录成员、组件属性、数据绑定、操作、流程守卫和图预算，再确定性编译为累计 A2UI 检查点。

React 和 Vue 的项目代码只负责将同一语义能力映射为 Ant Design 或 Element Plus 组件。

## 8. 表单、操作与错误

### 8.1 前端表单约束

项目通过表单约束清单 `FormConstraintManifest` 定义必填、格式、长度、数值范围和选择数量：

```ts
import { parseFormConstraintManifest } from '@a2ui-mesh/contracts';

export const profileForm = parseFormConstraintManifest({
  manifestId: 'project-a.customer-profile',
  manifestVersion: '1',
  fields: [
    {
      capabilityId: 'TextField',
      fieldKey: 'email',
      formId: 'customer-profile',
      valueBindingId: 'draft.email',
      rules: { required: true, format: 'email', maxLength: 120 },
    },
    {
      capabilityId: 'ChoicePicker',
      fieldKey: 'status',
      formId: 'customer-profile',
      valueBindingId: 'draft.status',
      rules: { required: true, minSelections: 1, maxSelections: 1 },
    },
  ],
  submissions: [
    {
      actionDefinitionId: 'customer.profile.submit',
      allowedCapabilityIds: ['Button'],
      formId: 'customer-profile',
    },
  ],
});
```

本地验证失败时不发送请求；字段显示错误，按钮退出加载状态。服务网关与业务接口仍需重新校验，前端验证不能替代服务端安全。

### 8.2 服务端错误映射

业务接口返回稳定错误码：

```json
{
  "code": "CUSTOMER_EMAIL_DUPLICATE",
  "traceId": "internal-trace-id"
}
```

服务网关使用操作错误映射契约 `ActionErrorMappingContract` 将登记过的原因代码 `reasonCode` 映射为公开消息或字段错误。内部追踪标识、堆栈、数据库语句、上游响应和内部字段不能进入界面。

### 8.3 按钮加载状态

操作发出后由前端宿主和渲染器统一维护处理中状态：

- 同一操作防重复提交；
- 成功、失败、取消和超时都会清除加载状态；
- 业务错误回填到对应字段或消息区；
- 新累计检查点成功提交后才替换当前界面状态。

### 8.4 写入命令

创建、修改、审批、下单等写操作必须：

- 由显式用户操作触发；
- 使用稳定 `businessCommandId`；
- 业务接口实现幂等与版本校验；
- 结果未知时按同一 ID 查询，不换 ID 重试；
- 支付、文件和身份能力通过受信宿主打开。

## 9. 自定义业务组件

优先组合基础语义组件目录。只有组织树、行业时间轴、专业图表等真实语义缺口才扩展组件。

扩展需要四部分：

```text
语义属性结构
+ 数据绑定槽位
+ 操作槽位
+ 渲染器适配器
```

要求：

- 适配器在项目自己的 React/Ant Design 或 Vue/Element Plus 构建中安装；
- 组件不能自己请求业务接口；
- 不能接收任意原生属性或动态代码；
- 必须提供一致性测试、无障碍和生命周期证据；
- 项目注册信息只允许使用当前宿主已安装并认证的能力。

详细规范见 [项目接入契约](docs/project-integration-v1.md) 与 [语义组件目录说明](packages/semantic-catalog/README.md)。

## 10. 推荐接入顺序

1. 冻结一个真实读取场景、用户、业务终点、身份、数据负责人和安全回退。
2. 定义工具输入、输出和错误结构。
3. 发布业务端口、测试环境绑定以及请求和响应投影。
4. 实现服务网关身份、模型提供方、注册信息和持久化组装层。
5. 安装宿主开发包、渲染器、主题、本地化和组件目录配置。
6. 在测试环境验证正常、空数据、无权限、超时和业务错误。
7. 验证旧版本、重复点击、取消、重连、多标签页和模型提供方故障。
8. 验证非法工具、越权字段、提示词注入、未知组件和错误环境绑定均默认拒绝。
9. 技术准入通过后才开放受控试点；试点结果不能由本地测试代替。

## 11. 校验与质量门禁

本地常用命令：

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test:contracts
pnpm test
pnpm deps:check
pnpm verify
pnpm verify
pnpm demo:check
pnpm demo:test:e2e
```

修改契约时必须同一变更更新：

```text
结构定义
+ TypeScript 类型/解析器
+ 正例测试用例
+ 反例测试用例
+ 校验器
+ 单元/集成测试
+ 验收证据
```

关闭工程 Beads 任务前运行 `pnpm verify`。绿色结果只证明本地工程门禁，不证明 npm/OCI 已发布或生产环境可用。

## 12. 常见问题与排错

### 12.1 `resolved presentation profile is not installed`

含义：服务端解析出的展示配置未安装。

- 检查前端宿主安装的主题、本地化和组件目录配置。
- 核对服务网关解析配置的引用和摘要。
- 不要只匹配 `profileId`，内容摘要也必须一致。

### 12.2 `ORIGIN_NOT_ALLOWED`

含义：当前页面来源不在允许清单中。

- 检查 `A2UI_MESH_ALLOWED_ORIGINS` 是否包含浏览器的精确页面来源。
- 协议、域名和端口都必须匹配。
- 反向代理部署时核对外部页面来源与服务网关解析策略。

### 12.3 动态模型尚未配置

```bash
pnpm demo:configure
pnpm demo:dev
curl http://127.0.0.1:8787/health
```

密钥只应存在版本控制忽略且权限受限的本机配置或秘密信息管理服务中。

### 12.4 数据已查询但动态界面生成失败

按顺序检查：

1. 业务接口输出结构；
2. 界面数据和模型数据投影；
3. 候选结果结构；
4. 组件目录能力和组件属性；
5. 数据绑定和操作允许清单；
6. 图预算与规范化器；
7. 渲染器暂存区错误。

不要用固定页面静默替代失败；安全回退必须明确标识。

### 12.5 表单直接返回 400

- 检查表单约束清单 `FormConstraintManifest` 是否绑定到当前组件和 `formId`。
- 检查编辑草稿的数据绑定是否写入正确路径。
- 检查操作是否声明提交该表单。
- 检查服务网关是否将稳定原因代码映射为字段错误。

### 12.6 接口成功但界面没有更新

- 检查服务端事件流中的本次运行是否有唯一标准终态。
- 检查新累计检查点的版本和摘要。
- 检查客户端是否拒绝旧界面状态或暂存区验证失败。
- 断线后使用 `sync` 读取已提交状态，不重新调用模型猜测。

## 13. 进一步阅读

- [架构设计方案](docs/design/A2UI-MESH-架构设计方案.md)
- [当前架构权威索引](docs/current-architecture.md)
- [工程规范](docs/engineering-standards.md)
- [项目接入契约](docs/project-integration-v1.md)
- [动态生成式第二版本地体验指南](docs/guides/dynamic-v2-demo.md)
- [React 演示文件与数据流指南](apps/react-demo/README.md)
- [React 宿主开发包说明](packages/react-host-sdk/README.md)
- [Vue 宿主开发包说明](packages/vue-host-sdk/README.md)
- [生产参考拓扑](docs/operations/production-reference-topology.md)
- [生产故障演练](docs/operations/production-failure-drills.md)
