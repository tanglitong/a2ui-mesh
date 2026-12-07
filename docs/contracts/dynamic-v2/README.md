# Dynamic V2 模型候选契约

本目录是 `A2M-DYNAMIC-V2` 两阶段模型主链的机器契约入口。

- `dynamic-v2-provider.schema.json` 是 `AgentTurnDecisionCandidate`、`ActiveConversationTaskContext` 和 `GenerativeUiPlanCandidate` 的 JSON Schema 权威。
- `dynamic-v2-provider.fixtures.json` 提供 Provider/TypeScript/Schema 等价性正反例。
- TypeScript 的 unknown-first 解析器位于 `packages/agent-runtime/src/conversational-contracts.ts` 与 `packages/generative-ui-core/src/compiler.ts`。

Decision Pass 只允许输出 `clarification` 或 `respond`。Provider 原生 READ Tool Candidate 继续走 `CandidateSchemaValidator` 与 `AuthorizedReadToolLoop`，不得伪装成结构化 decision。UI Planning Pass 只输出 `GenerativeUiPlanCandidate`；最终组件 ID、Catalog Runtime、Renderer、协议字段和权威 Action 均由服务端注入。

所有外部候选先作为 `unknown` 通过 Schema 和相同语义解析器。Schema 接受但 TypeScript 解析器拒绝、或反向不一致，都视为契约回归并阻止发布。

