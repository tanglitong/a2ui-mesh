# a2ui-mesh 工程规范

## 1. 当前边界

本规范定义仓库、工具链、任务治理和质量门禁。`A2M-DYNAMIC-V2` 已在本地实现模型 Decision Pass、READ Tool Loop、UI Planning Pass 和三服务拓扑，并取代旧 Demo 的正则/场景路由主链。任何新增产品代码必须落在已激活范围内，并先有可领取的 Beads 叶子任务。本地 Demo 和技术证据不等于真实 Pilot、生产或产品价值证据；当前责任与证据优先级见 [`current-architecture.md`](current-architecture.md)。

平台发布物的业务预设数量固定为零。React 浏览器应用只负责 Host/Chatbox/Renderer；订餐、业务查询与确定性数据只允许存在于 `apps/demo-gateway`、`apps/demo-business-api` 和 `packages/demo-contracts`。业务中立技术输入只允许存在于 `tests/fixtures/conformance`。发布门禁必须检查 npm tarball、Gateway 构建上下文和平台到 Demo 的依赖方向。

## 2. 工具链

工具链版本以根目录 `toolchain.lock.json` 为准：

- Node.js 24.18.0
- pnpm 11.21.0
- TypeScript 6.0.3
- Beads 1.2.1
- Dolt 2.2.4

根目录和全部工作区只使用 pnpm。`pnpm-lock.yaml` 必须提交，CI 必须使用 frozen lockfile。

## 3. Assemble 路线当前结构与生成式迁移

R0 已选择 Assemble，当前代码目录按责任分为：

```text
apps/wire-gateway
apps/wire-react-antd
apps/mesh-gateway                  # production-neutral composition boundary
apps/react-demo                    # private Host-only browser，不发布
apps/demo-gateway                  # private Demo service，不发布
apps/demo-business-api             # private Demo business REST，不发布
apps/reference-production
apps/reference-workspace
packages/contracts
packages/project-integration
packages/business-runtime
packages/command-runtime
packages/scenario-runtime
packages/agent-runtime
packages/gateway-core
packages/platform-gateway
packages/conversation-runtime
packages/generative-ui-core
packages/semantic-catalog
packages/react-antd
packages/react-host-sdk
packages/vue-element
packages/vue-host-sdk
packages/presentation-host
packages/production-runtime
packages/demo-contracts            # private Demo contracts，不发布
tests/fixtures/conformance         # business-neutral，仅测试
```

`platform-gateway` 负责组合 Conversation、Agent、Business Tool、WorkflowGuard 和 Generative UI Core，但各能力包不得反向依赖 Gateway。`scenario-runtime` 保留隔离/CAS/Action Guard 并逐步抽出可选 WorkflowGuard；不能再把固定 Scenario 页面当成所有交互的强制入口。

平台工作区不创建或发布任何业务 Scenario Pack。真实 Business Integration、模型 Provider、数据库、Secret 和外部服务仍由后续项目 Gate/部署提供；Demo 的内存 Mock 不能作为替代证据。

依赖方向固定为：

```text
contracts <- gateway-core <- apps/wire-gateway
contracts <- react-antd <- apps/wire-react-antd
contracts <- project-integration <- business-runtime
contracts <- scenario-runtime <- agent-runtime
contracts <- conversation-runtime
contracts <- generative-ui-core
contracts <- semantic-catalog <- react-antd / vue-element
```

- `contracts` 不依赖 Node、React、Ant Design 或 Gateway。
- `project-integration` 只负责 unknown-first Schema 与跨制品语义校验，不访问业务端点、Renderer 或模型。
- `business-runtime` 只通过已登记 Port/Binding 执行授权 READ 和确定性 ViewData Assembly；不导入 Renderer、应用入口或模型。
- `conversation-runtime` 只负责消息、History Head、Run、Surface Activity、sync/cancel 和幂等状态，不导入模型 Provider、业务 Port、Renderer 或应用入口。
- `generative-ui-core` 只负责 unknown-first GenerativeUiPlan Schema、策略校验、规范化、稳定 ID 和 A2UI candidate 编译；不调用模型、业务 API 或 Renderer。
- `semantic-catalog` 是 React/Vue 共用的可执行语义组件 API；不导入业务、Gateway、Host SDK、Renderer 或应用入口。Renderer 只保留框架实现。
- `scenario-runtime` 只负责入口/Registration 隔离、状态版本 CAS、Surface 写入权、Action Guard 和可选 WorkflowGuard；不导入业务端口、Renderer、应用入口或模型。
- `agent-runtime` 只负责授权 ModelData 投影、Trusted Prompt、可替换 Adapter、受控 Tool Candidate、多步模型出境证据、隔离输出与发布决策；不直接导入 Business Port、Renderer、Gateway 或应用入口。
- `gateway-core` 不导入客户端 Renderer。
- `react-antd` 不导入 Gateway 实现，只消费契约与标准协议。
- `vue-element` 与 React 共享语义 Fixtures，不共享框架 props 或业务 Demo。
- 所有 `packages/*` 与 `apps/wire-gateway` 禁止导入 `apps/react-demo`；发布包只允许 `dist`，并排除测试与 tsbuildinfo。
- 旧 Wire A 不接数据库、模型 Provider、Business Port 或 Secret，继续作为历史协议回归。CG-G1/G2/G3 必须使用各自独立 Fixture/Gate，不能扩写旧 T0-A 结论。
- `@a2ui/web_core` 只通过显式 `/v0_9` 入口使用；AG-UI/A2UI 不允许 fork。
- 旧精确依赖、Catalog ID、固定 Recipe、ViewData、Action 与成本上限以 `docs/contracts/wire-route-contract-v1.json` 为历史权威；新主链以 `docs/decisions/conversational-generative-architecture-v1.md` 和未来 Gate Contract 为权威。

