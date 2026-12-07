# Mesh Gateway image profile

This is a production-neutral **base distribution profile**, not a preconfigured business service.

- `contract_test` mode starts only the deterministic protocol smoke adapter.
- `production` mode fails with `MESH_GATEWAY_DEPLOYMENT_COMPOSITION_REQUIRED` in the repository
  reference entrypoint.
- A real project builds its reviewed `MeshGatewayDeploymentComposition` into its deployment image;
  credentials and BusinessPort endpoints are resolved by that composition and are never copied
  into this base image or frontend bundle.
- Runtime tenant code upload/dynamic plug-in download is not supported.

Build context is the repository root:

```bash
docker build -f deploy/mesh-gateway/Dockerfile -t a2ui-mesh-gateway:local .
```

The resulting reference image is suitable for config/health smoke in `contract_test` mode. It is
not production-ready evidence until a project composition, deployment certification and external
environment acceptance are added.
