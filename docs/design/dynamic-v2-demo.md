# Dynamic V2 本地体验指南

## 1. 拓扑

```text
Browser / React Host :4173
        │ Host SDK HTTP + SSE
        ▼
Demo Gateway :8787
        ├─ OpenAI-compatible Decision / UI Planning（可选真实 DeepSeek）
        ├─ authorized READ Tool Loop / Projection / Validator / Compiler
        └─ explicit Action / COMMAND / Trusted Host boundary
        │ traditional JSON REST
        ▼
Demo Business API :8788
```

React 不持有 Key、Business API URL 或业务权限。Gateway 是演示版 A2UI Mesh 服务进程；Business
API 是接入项目仍会拥有的传统后端接口。两者数据是确定性的本地内存数据，不要求数据库。

## 2. 安装与启动

```bash
nvm use 24.18.0
corepack enable
pnpm install --frozen-lockfile
pnpm demo:dev
```

等待终端输出 `dynamic_v2_topology_ready` 后打开
[http://127.0.0.1:4173/](http://127.0.0.1:4173/)。

不配置模型时，HTTP/SSE 和业务服务仍真实运行，但 Chatbox 明确返回“动态模型尚未配置”；这是安全
降级，不是自然语言体验。

## 3. 可选 DeepSeek

使用交互式命令配置已经轮换的新 Key。输入不会显示，命令会原子写入权限为 `0600` 且 Git 已
忽略的 `.env.local`；`demo:dev` 会在启动 Gateway 前自动加载：

```bash
pnpm demo:configure
pnpm demo:dev
```

不要把 Key 粘贴到聊天、命令参数、Git、前端环境变量、Vite `VITE_*`、测试 Fixture 或截图。
Gateway `/health` 只报告 `providerConfigured: true|false`，不会回显 Key。`demo:check` 明确忽略
本地 Key，保证契约检查不会消耗模型额度。

Demo Gateway 会对 DeepSeek Chat Completions 显式发送 `thinking.type=disabled`。这是有意的协议边界：
Mesh 不保存或重放 Provider 私有思维链，而 DeepSeek 的思考模式在 Tool Call 后续请求中要求回传
`reasoning_content`。关闭思考模式不影响模型理解、READ Tool 选择和动态 UI Planning，只避免多轮
Tool 循环因缺少 Provider 私有字段而间歇失败。参考
[DeepSeek Thinking Mode](https://api-docs.deepseek.com/guides/thinking_mode)。

建议对话：

- `查询 2026-08-07 创建的用户`
- `查询演示用户08的所有信息`
- `只显示姓名和邮箱`
- `改成卡片，并统计总数`
- `我要点餐`
- `看看宫保鸡丁，两份中辣`

模型会自由选择 Tool 或澄清；快捷提示与上述句子都不进入固定路由。

查询完成后还可以继续说 `改成列表`、`只看统计`、`改成卡片`。这些回合复用当前任务已经授权的
结果，只重做 UI Planning，不会再次调用 Business API。订餐中，菜单、口味/份数和报价是可交互的
动态语义组件；确认订单以后切换到固定 COMMAND 与 Trusted Host 界面，支付成功只认服务端真相。

## 4. 验证

```bash
pnpm demo:check
pnpm demo:test:e2e
pnpm verify
```

CI 使用 Recorded Provider，不需要真实 Key。Live smoke 只验证“能选中授权 Tool、返回合法候选并
生成受控 UI”这一语义契约，不比较模型文本字节。

## 5. 接入真实项目时替换什么

- 保留前端 Host SDK/Renderer；替换主题、Chatbox 插槽和可选业务语义组件。
- 部署正式 Gateway；把 Provider credential 配进服务端 Secret 管理。
- 用项目自己的 BusinessPortBinding 替换 Demo REST 地址和数据。
- 保留传统 API 参数与事务；Gateway 只允许模型提出 Schema 合法参数并由 Tool Gateway 重验。
- COMMAND、支付、文件和身份操作继续走显式 Action/Trusted Host，不成为模型 Tool。