## 4. TypeScript 与契约规范

- 开启严格 TypeScript，并启用 `noUncheckedIndexedAccess`、`exactOptionalPropertyTypes` 和穷尽分支检查。
- 禁止显式 `any`、非空断言和用类型断言绕过外部输入校验。
- 外部输入、模型输出、业务接口结果和持久化恢复数据一律先作为 `unknown`，通过 Schema 与 Policy 后才能进入领域代码。
- Wire、GenerativeUiPlan、Tool、Action 和项目接入契约以 JSON Schema 为机器权威；TypeScript 类型由同一来源生成或做等价性测试，不得手写两套漂移定义。
- Zod 只在上游 API 明确要求时作为适配工具，不成为第二份契约权威。
- React/AntD 与 Vue/Element 的原生 Props 不得进入可移植协议。

## 5. 运行边界

- Renderer 和宿主业务组件不得直接请求业务 API、读取 Secret 或执行最终业务规则。
- 所有业务访问经 Gateway 的 Business Port；业务系统仍掌握授权、事务和最终真相。
- 模型只产生文本、Tool 和 GenerativeUiPlan 候选；自动执行只允许 Policy 授权的 READ。模型不得直接调用 COMMAND、受信 Host，或渲染任意 HTML/CSS/脚本/原生组件库 Props。
- Agent Tool 参数、组件 Draft/Action Context、Business Port Input 和传统 API path/query/header/body 必须通过版本化 Schema 与确定性 Projection逐层绑定；模型和客户端不能提供 endpoint、method、credential、server-owned identity、幂等键、价格或权限字段。
- 业务 API 响应必须先以 `unknown` 通过精确 Output Schema 和 closed error union，形成 Read/Command Execution Receipt；UI 只能消费授权 UI Data Projection，模型只能消费独立最小化的 Model Data Projection。
- Contract、Schema、Fixture、生成类型和测试必须在同一变更中保持一致。
- 失败必须 fail closed，并产生稳定、可验证的错误或 fallback；禁止静默吞错。

## 6. 质量门禁

日常必过：

```text
pnpm verify
```

交付或关闭 Beads 任务前必过：

```text
pnpm verify
```

门禁覆盖格式、Lint、严格类型、JSON/Schema/Fixture 闭包、单元测试、依赖方向、Git whitespace 和 Beads 图健康。

首个正式源码包创建时启用覆盖率门禁：普通模块行/函数不低于 85%、分支不低于 80%；Validator、Compiler、Action Guard、Digest 与权限边界按规范分支逐项提供正反 Fixture。覆盖率不能替代契约测试。

CI 平台不是权威；根级 pnpm 命令才是权威。GitLab、Jenkins 或其他内网 CI 只调用 `pnpm install --frozen-lockfile` 和 `pnpm verify`。

## 7. Beads 工作规范

任务图只使用三层：根 Epic、Gate/能力 Epic、可领取叶子任务。

每个叶子任务必须包含：

- 稳定 `externalRef`
- 规格文件与章节
- 明确范围和排除项
- 真实 blocking dependency
- 验收命令
- 证据文件位置

只有叶子任务可 claim 和 close。设计通过、开发授权、实现完成、真实环境验收分别记录，不能互相替代。多 Agent 开始工作前必须原子 claim；数据库升级和迁移只能由一个指定执行者完成。

初期不安装 Beads Git Hooks，也不使用 Husky/Lefthook。后续如需 Hooks，只保留一个 Hook 管理器并显式调用 Beads Hook，CI 仍为最终门禁。
