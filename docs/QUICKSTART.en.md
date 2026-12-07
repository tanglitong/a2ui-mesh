# Quickstart

> 中文版（主）：[QUICKSTART.md](QUICKSTART.md)

## 1. Prerequisites

- Node.js **24.18.x** and pnpm **11.21.x** — pinned in [`toolchain.lock.json`](../toolchain.lock.json).
- Corepack enabled: `corepack enable`.
- Optional: an OpenAI-compatible model key (DeepSeek by default) for real generative conversation.

```bash
nvm use 24.18.0
pnpm install --frozen-lockfile
```

## 2. Run the demo

```bash
pnpm demo:dev
```

Three processes start:

| Service | URL | Role |
|---|---|---|
| React host | <http://127.0.0.1:4173/> | Chatbox, Host SDK, renderer |
| Demo gateway | <http://127.0.0.1:8787/> | Conversation, agent, projection, compiler |
| Demo business API | <http://127.0.0.1:8788/> | Traditional REST data, orders |

`pnpm demo:dev` builds first and prints `dynamic_v2_topology_ready` when the topology is reachable. `pnpm demo:check` runs the same three-service smoke check and exits.

Without a key the Chatbox answers that the dynamic model is not configured. That is the intended degradation; there is no regex route pretending to understand.

## 3. Enable a real model

```bash
pnpm demo:configure   # interactive; input is not echoed
pnpm demo:dev
```

The key is written atomically to a git-ignored `.env.local` with mode `0600`, loaded only by the gateway process. Verify with:

```bash
curl http://127.0.0.1:8787/health
# { "providerConfigured": true, ... }
```

Never place a key in `VITE_*`, a commit, a chat message or a screenshot.

## 4. Try conversations (with a key)

- `查询 2026-08-07 创建的用户` — free-form query, model picks the READ tool
- `只显示姓名和邮箱` — same task, regenerated layout
- `改成卡片，并统计总数` — new UI plan, no second business call
- `我要点餐` → `看看宫保鸡丁，两份中辣` — guarded workflow, quote before order

The model chooses tools and layouts. Prompt chips are suggestions, not routes.

## 5. Verify

```bash
pnpm format:check      # prettier
pnpm lint              # eslint
pnpm typecheck         # strict TypeScript, project references
pnpm test              # vitest + coverage thresholds
pnpm deps:check        # dependency-cruiser, enforced import direction
pnpm verify:conformance # business-neutral protocol/renderer fixtures
pnpm verify:distribution # must remain private, publishable closure
pnpm verify            # all of the above, in order
```

`pnpm demo:test:e2e` runs the three service test suites. `pnpm demo:check` runs the live topology smoke test.

## 6. Plug in a real project

Minimum viable integration:

1. Install `@a2ui-mesh/react-host-sdk` and `@a2ui-mesh/react-antd` (or the Vue pair) in your host app.
2. Register one entrypoint: `entrypointId`, allowed origins, theme and locale profiles.
3. Deploy `apps/mesh-gateway` with your own composition: authentication, provider, registration, business port binding, persistence.
4. Keep your business API as it is — plain REST/RPC. Map the allowed tool parameters to path/query/header/body deterministically, and validate the response as `unknown` before projecting it.
5. Project UI data for components and a smaller model data projection for the model; they are never interchangeable.
6. Add a workflow guard only where business ordering matters.
7. Add a host component extension only if the semantic catalog genuinely lacks a capability — extensions have no network access, no secrets and no direct business writes.

Details: [`project-integration-v1.md`](project-integration-v1.md).

## 7. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `Unsupported engine` warning | Node is not 24.18.x | `nvm use 24.18.0` |
| Chatbox says the model is not configured | No key in the gateway process | `pnpm demo:configure`, restart `pnpm demo:dev` |
| `providerConfigured: false` in `/health` | Key missing or gateway not restarted | Re-run the configure step, check the gateway log |
| Port already in use | Previous topology still running | Stop it; ports 4173/8787/8788 are fixed |
| Origin rejected | Request origin is not allowlisted | Use `http://127.0.0.1:4173`, not another host alias |
| Test failure on coverage thresholds | A branch lost coverage | Add the failing case; thresholds are not advisory |