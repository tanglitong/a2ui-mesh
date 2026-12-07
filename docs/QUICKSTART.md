# 快速开始

英文版见 [`QUICKSTART.en.md`](QUICKSTART.en.md)。

## 1. 前置

- Node.js **24.18.x**、pnpm **11.21.x**，以 [`../toolchain.lock.json`](../toolchain.lock.json) 为准。
- 启用 Corepack：`corepack enable`。
- 可选：一个 OpenAI 兼容的模型 Key（默认 DeepSeek），用于真实动态对话。

```bash
nvm use 24.18.0
pnpm install --frozen-lockfile
```

## 2. 运行 Demo

```bash
pnpm demo:dev
```

三个进程：

| 服务 | 地址 | 职责 |
|---|---|---|
| React 宿主 | <http://127.0.0.1:4173/> | Chatbox、Host SDK、渲染器 |
| 演示 Gateway | <http://127.0.0.1:8787/> | 会话、Agent、投影、编译器 |
| 演示业务 API | <http://127.0.0.1:8788/> | 传统 REST 数据、订单 |

`pnpm demo:dev` 会先构建；拓扑就绪后打印 `dynamic_v2_topology_ready`。`pnpm demo:check` 执行同样的三服务冒烟检查后退出。

未配置 Key 时 Chatbox 会明确回答"动态模型尚未配置"——这是预期的降级，不存在用正则假装理解的路径。

## 3. 接入真实模型

```bash
pnpm demo:configure   # 交互式，输入不回显
pnpm demo:dev
```

Key 会被原子写入被 Git 忽略、权限 `0600` 的 `.env.local`，只有 Gateway 进程读取。验证：

```bash
curl http://127.0.0.1:8787/health
# { "providerConfigured": true, ... }
```

不要把 Key 写进 `VITE_*`、提交、聊天或截图。

## 4. 试几句（配置 Key 后）

- `查询 2026-08-07 创建的用户` —— 自由查询，模型自选 READ Tool
- `只显示姓名和邮箱` —— 同一任务，重新生成布局
- `改成卡片，并统计总数` —— 只重做 UI 规划，不重复调业务接口
- `我要点餐` → `看看宫保鸡丁，两份中辣` —— 受保护工作流，先报价再下单

工具与布局都由模型决定；提示词只是建议，不是路由。

## 5. 验证

```bash
pnpm format:check        # prettier
pnpm lint                # eslint
pnpm typecheck           # 严格 TypeScript + 项目引用
pnpm test                # vitest + 覆盖率阈值
pnpm deps:check          # dependency-cruiser，强制依赖方向
pnpm verify:conformance  # 业务中立协议/渲染器 Fixture
pnpm verify:distribution # 私有包边界与可发布闭包
pnpm verify              # 以上全部，按顺序（先 build）
```

`pnpm demo:test:e2e` 跑三个服务的测试套件；`pnpm demo:check` 跑真实拓扑冒烟。

## 6. 接入真实项目

最小可行接入：

1. 在宿主应用安装 `@a2ui-mesh/react-host-sdk` 与 `@a2ui-mesh/react-antd`（或 Vue 那一对）。
2. 注册一个入口：`entrypointId`、允许的来源、主题与语言 Profile。
3. 部署 `apps/mesh-gateway`，用自己的 Composition 接认证、Provider、Registration、业务端口绑定与持久化。
4. 业务 API 保持原样——普通 REST/RPC。把允许的 Tool 参数确定性地映射到 path/query/header/body，响应先按 `unknown` 校验再投影。
5. 为组件投影 UI Data，为模型投影更小的 Model Data；两者不可互换。
6. 只在业务顺序重要时增加 WorkflowGuard。
7. 只有在语义 Catalog 确实缺能力时才增加宿主组件扩展——扩展不能联网、不能持有 Secret、不能直接写业务。

细节见 [`project-integration-v1.md`](project-integration-v1.md)。

## 7. 排错

| 现象 | 原因 | 处理 |
|---|---|---|
| `Unsupported engine` 警告 | Node 不是 24.18.x | `nvm use 24.18.0` |
| Chatbox 提示模型未配置 | Gateway 进程里没有 Key | `pnpm demo:configure` 后重启 `pnpm demo:dev` |
| `/health` 返回 `providerConfigured: false` | Key 缺失或未重启 | 重新配置并检查 Gateway 日志 |
| 端口被占用 | 上一次拓扑没退干净 | 停掉旧进程；4173/8787/8788 固定 |
| Origin 被拒绝 | 来源不在白名单 | 用 `http://127.0.0.1:4173`，不要用其他别名 |
| 覆盖率阈值导致测试失败 | 有分支失去覆盖 | 补对应用例；阈值不可下调 |