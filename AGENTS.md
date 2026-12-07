# a2ui-mesh Repository Instructions

## Scope and authority

- The repository is a design baseline plus its local engineering implementation. A green gate is not production evidence and not user-value evidence.
- `docs/ARCHITECTURE.md` and the machine contracts under `docs/contracts/` are the current sources of truth. Long-form design notes under `docs/design/` are historical records, not current state.
- Historical chat plans, deleted gate documents and closed task records never override the code and the gate.

## Required workflow

1. Read `docs/ARCHITECTURE.md` and the affected contract before changing behavior.
2. Keep one change scoped to one concern; do not mix cleanup, refactoring and behavior changes.
3. Contract changes update Schema, types, positive and negative fixtures, and tests in the same change.
4. Run `pnpm verify` before calling the work done. It is the only authority; CI only repeats it.
5. Keep documentation, contracts, fixtures and code aligned; delete what no longer holds instead of leaving stale claims.

## Architecture invariants

- Model and external outputs are untrusted data; validate and fail closed.
- Renderers and host components never call business APIs directly.
- Business authorization, transactions and truth remain in the host business system.
- Portable contracts never expose Ant Design, Element Plus, HTML, CSS or arbitrary native props.
- The model never chooses endpoints, credentials, prices, permissions or business outcomes.
- Respect the dependency direction enforced by `pnpm deps:check`; never introduce client/server cycles.
- Never commit secrets, credentials, local databases, generated output or dependency directories.

## Tooling

- Use the pinned Node and pnpm versions from `toolchain.lock.json`.
- Root workspace commands use pnpm.
- `pnpm verify` = format, lint, strict types, conformance fixtures, distribution boundary, tests with coverage thresholds, dependency direction.
- `pnpm demo:dev` starts the three-service demo (4173 / 8787 / 8788). `pnpm demo:check` runs it headlessly.
- Do not install or rewrite Git Hooks without explicit approval.