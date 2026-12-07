/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular-dependencies',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'platform-distribution-does-not-import-private-demo',
      severity: 'error',
      from: { path: '^(packages|apps/(wire-gateway|mesh-gateway))' },
      to: { path: '^apps/react-demo' },
    },
    {
      name: 'mesh-gateway-does-not-import-private-demo-or-renderers',
      severity: 'error',
      from: { path: '^apps/mesh-gateway' },
      to: {
        path: '^apps/(demo-business-api|demo-gateway|react-demo)|^packages/(demo-contracts|react-antd|vue-element)',
      },
    },
    {
      name: 'contracts-remain-runtime-neutral',
      severity: 'error',
      from: { path: '^packages/contracts' },
      to: { path: '^(apps|packages/(gateway-core|react-antd))' },
    },
    {
      name: 'semantic-catalog-remains-framework-business-and-runtime-neutral',
      severity: 'error',
      from: { path: '^packages/semantic-catalog' },
      to: {
        path: '^(apps|scenario-packs|packages/(agent-runtime|business-runtime|command-runtime|gateway-core|platform-gateway|project-integration|react-antd|react-host-sdk|scenario-runtime|ui-data-projection|vue-element|vue-host-sdk))',
      },
    },
    {
      name: 'project-integration-remains-server-neutral',
      severity: 'error',
      from: { path: '^packages/project-integration' },
      to: { path: '^(apps|packages/(gateway-core|react-antd))' },
    },
    {
      name: 'business-runtime-does-not-import-renderers-or-apps',
      severity: 'error',
      from: { path: '^packages/business-runtime' },
      to: { path: '^(apps|packages/(gateway-core|react-antd))' },
    },
    {
      name: 'ui-data-projection-remains-business-model-and-renderer-neutral',
      severity: 'error',
      from: { path: '^packages/ui-data-projection' },
      to: {
        path: '^(apps|scenario-packs|packages/(agent-runtime|business-runtime|command-runtime|gateway-core|platform-gateway|project-integration|react-antd|scenario-runtime|vue-element))',
      },
    },
    {
      name: 'generative-ui-core-remains-model-business-and-renderer-neutral',
      severity: 'error',
      from: { path: '^packages/generative-ui-core' },
      to: {
        path: '^(apps|scenario-packs|packages/(agent-runtime|business-runtime|command-runtime|gateway-core|platform-gateway|project-integration|react-antd|scenario-runtime|ui-data-projection|vue-element))',
      },
    },
    {
      name: 'scenario-runtime-does-not-import-business-renderers-or-apps',
      severity: 'error',
      from: { path: '^packages/scenario-runtime' },
      to: { path: '^(apps|packages/(business-runtime|gateway-core|react-antd))' },
    },
    {
      name: 'conversation-runtime-remains-business-framework-and-transport-neutral',
      severity: 'error',
      from: { path: '^packages/conversation-runtime' },
      to: {
        path: '^(apps|scenario-packs|packages/(agent-runtime|business-runtime|command-runtime|gateway-core|platform-gateway|presentation-host|project-integration|react-antd|react-host-sdk|scenario-runtime|vue-element|vue-host-sdk))',
      },
    },
    {
      name: 'command-runtime-does-not-import-business-renderers-or-apps',
      severity: 'error',
      from: { path: '^packages/command-runtime' },
      to: { path: '^(apps|packages/(business-runtime|gateway-core|react-antd))' },
    },
    {
      name: 'production-runtime-does-not-import-renderers-business-or-apps',
      severity: 'error',
      from: { path: '^packages/production-runtime' },
      to: {
        path: '^(apps|scenario-packs|packages/(agent-runtime|business-runtime|gateway-core|platform-gateway|project-integration|react-antd|react-host-sdk|vue-element|vue-host-sdk))',
      },
    },
    {
      name: 'react-host-sdk-does-not-import-business-agent-gateway-or-scenarios',
      severity: 'error',
      from: { path: '^packages/react-host-sdk' },
      to: {
        path: '^(apps|scenario-packs|packages/(agent-runtime|business-runtime|command-runtime|gateway-core|project-integration|scenario-runtime))',
      },
    },
    {
      name: 'presentation-host-remains-framework-and-runtime-neutral',
      severity: 'error',
      from: { path: '^packages/presentation-host' },
      to: {
        path: '^(apps|scenario-packs|packages/(agent-runtime|business-runtime|command-runtime|gateway-core|platform-gateway|project-integration|react-antd|react-host-sdk|scenario-runtime|vue-element|vue-host-sdk))',
      },
    },
    {
      name: 'vue-host-sdk-does-not-import-business-agent-gateway-react-or-scenarios',
      severity: 'error',
      from: { path: '^packages/vue-host-sdk' },
      to: {
        path: '^(apps|scenario-packs|packages/(agent-runtime|business-runtime|command-runtime|gateway-core|project-integration|react-antd|react-host-sdk|scenario-runtime))',
      },
    },
    {
      name: 'agent-runtime-does-not-import-business-renderers-gateway-or-apps',
      severity: 'error',
      from: { path: '^packages/agent-runtime' },
      to: { path: '^(apps|packages/(business-runtime|gateway-core|react-antd))' },
    },
    {
      name: 'platform-gateway-remains-scenario-and-renderer-neutral',
      severity: 'error',
      from: { path: '^packages/platform-gateway' },
      to: {
        path: '^(apps|scenario-packs|packages/(agent-runtime|business-runtime|command-runtime|gateway-core|project-integration|react-antd))',
      },
    },
    {
      name: 'gateway-core-does-not-import-client-renderer',
      severity: 'error',
      from: { path: '^packages/gateway-core' },
      to: { path: '^packages/(react-antd|vue-element)' },
    },
    {
      name: 'renderer-does-not-import-gateway',
      severity: 'error',
      from: { path: '^packages/(react-antd|vue-element)' },
      to: { path: '^(apps/gateway|packages/gateway-core)' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    enhancedResolveOptions: {
      conditionNames: ['types', 'import', 'default'],
      exportsFields: ['exports'],
    },
    tsConfig: { fileName: 'tsconfig.json' },
  },
};
