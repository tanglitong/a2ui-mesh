# a2ui-mesh

**中文版（主）：[README.md](README.md)**

**A server-side compiler for LLM-generated UI.**

The model proposes a _semantic plan_. Your server validates it against your catalog, data projections and action allowlist, then compiles it into a deterministic [A2UI](https://github.com/a2ui-project/a2ui) v0.9 checkpoint. Your React app renders that checkpoint with Ant Design — or your Vue app with Element Plus. The model never emits HTML, CSS, JavaScript, design-system props, endpoints, credentials or business conclusions.

Business APIs, permissions, transactions and final truth stay in your business system. This repository does not replace them and does not call them on behalf of the model.

```
User message
  → Host SDK (Chatbox + conversation store)        packages/react-host-sdk
  → Conversation HTTP + SSE
  → Mesh Gateway                                    packages/platform-gateway
      → model decision pass / READ tool loop        packages/agent-runtime
      → authorized business READ                    packages/business-runtime
      → UI Data + Model Data projections            packages/ui-data-projection
      → semantic plan candidate
      → catalog / binding / action / budget checks  packages/generative-ui-core
      → deterministic A2UI checkpoint
  → cumulative checkpoint
  → React/AntD or Vue/Element renderer
  → standard A2UI action
  → gateway re-validation / workflow guard / COMMAND boundary
```

## Why it exists

Most "generative UI" libraries let a model emit a component tree in the browser, or emit code. That is fine for prototypes and unacceptable for a business system that already owns permissions, money and audit.

This project keeps the model on a leash with four mechanisms:

1. **A closed catalog.** 22 semantic capabilities (`Button`, `Card`, `DataTable`, `TextField`, `Money`, …). The model may combine them; it may not invent them, and it never sees Ant Design or Element Plus names.
2. **A deterministic compiler.** Same validated input → same A2UI output and stable component IDs. Unknown capabilities, unknown bindings, unregistered actions, forbidden authority fields, cycles, depth/size overruns and ambiguous structures fail closed.
3. **Content-addressed evidence.** Candidate, UI data projection, binding evidence, action manifest and read receipts all travel as `{ref, payloadDigest}`. Any identity mismatch aborts compilation.
4. **A business boundary the model cannot cross.** The model proposes a READ tool or a COMMAND candidate. Tool names, parameters, endpoints, credentials and idempotency keys are resolved by server-side registration. `COMMAND`, payment and trusted-host capabilities are only reachable through an explicit user action.

## Quickstart

Requires Node 24.18.x and pnpm 11.21.x (`toolchain.lock.json`).

```bash
nvm use 24.18.0        # or install Node 24.18.x
corepack enable
pnpm install --frozen-lockfile
pnpm demo:dev
```

Open <http://127.0.0.1:4173/>. This starts three processes: React host `4173`, demo gateway `8787`, demo business API `8788`.

Without a model key the HTTP/SSE path still runs end to end, but the Chatbox reports that the dynamic model is not configured — a deliberate degradation, not a regex fallback.

To use a real OpenAI-compatible model (DeepSeek by default):

```bash
pnpm demo:configure    # writes a 0600, git-ignored .env.local; input is not echoed
pnpm demo:dev
curl http://127.0.0.1:8787/health   # providerConfigured: true
```

Never put a key in `VITE_*`, a chat message, a screenshot or a committed file.

## What to read next

| Document                                                                                                                     | Content                                                                |
| ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)                                                                               | One-page architecture: layers, wire routes, evidence chain, invariants |
| [`docs/QUICKSTART.md`](docs/QUICKSTART.md)                                                                                   | Runnable paths, ports, verification commands, troubleshooting          |
| [`docs/project-integration-v1.md`](docs/project-integration-v1.md)                                                           | Integration contract: what a project must provide (zh-CN)              |
| [`docs/decisions/conversational-generative-architecture-v1.md`](docs/decisions/conversational-generative-architecture-v1.md) | Why the entry point moved from fixed pages to conversation (zh-CN)     |
| [`docs/design/`](docs/design/)                                                                                               | Detailed Chinese design and operations notes                           |

## Repository layout

```
packages/
  contracts/              protocol + JSON authorities, unknown-first schemas
  project-integration/    cross-artifact integration schemas and semantic validator
  semantic-catalog/       one executable semantic component API for React and Vue
  conversation-runtime/   canonical history, runs, surface ownership, sync/cancel
  agent-runtime/          provider adapters, tool candidates, read loop, output policy
  business-runtime/       business port, authorization, read receipts
  ui-data-projection/     UI data vs model data separation
  generative-ui-core/     plan schema, validation, normalization, A2UI compiler
  platform-gateway/       HTTP/SSE surface, UI planning, publication, fallbacks
  scenario-runtime/       registration isolation, CAS, surface lease, workflow guard
  command-runtime/        idempotent command envelope
  presentation-host/      framework-neutral surface lifecycle
  react-antd/             semantic components → Ant Design
  vue-element/            semantic components → Element Plus
  react-host-sdk/         Chatbox, conversation store, HTTP transport
  vue-host-sdk/           same, for Vue
apps/
  mesh-gateway/           production-neutral assembly boundary (config + composition)
  react-demo/             private Host-only browser demo
  demo-gateway/           private demo orchestration + provider adapter
  demo-business-api/      private demo REST business system
tests/
  fixtures/conformance/   business-neutral protocol/renderer fixtures
```

The runnable demo is React-only. Vue packages are covered by cross-renderer conformance tests but have no example app in this repository.

## Status

- Local engineering implementation with automated gates; `pnpm verify` is the authority.
- All packages are `private`. Nothing is published to npm, no OCI image is built here, no enterprise identity, real business API, payment provider or production deployment is included.
- A green gate proves code and contract consistency inside this repository. It is not evidence of product value, production readiness or user adoption.

## License

Apache-2.0. See [LICENSE](LICENSE).

---

中文版（主文档）：[README.md](README.md)
