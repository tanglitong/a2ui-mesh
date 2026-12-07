# Architecture

> 中文版（主）：[ARCHITECTURE.md](ARCHITECTURE.md)

One page, current state. Detailed Chinese design notes live in [`design/`](design/).

## 1. Position

a2ui-mesh is the server-side layer between a conversational agent and a business UI:

- **Input:** a user message, or a standard A2UI action.
- **Output:** a cumulative A2UI v0.9 checkpoint published as an activity on a conversation timeline.
- **Never:** HTML/CSS/JS, design-system props, endpoints, credentials, permission conclusions, prices, or business success claims produced by the model.

Business systems keep their REST/RPC APIs, authorization, transactions, idempotency and final truth. Components never call business APIs.

## 2. Layers

| Layer | Package | Owns | Must not |
|---|---|---|---|
| Wire | `contracts` | Protocol types, checkpoint validation, `{ref, payloadDigest}` identity | Import Node, React, Gateway |
| Conversation | `conversation-runtime` | Canonical history, runs, events, surface ownership, sync/cancel, idempotency | Know a provider, business port or renderer |
| Agent | `agent-runtime` | Trusted prompt, model egress receipts, tool candidates, READ loop, output policy | Execute COMMAND, import a renderer |
| Business | `business-runtime` | Port binding, authorization, output schema, read receipts | Import renderers or model code |
| Projection | `ui-data-projection` | Separate UI data from model data | Leak model-only or UI-only fields across |
| UI planning | `platform-gateway` | Candidate production, form constraints, publication, repair/fallback | Trust the candidate |
| Compile | `generative-ui-core` | Plan schema, catalog/binding/action/graph/budget validation, deterministic A2UI | Call a model or a business API |
| Render | `react-antd`, `vue-element` | Semantic capability → host component, drafts, local validation, action emission | Infer permissions or call business APIs |
| Host | `react-host-sdk`, `vue-host-sdk` | Chatbox, conversation store, transport, surface lifecycle | Hold model keys or business URLs |

Dependency direction is enforced by `pnpm deps:check`. Feature packages never depend on a gateway; gateways assemble them.

## 3. Conversation wire

`platform-gateway` exposes (implementing `HostConversationGatewayPort`):

```
GET    /health
POST   /v1/conversations                          open
DELETE /v1/conversations/:id                      close
POST   /v1/conversations/:id/messages             send message → run
GET    /v1/conversations/:id/events               SSE event stream
POST   /v1/conversations/:id/actions              dispatch a standard action
POST   /v1/conversations/:id/sync                 resume after reconnects
POST   /v1/conversations/:id/runs/:runId/cancel   cancel generation
```

Everything is scoped by `{organizationId, projectId, tenantId, environment}` + `registrationId` + `threadId` + `conversationId`. No map is keyed by `threadId` alone.

## 4. One turn

```
message
→ ConversationRuntime.admit (cursor CAS, dedupe by messageId)
→ conversationResponder (injected by the deployment composition)
    → model decision candidate (text / READ tool / UI plan)
    → READ tool: registration → input schema → authorization → REST call
                 → unknown-first output schema → read receipt
    → UI data projection + binding evidence + action manifest
    → semantic plan candidate
    → GenerativeUiCompiler: catalog, bindings, actions, graph, budgets, digests
    → publication coordinator (one repair attempt, else fixed_fallback)
→ history commit + AG-UI run events + activity snapshot (checkpoint)
→ SSE delivery
```

A failed validation never partially renders. The fallback is a text answer, the last known-good checkpoint, or a fixed template.

## 5. Compilation rules

A candidate may express: intent, `capabilityId`, parent/child edges, stable local keys, bindings into validated UI data, allowlisted `actionDefinitionId`, variants and presentation hints.

A candidate may **not** express: `catalogId`, renderer profile, protocol version, final component IDs, native props, HTML/CSS/URLs, SQL, tool names, endpoints, credentials, permission outcomes, prices, stock, approval or order state.

Hard budget (`G3_RESOURCE_BUDGET`): 80 nodes, depth 8, 12 actions, 64 bindings, 100 repeated items, 128 KB plan, 32 KB text.

## 6. Catalog

`packages/contracts/src/generative-semantic-catalog-v2.json` is the authority; `semantic-catalog` turns it into one executable Zod API shared by both renderers; drift tests reject divergence.

22 capabilities: `Button`, `Card`, `CheckBox`, `ChoicePicker`, `Column`, `DataTable`, `List`, `Metric`, `Row`, `StatusBadge`, `Text`, `TextField`, `Alert`, `Descriptions`, `Divider`, `EmptyState`, `Grid`, `Image`, `Money`, `NumberStepper`, `Progress`, `Result`.

The catalog is an allowed capability set, not a fixed page set. Business ordering (e.g. customization → quote → confirm → pay) is enforced by a workflow guard, not by freezing the layout.

## 7. Three modes

| Mode | Use | UI shape | Authority |
|---|---|---|---|
| `generative_catalog` | Queries, display, forms, low-risk interaction (default) | Model composes allowed capabilities | READ/transition candidates only |
| `guarded_workflow` | Ordering, approval, payment | Layout stays dynamic; required semantic roles are fixed | Workflow guard + action/command boundary |
| `fixed_fallback` | Model, validation, catalog or network failure | Text, last known-good checkpoint, template | No new capability |

## 8. Invariants

1. Model output, business responses, persisted state and client input are `unknown` until a schema and policy accept them.
2. Compilation is deterministic and content-addressed; equal validated input yields equal output.
3. Fail closed, with a stable reason code — never a silent partial render.
4. Three separate guarantees, never substituted: schema correctness, authorization correctness, business correctness.
5. Renderers are dumb: they interpret validated checkpoints, they never repair illegal graphs.
6. No runtime code download, no tenant code upload, no secrets in packages.