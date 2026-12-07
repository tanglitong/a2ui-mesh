# Business-neutral Conformance Fixtures

此目录保存平台 Runtime 与 Renderer 共用的纯技术输入，不是内置业务场景。Fixture 只使用中性容器、字段、集合、Binding、Action 和 Checkpoint 身份，禁止订餐、客户、用户、部门、订单、支付等领域语义。

## 用途

- 验证最小 Surface、组件图和绝对 Binding；
- 验证 Collection scope 与解析后的稳定绝对路径；
- 验证标准 Action、authority sidecar 与 fail-closed 行为；
- 验证累计 Checkpoint、重放、摘要冲突和旧 revision 拒绝；
- 用同一语义输入验证 React/AntD 与 Vue/Element Renderer 生命周期。

## 文件

- `suite.json`：内容寻址的 13 项正反用例清单与期望 reason code；
- `renderer-checkpoints.json`：两个 Renderer 共用的 neutral Checkpoint；
- 具体 Wire 输入通过 suite 中的 ref/digest 指向已冻结的 `docs/contracts/fixtures`，避免复制第二份协议真相。

## 边界

Fixture 可以被测试和认证工具读取，但必须排除在 npm tarball 与 Gateway 镜像之外。需要用户旅程、Mock API、状态机或业务组件时，应放入私有 `apps/react-demo` 或接入项目自己的仓库，而不是扩展本目录为 Scenario Pack。

验证：

```bash
pnpm verify:conformance-fixtures
pnpm verify:distribution
```
