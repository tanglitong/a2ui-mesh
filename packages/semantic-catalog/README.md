# `@a2ui-mesh/semantic-catalog`

Renderer-neutral semantic component API authority for A2UI Mesh.

The package owns the portable Zod contracts consumed by both the React/AntD and Vue/Element
renderer adapters. It deliberately contains no renderer component, business entity, Gateway
runtime, or native framework prop. The content-addressed Catalog metadata in
`packages/contracts/src/generative-semantic-catalog-v2.json` defines component membership,
ordering, portable prop names, and requiredness; the drift test fails whenever that metadata and
the shared executable schemas diverge.

Renderer packages own only framework-specific rendering and lifecycle behavior. A portable field
change is implemented once here and is then observed by both renderers through the same schema
object identity.
