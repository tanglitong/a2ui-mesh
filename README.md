# a2ui-mesh

**服务端生成式 UI 编译器。**

模型只提出一份**语义计划**；你的服务端按 Catalog、数据投影和 Action 白名单校验它，再编译成确定性的 [A2UI](https://github.com/a2ui-project/a2ui) v0.9 Checkpoint；React 用 Ant Design 渲染，或 Vue 用 Element Plus 渲染。模型永远不输出 HTML、CSS、JavaScript、组件库原生 Props、接口地址、凭证或业务结论。

业务 API、权限、事务和最终真相继续留在业务系统里。本仓库不替代它们，也不代替模型调用它们。

```
用户消息
  → Host SDK（Chatbox + 会话状态仓库）              packages/react-host-sdk
  → 会话 HTTP + SSE
  → Mesh Gateway                                    packages/platform-gateway
      → 模型决策 / READ Tool 循环                    packages/agent-runtime
      → 已授权的业务 READ                            packages/business-runtime
      → UI Data 与 Model Data 分离投影               packages/ui-data-projection
      → 语义计划候选
      → Catalog / Binding / Action / 预算校验        packages/generative-ui-core
      → 确定性 A2UI Checkpoint
  → 累计 Checkpoint
  → React/AntD 或 Vue/Element Renderer
  → 标准 A2UI Action
  → Gateway 重验 / WorkflowGuard / COMMAND 边界
```

## 为什么需要它

多数"生成式 UI"库让模型在浏览器里直接吐组件树，或者干脆吐代码。做原型没问题，但对一个已经托管权限、金钱和审计的业务系统不可接受。

这个项目用四个机制把模型关进笼子：

1. **封闭的 Catalog。** 22 个语义能力（`Button`、`Card`、`DataTable`、`TextField`、`Money`……）。模型可以在预算内自由组合，但不能发明组件，也看不到 Ant Design 或 Element Plus 的名字。
2. **确定性编译器。** 相同的合法输入必然产出相同的 A2UI 与稳定组件 ID。未知能力、未知 Binding、未注册 Action、越权字段、成环、超深度/超体积、结构歧义，一律 fail closed。
3. **内容寻址证据。** 候选、UI 数据投影、Binding 证据、Action 清单、READ Receipt 全部以 `{ref, payloadDigest}` 传递；任何一环身份不符就中止编译。
4. **模型无法跨越的业务边界。** 模型只能提出 READ Tool 或 COMMAND 候选；Tool 名称、参数、endpoint、凭证、幂等键全部由服务端注册表决定；`COMMAND`、支付、受信宿主只能由用户显式 Action 进入。

## 快速开始

需要 Node 24.18.x 与 pnpm 11.21.x（见 `toolchain.lock.json`）。

```bash
nvm use 24.18.0        # 或安装 Node 24.18.x
corepack enable
pnpm install --frozen-lockfile
pnpm demo:dev
```

打开 <http://127.0.0.1:4173/>。该命令同时启动三个进程：React 宿主 `4173`、演示 Gateway `8787`、演示业务 API `8788`。

未配置模型时 HTTP/SSE 链路仍然真实运行，但 Chatbox 会明确提示"动态模型尚未配置"——这是有意的安全降级，不是用正则冒充理解。

接入真实 OpenAI 兼容模型（默认 DeepSeek）：

```bash
pnpm demo:configure    # 交互式写入权限 0600、被 Git 忽略的 .env.local，输入不回显
pnpm demo:dev
curl http://127.0.0.1:8787/health   # providerConfigured: true
```

不要把 Key 放进 `VITE_*`、聊天、截图或任何提交文件。

## 文档

| 文档                                                                                                                         | 内容                                                          |
| ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)                                                                               | 一页架构：分层、会话 Wire 路由、证据链、不变量                |
| [`docs/QUICKSTART.md`](docs/QUICKSTART.md)                                                                                   | 可运行路径、端口、验证命令、排错                              |
| [`docs/project-integration-v1.md`](docs/project-integration-v1.md)                                                           | 项目接入契约：接入方必须提供什么                              |
| [`docs/decisions/conversational-generative-architecture-v1.md`](docs/decisions/conversational-generative-architecture-v1.md) | 为什么入口从固定页面改为对话                                  |
| [`docs/design/`](docs/design/)                                                                                               | 长篇设计与历史记录（架构推演、使用指南、工程规范、Demo 说明） |

英文入口：[`README.en.md`](README.en.md)、[`docs/ARCHITECTURE.en.md`](docs/ARCHITECTURE.en.md)、[`docs/QUICKSTART.en.md`](docs/QUICKSTART.en.md)。

## 仓库结构

```
packages/
  contracts/              协议与 JSON 权威，unknown-first Schema
  project-integration/    跨制品接入 Schema 与语义校验器
  semantic-catalog/       React/Vue 共用的可执行语义组件 API
  conversation-runtime/   规范历史、Run、Surface 所有权、sync/cancel
  agent-runtime/          Provider 适配、Tool 候选、READ 循环、输出策略
  business-runtime/       业务端口、授权、READ Receipt
  ui-data-projection/     UI Data 与 Model Data 分离
  generative-ui-core/     计划 Schema、校验、规范化、A2UI 编译器
  platform-gateway/       HTTP/SSE 表面、UI 规划、发布与降级
  scenario-runtime/       入口隔离、CAS、Surface 租约、WorkflowGuard
  command-runtime/        幂等 COMMAND 信封
  presentation-host/      框架中立的 Surface 生命周期
  react-antd/             语义组件 → Ant Design
  vue-element/            语义组件 → Element Plus
  react-host-sdk/         Chatbox、会话状态仓库、HTTP 传输
  vue-host-sdk/           Vue 版同上
apps/
  mesh-gateway/           生产中立的组装边界（配置 + Composition）
  react-demo/             私有 Host-only 浏览器 Demo
  demo-gateway/           私有 Demo 编排 + Provider 适配
  demo-business-api/      私有 Demo REST 业务系统
tests/
  fixtures/conformance/   业务中立的协议与渲染器 Fixture
```

可运行的 Demo 只有 React 一条；Vue 包由跨渲染器一致性测试覆盖，仓库内没有示例应用。

## 状态

- 本地工程实现 + 自动化门禁，`pnpm verify` 是唯一权威。
- 全部包为 `private`。未发布 npm、未构建 OCI 镜像，不含企业身份、真实业务 API、支付通道或生产部署。
- 门禁绿只证明仓库内的代码与契约自洽，不代表产品价值、生产可用或用户采用。

## License

Apache-2.0，见 [LICENSE](LICENSE)。
