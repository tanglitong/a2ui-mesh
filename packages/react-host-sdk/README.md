# `@a2ui-mesh/react-host-sdk`

React + Ant Design 宿主的公共接入包。宿主只依赖本包，不需要导入 Gateway、Scenario、Catalog Runtime 或 Renderer 内部模块。

```ts
import {
  ReactHostSdk,
  SessionPresentationPlacementStore,
  createHttpHostGateway,
} from '@a2ui-mesh/react-host-sdk';

const sdk = await ReactHostSdk.create({
  authProvider: {
    async getCredential() {
      return {
        credentials: 'include',
        headers: { 'x-csrf-token': await loadCsrfToken() },
      };
    },
  },
  clientInstanceId: crypto.randomUUID(),
  enabledScenarios: ['primary-scenario', 'secondary-scenario'],
  environment: 'test',
  fallback: {
    provider: registeredFallbackProvider,
    registeredRouteId: 'host-safe-fallback',
  },
  gateway: createHttpHostGateway(),
  gatewayUrl: 'https://mesh.example.internal',
  localizationProfiles: installedLocalizationProfiles,
  locale: 'zh-CN',
  origin: window.location.origin,
  presentationPlacementStore: new SessionPresentationPlacementStore(window.sessionStorage),
  projectId: 'project-a',
  themeProfileId: 'default',
  themeProfiles: installedThemeProfiles,
  timeZone: 'Asia/Shanghai',
});

const primaryRoot = document.querySelector<HTMLElement>('#primary-a2ui');
const secondaryRoot = document.querySelector<HTMLElement>('#secondary-a2ui');
if (primaryRoot === null || secondaryRoot === null) throw new Error('A2UI mount root is missing');

const primary = await sdk.mount(primaryRoot, {
  entrypointId: 'primary-menu',
});

const secondary = await sdk.mount(secondaryRoot, {
  entrypointId: 'secondary-menu',
});

const workspaceRoot = document.querySelector<HTMLElement>('#a2ui-workspace');
if (workspaceRoot === null) throw new Error('Workspace root is missing');

// Workspace 仍然渲染同一个已验证 Checkpoint；只有用户显式操作才会转移展示所有权。
await primary.openWorkspace(workspaceRoot);
await primary.returnToChat();

// 页面卸载时只释放各自的 Surface、Overlay 和焦点状态。
await primary.dispose();
await secondary.dispose();
```

`projectId`、`enabledScenarios`、语言、时区和主题均为客户端请求提示。可信 Registration、权限以及最终 Presentation Profile 由 Gateway 解析；SDK 只接受本地已安装且摘要完全匹配的 Profile。每次 Action 都重新调用 `authProvider`，避免长期会话复用过期认证。Workspace 默认关闭；转移后只有一个宿主可交互，原位置仅显示不可交互的状态摘要。

本包不调用宿主业务 API，不接收支付密钥，也不允许远程下载组件代码。业务接口、事务和最终业务状态仍由 Gateway 后的 Business Port 与宿主业务系统负责。
