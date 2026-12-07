import { parseJsonObject, type JsonObject } from '@a2ui-mesh/contracts';
import { describe, expect, it, vi } from 'vitest';

import { createEnvelope, verifyEnvelope } from './artifacts.js';
import {
  OpenAICompatibleModelEgressTransport,
  type OpenAICompatibleTransportProfile,
} from './openai-compatible.js';
import type {
  AgentExecutionProfile,
  AuthorizedProviderRequest,
  ModelInputPayload,
  TrustedPromptBundlePayload,
} from './types.js';

const now = new Date('2026-08-15T00:00:00.000Z');

async function request(
  options: {
    readonly allowedReadTools?: JsonObject[];
    readonly messages?: JsonObject[];
    readonly outputSchema?: JsonObject;
    readonly signal?: AbortSignal;
  } = {},
): Promise<AuthorizedProviderRequest> {
  const profile = await createEnvelope<AgentExecutionProfile>('agent-profile', {
    adapterId: 'direct-openai-compatible',
    allowedDataClassifications: ['public', 'internal'],
    allowedPurposes: ['write_text'],
    executionRegion: 'local-test',
    modelId: 'fixture-model',
    profileId: 'fixture-profile',
    providerId: 'fixture-provider',
    timeoutMs: 100,
  });
  const modelInput = await createEnvelope<ModelInputPayload>('model-input', {
    allowedReadTools: options.allowedReadTools ?? [],
    canonicalHistoryHeadPayloadDigest: '1'.repeat(64),
    canonicalHistoryHeadRef: 'urn:test:history',
    egressAuthorizationId: 'egress-1',
    envelopeVersion: '0.1',
    messages: options.messages ?? [{ content: '你好', role: 'user' }],
    modelDataPolicyPayloadDigest: '2'.repeat(64),
    ...(options.outputSchema === undefined ? {} : { outputSchema: options.outputSchema }),
    purpose: 'write_text',
    sourceProjectionPayloadDigests: ['3'.repeat(64)],
    trustedPromptBundlePayloadDigest: '4'.repeat(64),
  });
  const trustedPrompt = await createEnvelope<TrustedPromptBundlePayload>('trusted-prompt', {
    allowedPurposes: ['write_text'],
    containsDynamicBusinessData: false,
    promptBundleId: 'fixture-prompt',
    promptBundleVersion: '1',
    sourceScenarioPackPayloadDigest: '5'.repeat(64),
    systemInstructions: ['Use only registered tools.', 'Never expose secrets.'],
  });
  return {
    abortSignal: options.signal ?? new AbortController().signal,
    modelInput,
    profile,
    routing: {
      attemptId: 'attempt-1',
      classificationCounts: { internal: 1, public: 1 },
      egressAuthorizationId: 'egress-1',
      partitionDigest: '6'.repeat(64),
      platformRunId: 'run-1',
    },
    trustedPrompt,
  };
}

function transportProfile(profileDigest: string): OpenAICompatibleTransportProfile {
  return {
    agentExecutionProfilePayloadDigest: profileDigest,
    baseUrlRef: 'config://agent-g2/provider/base-url',
    credentialRef: 'secret://agent-g2/provider',
    endpointFlavor: 'chat_completions',
    maxResponseBytes: 8192,
    thinkingMode: 'disabled',
    timeoutMs: 100,
  };
}

function chatResponse(message: JsonObject, status = 200): Response {
  return new Response(JSON.stringify({ choices: [{ message }] }), {
    headers: { 'Content-Type': 'application/json' },
    status,
  });
}

function fetchUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  return input instanceof URL ? input.toString() : input.url;
}

function fetchJsonBody(init: RequestInit | undefined): JsonObject {
  if (typeof init?.body !== 'string') throw new Error('expected JSON text body');
  return parseJsonObject(JSON.parse(init.body) as unknown);
}

async function createTransport(options: {
  readonly baseUrl?: string;
  readonly credential?: string;
  readonly fetcher: typeof fetch;
  readonly profile?: Partial<OpenAICompatibleTransportProfile>;
  readonly request?: AuthorizedProviderRequest;
}) {
  const authorized = options.request ?? (await request());
  const resolveEndpoint = vi.fn(() =>
    Promise.resolve(options.baseUrl ?? 'https://provider.example/v1'),
  );
  const resolveCredential = vi.fn(() => Promise.resolve(options.credential ?? 'top-secret-key'));
  const profile = { ...transportProfile(authorized.profile.payloadDigest), ...options.profile };
  return {
    authorized,
    resolveCredential,
    resolveEndpoint,
    transport: new OpenAICompatibleModelEgressTransport({
      credentials: { resolve: resolveCredential },
      endpoints: { resolve: resolveEndpoint },
      fetch: options.fetcher,
      now: () => new Date(now),
      profile,
    }),
  };
}

