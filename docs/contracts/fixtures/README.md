# Project Integration v1 Fixtures

> 这些文件是设计期契约证据，不是已实现的业务接口、组件或 Runtime。

| 文件 | JSON Schema 结果 | 语义结果 | 唯一预期原因 |
|---|---|---|---|
| `single-read-no-extension.valid.json` | PASS | PASS | 默认 happy path：1 个 READ、单节点 Assembly、两个扩展数组为空 |
| `customer-detail.valid.json` | PASS | PASS | 高级组合正例：4 个 READ 构成有界 DAG；required/optional、snapshot、组件 Slot 与 React-only Adapter 闭合 |
| `customer-detail.registry-snapshot.json` | PASS | PASS | 为高级正例冻结 Action、Template、组件包字节、Lock、SBOM、Catalog Runtime、Compiler、Certified Profile 与客户端安装闭包 |
| `component-binding-propagation.valid.json` | PASS | PASS | 同一 Resolved Component Binding Set 贯穿 UiPlan、CompileInput、Resolved Release 与 Checkpoint |
| `component-binding-propagation.invalid.json` | PASS | FAIL | Checkpoint 换入另一份 Resolved Component Binding Set 摘要 |
| `component-binding-plan-partition.invalid.json` | PASS | FAIL | ValidatedUiPlan 换入另一租户 partition |
| `component-binding-release-registration.invalid.json` | PASS | FAIL | ResolvedScenarioRelease 换入另一 Registration |
| `host-action-injection.invalid.json` | PASS | FAIL | Expansion Template 注入的 Action 与 ComponentScenarioBinding/ActionDefinition 不同 |
| `host-evidence-membership.invalid.json` | PASS | FAIL | 选中相同 payloadDigest 但不同 ref 的 Conformance Evidence，不属于 Certified Runtime Profile |
| `multi-command-assembly.invalid.json` | FAIL | 不执行 | Assembly requirement 的 `effect=COMMAND`，而 Assembly 只允许 READ |
| `component-network.invalid.json` | FAIL | 不执行 | Host Component 的 `networkAccess=allowed`，而普通扩展必须禁止网络 |
| `cache-escalation.invalid.json` | PASS | FAIL | Assembly 节点的 cache maxAge 超过 Port capability |
| `snapshot-token-mismatch.invalid.json` | PASS | FAIL | Consumer 使用的 snapshot token Schema 与 Producer 不同 |
| `partition-mismatch.invalid.json` | PASS | FAIL | ComponentScenarioBinding 的 tenant 与 Bundle/Registration 不同 |
| `binding-partition-mismatch.invalid.json` | PASS | FAIL | BusinessPortBinding 的 tenant 与 Bundle/Registration 不同 |
| `outcome-coverage.invalid.json` | PASS | FAIL | Gateway outcomes 重复 customer 且没有精确覆盖全部 requirements |
| `read-receipt-origin.invalid.json` | PASS | FAIL | customer Port Receipt 被替换为 department 环境 Binding，违反单次调用来源链 |
| `required-read-failure.valid.json` | PASS | PASS | 唯一 required READ 超时后保留完整失败 Evidence，以空来源集合进入固定错误 Recipe |
| `expiry-chain.invalid.json` | PASS | FAIL | ViewData 与 Checkpoint 的有效期晚于 Assembly Evidence |
| `runtime-plugin-entrypoint.invalid.json` | PASS | FAIL | Runtime Plugin 的静态入口不在规范 package 文件清单中 |
| `runtime-package-file-integrity.invalid.json` | PASS | FAIL | package payload 摘要合法，但内联文件字节与声明的 SHA-256 不一致 |

验证顺序固定为：解析 JSON → `project-integration-v1.schema.json` 指定的 root/definition → payload digest/ref → 跨制品语义 Validator。结构失败时不得继续解析 endpoint、credential、Adapter 或发起网络调用。机器清单、文件摘要、目标 Schema、预期阶段和唯一 reason code 以 [`../project-integration-v1.fixture-set.json`](../project-integration-v1.fixture-set.json) 为权威。

`customer-detail.valid.json` 展示的是“多个接口 + 一个项目组件”的最大正例，不代表 Pilot 默认需要自定义组件。真实 Pilot 的推荐起点仍是一个 Port、一个 Assembly、零个 Host Component Extension。

## Wire A R0 Fixtures

`wire-a-fixed-recipe-v1.json`、`wire-a-view-data-v1.json`、`wire-a-expected-action-v1.json`、`wire-a-catalog-definition-v1.json`、`wire-a-ag-ui-run-v1.json`、`wire-a-mock-execution-authority-v1.json` 与 `wire-a-mutation-registry-v1.json` 是 Assemble T0-A 的冻结输入，不是 Runtime 实现。七者由 [`../wire-a-fixture-set-v1.json`](../wire-a-fixture-set-v1.json)按 ref + payloadDigest 绑定，并由 [`../wire-route-contract-v1.json`](../wire-route-contract-v1.json)选择。

FixtureSet 冻结了 15 个可执行 oracle：Mock Authority 给出固定时钟、Origin/CSRF、当前 revision/checkpoint 与 nonce 初态，Mutation Registry 给出每个变异的精确 JSON Patch、失败钩子、重放次数或探针期望；每项再绑定验证阶段、reason code、公开状态、证据类型与未来证据路径。成本和升级上限另以静态契约断言验收，不能再拿 happy path 代替。当前只证明这些输入和 oracle 可重算，不证明用例已由 Runtime 实现通过。
