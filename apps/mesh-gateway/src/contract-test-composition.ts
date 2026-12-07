import {
  digestCheckpointOperations,
  type HostConversationDeliveredEvent,
  type HostConversationGatewayConversation,
  type HostConversationGatewayPort,
  type WireCheckpoint,
} from '@a2ui-mesh/contracts';

import type { MeshGatewayDeploymentComposition } from './app.js';

const catalogId = 'urn:a2ui-mesh:catalog:contract-test:1';

async function checkpoint(): Promise<WireCheckpoint> {
  const operations: WireCheckpoint['operations'] = [
    {
      version: 'v0.9',
      createSurface: { catalogId, sendDataModel: false, surfaceId: 'contract-test-surface' },
    },
    {
      version: 'v0.9',
      updateComponents: {
        components: [{ id: 'root', component: 'Text', text: 'Gateway contract test' }],
        surfaceId: 'contract-test-surface',
      },
    },
    {
      version: 'v0.9',
      updateDataModel: { path: '/', surfaceId: 'contract-test-surface', value: {} },
    },
  ];
  return {
    catalogId,
    checkpointDigest: await digestCheckpointOperations(operations),
    operations,
    surfaceEpoch: 1,
    surfaceId: 'contract-test-surface',
    surfaceRevision: 1,
  };
}

/** Pure technical adapter shipped only for image/config smoke tests. */
export async function createContractTestComposition(): Promise<MeshGatewayDeploymentComposition> {
  const initialCheckpoint = await checkpoint();
  const conversation: HostConversationGatewayConversation = {
    actionAuthority: { allowedActions: [] },
    checkpoint: initialCheckpoint,
    conversationHistoryHead: { cursor: 'empty:0', generation: 1, headSequence: 0, mode: 'empty' },
    conversationId: 'contract-test-conversation',
    entrypointId: 'contract-test',
    registrationId: 'contract-test-registration',
    resolvedPresentation: {
      colorScheme: 'light',
      density: 'comfortable',
      locale: 'en-US',
      localizationProfilePayloadDigest: '1'.repeat(64),
      themeProfilePayloadDigest: '2'.repeat(64),
      timeZone: 'UTC',
    },
    threadId: 'contract-test-thread',
  };
  const subscriptions = new Set<(event: HostConversationDeliveredEvent) => void>();
  const gateway: HostConversationGatewayPort = {
    cancelConversationRun: (input) =>
      Promise.resolve({ platformRunId: input.targetRunId, status: 'accepted' }),
    dispatchAction: () => Promise.resolve({ actionAuthority: { allowedActions: [] } }),
    openConversation: () => Promise.resolve(conversation),
    sendMessage: (input) =>
      Promise.resolve({
        events: [],
        historyHead: {
          cursor: `${input.messageId}:1`,
          generation: 1,
          headSequence: 1,
          mode: 'non_empty',
        },
        platformRunId: input.platformRunId,
        status: 'finished',
      }),
    subscribeConversationEvents: (input) => {
      subscriptions.add(input.onEvent);
      return Promise.resolve(() => subscriptions.delete(input.onEvent));
    },
    syncConversation: () =>
      Promise.resolve({
        events: [],
        historyHead: conversation.conversationHistoryHead,
        messages: [],
      }),
  };
  return {
    authenticate: ({ headers }) => {
      if (headers['x-a2ui-mesh-contract-user'] !== 'contract-user') {
        throw new Error('AUTH_DENIED');
      }
      return { credentials: 'omit', headers: { 'x-subject': 'contract-user' } };
    },
    gateway,
  };
}
