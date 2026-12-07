# 长篇设计资料

这里是中文长篇设计与历史记录，配合顶层的 [`README.md`](../../README.md)、[`ARCHITECTURE.md`](../ARCHITECTURE.md)、[`QUICKSTART.md`](../QUICKSTART.md) 使用。它们在裁剪仓库时被保留，但不是对外第一入口；**部分交叉链接可能指向已删除的历史验收文件（Gate 记录、审计报告、证据 JSON）**，阅读时以当前代码为准。

| 文档 | 内容 | 状态 |
|---|---|---|
| [`usage.md`](usage.md) | 使用与接入指南：启动、前端、网关、业务接口、表单、组件扩展、排错 | 现行 |
| [`current-architecture.md`](current-architecture.md) | 当前物理责任、接入方义务、分发与证据优先级 | 现行 |
| [`dynamic-v2-demo.md`](dynamic-v2-demo.md) | 三服务 Demo 的本地体验与替换点 | 现行 |
| [`engineering-standards.md`](engineering-standards.md) | 工具链、边界、TypeScript 与契约规范、质量门禁 | 部分历史（含已移除的 Gate 名称） |
| [`architecture.md`](architecture.md) | 长篇设计推演：分层、协议、Catalog、恢复、安全、演进 | 历史设计记录 |
| [`design.md`](design.md) | 架构设计方案（目标与取舍） | 历史设计记录 |

英文入口：[`README.en.md`](../../README.en.md)、[`ARCHITECTURE.en.md`](../ARCHITECTURE.en.md)、[`QUICKSTART.en.md`](../QUICKSTART.en.md)。

## 已移除的内容

为了对外开源，仓库删除了只服务于内部验收流程的材料：Gate 契约与激活动作记录、逐 Gate 验收证据、审计/评审报告、生产运维手册、旧 Wire A 固定 Recipe 代码路径与 `production-runtime` 参考实现、以及 Playwright 截图产物。

这些材料的结论（本地工程门禁曾整体通过）属于历史记录，不再作为当前仓库能力的证据；当前能力的唯一证据是可执行的门禁与测试：

```bash
pnpm verify
```