describe('OpenAICompatibleModelEgressTransport', () => {
  it('posts a server-authorized Chat Completions request and returns quarantined text evidence', async () => {
    const fetcher = vi.fn<typeof fetch>((input, init) => {
      expect(fetchUrl(input)).toBe('https://provider.example/v1/chat/completions');
      expect(init?.method).toBe('POST');
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer top-secret-key');
      const body = fetchJsonBody(init);
      expect(JSON.stringify(body)).not.toContain('top-secret-key');
      expect(body).toMatchObject({ model: 'fixture-model', purpose: 'write_text' });
      expect(body['thinking']).toEqual({ type: 'disabled' });
      return Promise.resolve(chatResponse({ content: '已为你查询。', role: 'assistant' }));
    });
    const harness = await createTransport({ fetcher });
    const result = await harness.transport.execute(harness.authorized);

    expect(result).toMatchObject({
      candidate: { content: '已为你查询。', outputKind: 'text' },
      outcome: 'completed',
    });
    await verifyEnvelope(result.egressReceipt);
    expect(result.egressReceipt.payload).toMatchObject({
      agentExecutionProfilePayloadDigest: harness.authorized.profile.payloadDigest,
      egressAuthorizationId: 'egress-1',
      outcome: 'accepted',
      platformRunId: 'run-1',
      resolvedModelId: 'fixture-model',
      resolvedProviderId: 'fixture-provider',
    });
    expect(result).not.toHaveProperty('credential');
    expect(JSON.stringify(result)).not.toContain('top-secret-key');
  });

  it('parses schema-bound structured output only as a quarantined candidate', async () => {
    const authorized = await request({ outputSchema: { type: 'object' } });
    const harness = await createTransport({
      request: authorized,
      fetcher: (_input, init) => {
        const body = fetchJsonBody(init);
        const messages = body['messages'];
        expect(Array.isArray(messages)).toBe(true);
        const systemMessage = (messages as JsonObject[])[0];
        expect(systemMessage).toMatchObject({ role: 'system' });
        expect(systemMessage?.['content']).toContain(
          'Return exactly one JSON object that validates against this JSON Schema.',
        );
        expect(systemMessage?.['content']).toContain('{"type":"object"}');
        return Promise.resolve(
          chatResponse({ content: '{"intent":"search_users"}', role: 'assistant' }),
        );
      },
    });
    const result = await harness.transport.execute(authorized);
    expect(result).toMatchObject({
      candidate: {
        content: { intent: 'search_users' },
        outputKind: 'structured_candidate',
      },
      outcome: 'completed',
    });
  });

  it('maps one Provider function call back to the exact registered Tool identity', async () => {
    const authorized = await request({
      allowedReadTools: [
        {
          providerName: 'users_search_v1',
          toolId: 'users.search',
          toolVersion: '1',
          type: 'function',
          function: {
            name: 'users_search_v1',
            description: 'Search users',
            parameters: { type: 'object' },
          },
        },
      ],
    });
    const harness = await createTransport({
      request: authorized,
      fetcher: (_input, init) => {
        const body = fetchJsonBody(init);
        expect(body['tools']).toEqual([
          {
            type: 'function',
            function: {
              name: 'users_search_v1',
              description: 'Search users',
              parameters: { type: 'object' },
            },
          },
        ]);
        expect(JSON.stringify(body['tools'])).not.toContain('users.search');
        return Promise.resolve(
          chatResponse({
            content: null,
            role: 'assistant',
            tool_calls: [
              {
                function: {
                  arguments: '{"status":"enabled"}',
                  name: 'users_search_v1',
                },
              },
            ],
          }),
        );
      },
    });
    const result = await harness.transport.execute(authorized);
    expect(result).toMatchObject({
      candidate: {
        content: {
          arguments: { status: 'enabled' },
          toolId: 'users.search',
          toolVersion: '1',
        },
        outputKind: 'tool_candidate',
      },
      outcome: 'completed',
    });
  });

  it('requires the delegated Tool on the first step and disables tools after an authorized result', async () => {
    const toolDefinition = {
      providerName: 'users_search_v1',
      toolId: 'users.search',
      toolVersion: '1',
      type: 'function',
      function: {
        name: 'users_search_v1',
        description: 'Search users',
        parameters: { type: 'object' },
      },
    };
    const first = await request({ allowedReadTools: [toolDefinition] });
    const firstHarness = await createTransport({
      request: first,
      profile: { toolChoice: 'required_first_step' },
      fetcher: (_input, init) => {
        expect(fetchJsonBody(init)['tool_choice']).toBe('required');
        return Promise.resolve(
          chatResponse({
            content: null,
            role: 'assistant',
            tool_calls: [
              { function: { arguments: '{"status":"enabled"}', name: 'users_search_v1' } },
            ],
          }),
        );
      },
    });
    await expect(firstHarness.transport.execute(first)).resolves.toMatchObject({
      candidate: { outputKind: 'tool_candidate' },
      outcome: 'completed',
    });

    const afterTool = await request({
      allowedReadTools: [toolDefinition],
      messages: [
        { content: '查询用户', role: 'user' },
        { content: [{ type: 'json', value: { total: 1 } }], role: 'tool' },
      ],
    });
    const afterToolHarness = await createTransport({
      request: afterTool,
      profile: { toolChoice: 'required_first_step' },
      fetcher: (_input, init) => {
        expect(fetchJsonBody(init)['tool_choice']).toBe('none');
        return Promise.resolve(chatResponse({ content: '{"kind":"respond"}' }));
      },
    });
    await expect(afterToolHarness.transport.execute(afterTool)).resolves.toMatchObject({
      outcome: 'completed',
    });
  });

  it('serializes internal JSON content blocks as portable Provider text', async () => {
    const authorized = await request({
      messages: [
        {
          role: 'user',
          content: [{ type: 'json', value: { query: '启用状态用户' } }],
        },
      ],
    });
    const harness = await createTransport({
      request: authorized,
      fetcher: (_input, init) => {
        const messages = fetchJsonBody(init)['messages'];
        expect(Array.isArray(messages)).toBe(true);
        expect((messages as JsonObject[])[1]).toEqual({
          role: 'user',
          content: '[{"type":"json","value":{"query":"启用状态用户"}}]',
        });
        return Promise.resolve(chatResponse({ content: '已理解', role: 'assistant' }));
      },
    });
    await expect(harness.transport.execute(authorized)).resolves.toMatchObject({
      candidate: { content: '已理解', outputKind: 'text' },
      outcome: 'completed',
    });
  });

  it('reintroduces an authorized Mesh Tool projection without an invalid bare tool role', async () => {
    const authorized = await request({
      messages: [
        { role: 'user', content: '查询启用状态用户' },
        { role: 'tool', content: [{ type: 'json', value: { rows: [{ name: '演示用户08' }] } }] },
      ],
    });
    const harness = await createTransport({
      request: authorized,
      fetcher: (_input, init) => {
        const messages = fetchJsonBody(init)['messages'] as JsonObject[];
        expect(messages[2]?.['role']).toBe('user');
        expect(messages[2]?.['content']).toContain('Authorized READ tool result:');
        expect(messages[2]?.['content']).toContain('演示用户08');
        return Promise.resolve(chatResponse({ content: '已查询', role: 'assistant' }));
      },
    });
    await expect(harness.transport.execute(authorized)).resolves.toMatchObject({
      candidate: { content: '已查询', outputKind: 'text' },
      outcome: 'completed',
    });
  });

  it('uses the versioned function-name fallback and accepts object arguments', async () => {
    const authorized = await request();
    const harness = await createTransport({
      request: authorized,
      fetcher: () =>
        Promise.resolve(
          chatResponse({
            content: null,
            tool_calls: [
              {
                function: {
                  arguments: { status: 'disabled' },
                  name: 'users.search@2',
                },
              },
            ],
          }),
        ),
    });
    await expect(harness.transport.execute(authorized)).resolves.toMatchObject({
      candidate: {
        content: {
          arguments: { status: 'disabled' },
          toolId: 'users.search',
          toolVersion: '2',
        },
        outputKind: 'tool_candidate',
      },
    });
  });

  it('accepts an explicit structured candidate wrapper from a schema-bound response', async () => {
    const authorized = await request({ outputSchema: { type: 'object' } });
    const harness = await createTransport({
      request: authorized,
      fetcher: () =>
        Promise.resolve(
          chatResponse({
            content: '{"outputKind":"structured_candidate","content":{"intent":"search"}}',
          }),
        ),
    });
    await expect(harness.transport.execute(authorized)).resolves.toMatchObject({
      candidate: {
        content: { intent: 'search' },
        outputKind: 'structured_candidate',
      },
    });
  });

  it('supports the Responses endpoint without leaking Provider-specific types', async () => {
    const fetcher = vi.fn<typeof fetch>((input) => {
      expect(fetchUrl(input)).toBe('https://provider.example/v1/responses');
      return Promise.resolve(
        new Response(
          JSON.stringify({
            output: [{ type: 'message', content: [{ type: 'output_text', text: '完成' }] }],
          }),
        ),
      );
    });
    const harness = await createTransport({
      fetcher,
      profile: { endpointFlavor: 'responses' },
    });
    await expect(harness.transport.execute(harness.authorized)).resolves.toMatchObject({
      candidate: { content: '完成', outputKind: 'text' },
      outcome: 'completed',
    });
  });

  it('parses a Responses function call through the same portable Tool candidate', async () => {
    const authorized = await request();
    const harness = await createTransport({
      request: authorized,
      profile: { endpointFlavor: 'responses' },
      fetcher: () =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              output: [
                {
                  type: 'function_call',
                  name: 'users.search@1',
                  arguments: '{"status":"enabled"}',
                },
              ],
            }),
          ),
        ),
    });
    await expect(harness.transport.execute(authorized)).resolves.toMatchObject({
      candidate: { outputKind: 'tool_candidate' },
      outcome: 'completed',
    });
  });

  it.each([
    ['malformed JSON', () => Promise.resolve(new Response('{not-json'))],
    ['malformed response', () => Promise.resolve(new Response(JSON.stringify({ choices: [] })))],
    ['HTTP error', () => Promise.resolve(new Response('provider-secret-body', { status: 503 }))],
  ])('fails closed for %s without exposing the response', async (_name, fetcher) => {
    const harness = await createTransport({ fetcher });
    const result = await harness.transport.execute(harness.authorized);
    expect(result.outcome).toBe(_name === 'HTTP error' ? 'provider_error' : 'transport_error');
    expect(result).not.toHaveProperty('candidate');
    expect(JSON.stringify(result)).not.toContain('provider-secret-body');
  });

  it('honors caller cancellation and transport timeout', async () => {
    const cancelledController = new AbortController();
    cancelledController.abort(new Error('cancel now'));
    const cancelledRequest = await request({ signal: cancelledController.signal });
    const abortingFetch: typeof fetch = (_input, init) => {
      if (init?.signal?.aborted === true) return Promise.reject(new Error('aborted'));
      return Promise.reject(new Error('expected abort'));
    };
    const cancelledHarness = await createTransport({
      fetcher: abortingFetch,
      request: cancelledRequest,
    });
    await expect(cancelledHarness.transport.execute(cancelledRequest)).resolves.toMatchObject({
      outcome: 'cancelled',
    });

    const timedHarness = await createTransport({
      fetcher: (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('timed out')), {
            once: true,
          });
        }),
      profile: { timeoutMs: 5 },
    });
    await expect(timedHarness.transport.execute(timedHarness.authorized)).resolves.toMatchObject({
      outcome: 'transport_error',
    });
  });

  it('rejects profile mismatch, unsafe endpoint, credential resolution failure and oversized response', async () => {
    const mismatch = await createTransport({
      fetcher: () => Promise.resolve(chatResponse({ content: 'unused' })),
      profile: { agentExecutionProfilePayloadDigest: '0'.repeat(64) },
    });
    await expect(mismatch.transport.execute(mismatch.authorized)).resolves.toMatchObject({
      egressReceipt: { payload: { outcome: 'rejected' } },
      outcome: 'transport_error',
    });

    const unsafe = await createTransport({
      baseUrl: 'http://provider.example/v1',
      fetcher: () => Promise.resolve(chatResponse({ content: 'unused' })),
    });
    await expect(unsafe.transport.execute(unsafe.authorized)).resolves.toMatchObject({
      outcome: 'transport_error',
    });

    const embeddedCredential = await createTransport({
      baseUrl: 'https://user:password@provider.example/v1',
      fetcher: () => Promise.resolve(chatResponse({ content: 'unused' })),
    });
    await expect(
      embeddedCredential.transport.execute(embeddedCredential.authorized),
    ).resolves.toMatchObject({ outcome: 'transport_error' });

    const credentialFailureRequest = await request();
    const credentialFailure = new OpenAICompatibleModelEgressTransport({
      credentials: { resolve: () => Promise.reject(new Error('secret value')) },
      endpoints: { resolve: () => Promise.resolve('https://provider.example/v1') },
      fetch: () => Promise.resolve(chatResponse({ content: 'unused' })),
      profile: transportProfile(credentialFailureRequest.profile.payloadDigest),
    });
    const credentialResult = await credentialFailure.execute(credentialFailureRequest);
    expect(credentialResult.outcome).toBe('transport_error');
    expect(JSON.stringify(credentialResult)).not.toContain('secret value');

    const oversized = await createTransport({
      fetcher: () => Promise.resolve(chatResponse({ content: 'x'.repeat(100) })),
      profile: { maxResponseBytes: 10 },
    });
    await expect(oversized.transport.execute(oversized.authorized)).resolves.toMatchObject({
      outcome: 'provider_error',
    });
  });
});
