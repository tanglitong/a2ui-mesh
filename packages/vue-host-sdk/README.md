# @a2ui-mesh/vue-host-sdk

Vue 3 host adapter for mounting an A2UI Mesh conversation through the public Gateway contract.

The SDK owns only host lifecycle concerns: authenticated conversation opening, server-resolved presentation profiles, Vue/Element Surface mounting, current-Surface Action dispatch and deterministic cleanup. It does not call business APIs, run models, interpret Scenario state or accept native Element Plus props.

```ts
import { SessionPresentationPlacementStore, VueHostSdk } from '@a2ui-mesh/vue-host-sdk';

const sdk = await VueHostSdk.create({
  // Gateway, auth, fallback and installed presentation contracts.
  presentationPlacementStore: new SessionPresentationPlacementStore(window.sessionStorage),
});

const conversation = await sdk.mount(root, { entrypointId: 'food-order-menu' });
await conversation.openWorkspace(workspaceRoot);
await conversation.returnToChat();
await conversation.dispose();
```

Each root has an isolated conversation. A disposed root can be mounted again; stale Surface Actions and unsupported presentation profiles fail closed.

Presentation values come only from the server-resolved, content-addressed theme and localization contracts installed in the host. The SDK maps those semantic values to Element Plus `ConfigProvider` and scoped CSS variables; A2UI messages cannot provide CSS or native Element props.

Every mount owns a measurable inert staging root, a Surface-local Teleport root, scoped focus/reduced-motion styles and an isolated z-index lease. Workspace remains opt-in; transfer renders the same validated Checkpoint and leaves only a noninteractive summary at the source. Commit transfers focus by semantic component identity, and final disposal removes the Vue app, Teleport/style roots and coordinator lease before returning focus to the host trigger. The package never modifies `body` or `html` presentation state.
