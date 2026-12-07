// @vitest-environment jsdom

import { readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';

import { digestCheckpointOperations, digestJson, parseJsonObject } from '@a2ui-mesh/contracts';
import {
  loadAndParseArtifact,
  parseFixedRecipeFixturePayload,
  parseViewDataFixturePayload,
} from '@a2ui-mesh/contracts/tooling';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createHttpHostGateway } from './http.js';
import {
  resolvePresentationContracts,
  validateLocalizationContract,
  validateThemeContract,
} from './profiles.js';
import { ReactHostSdk } from './sdk.js';
import type {
  ReactHostConversationGatewayPort,
  ReactHostGatewayOpenRequest,
  ReactHostGatewayPort,
  ReactHostLocalizationContract,
  ReactHostSdkConfig,
  ReactHostThemeContract,
} from './types.js';

function repositoryRoot(): string {
  return basename(process.cwd()) === 'react-host-sdk'
    ? resolve(process.cwd(), '..', '..')
    : process.cwd();
}

async function readFixture(name: string): Promise<unknown> {
  return JSON.parse(
    await readFile(resolve(repositoryRoot(), 'docs', 'contracts', 'fixtures', name), 'utf8'),
  );
}

async function checkpoint() {
  const recipe = await loadAndParseArtifact(
    await readFixture('wire-a-fixed-recipe-v1.json'),
    parseFixedRecipeFixturePayload,
  );
  const viewData = await loadAndParseArtifact(
    await readFixture('wire-a-view-data-v1.json'),
    parseViewDataFixturePayload,
  );
  return {
    catalogId: recipe.payload.catalogId,
    checkpointDigest: await digestCheckpointOperations([
      ...recipe.payload.messages,
      viewData.payload.message,
    ]),
    operations: [...recipe.payload.messages, viewData.payload.message],
    surfaceEpoch: 1,
    surfaceId: recipe.payload.surfaceId,
    surfaceRevision: 1,
  };
}

async function unsupportedCheckpoint() {
  const value = structuredClone(await checkpoint());
  const catalogId = 'urn:a2ui-mesh:catalog:unsupported';
  value.catalogId = catalogId;
  value.surfaceRevision = 2;
  const create = value.operations[0];
  if (create === undefined || !('createSurface' in create)) {
    throw new Error('fixture is missing createSurface');
  }
  create.createSurface.catalogId = catalogId;
  value.checkpointDigest = await digestCheckpointOperations(value.operations);
  return value;
}

async function theme(profileId: string, surface: string): Promise<ReactHostThemeContract> {
  const payload = {
    colorSchemes: ['light', 'dark'] as const,
    densities: ['comfortable', 'compact'] as const,
    profileId,
    tokens: {
      accent: profileId === 'ocean' ? '#1677ff' : '#722ed1',
      borderRadius: 6,
      danger: '#ff4d4f',
      surface,
      text: profileId === 'ocean' ? '#111111' : '#ffffff',
    },
  };
  return {
    payload,
    payloadDigest: await digestJson(parseJsonObject(payload)),
    ref: `urn:test:theme:${profileId}`,
  };
}

async function localization(): Promise<ReactHostLocalizationContract> {
  const payload = {
    allowedTimeZones: ['Asia/Shanghai', 'UTC'],
    defaultLocale: 'zh-CN' as const,
    fallbackChains: { 'en-US': ['en-US'] as const, 'zh-CN': ['zh-CN', 'en-US'] as const },
    profileId: 'bilingual',
    supportedLocales: ['zh-CN', 'en-US'] as const,
  };
  return {
    payload,
    payloadDigest: await digestJson(parseJsonObject(payload)),
    ref: 'urn:test:localization:bilingual',
  };
}

class Gateway implements ReactHostConversationGatewayPort {
  readonly actions: Parameters<ReactHostGatewayPort['dispatchAction']>[0][] = [];
  readonly closes: string[] = [];
  readonly opens: ReactHostGatewayOpenRequest[] = [];
  readonly registrations = new Map([
    ['primary-menu', 'primary-scenario'],
    ['secondary-menu', 'secondary-scenario'],
  ]);
  readonly themes: readonly ReactHostThemeContract[];
  readonly localization: ReactHostLocalizationContract;
  readonly wireCheckpoint: Awaited<ReturnType<typeof checkpoint>>;

  constructor(input: {
    readonly localization: ReactHostLocalizationContract;
    readonly themes: readonly ReactHostThemeContract[];
    readonly wireCheckpoint: Awaited<ReturnType<typeof checkpoint>>;
  }) {
    this.localization = input.localization;
    this.themes = input.themes;
    this.wireCheckpoint = input.wireCheckpoint;
  }

  dispatchAction(input?: Parameters<ReactHostGatewayPort['dispatchAction']>[0]) {
    if (input !== undefined) this.actions.push(input);
    return Promise.resolve({ actionAuthority: { authorityVersion: 2 } });
  }

  closeConversation(input: { readonly conversationId: string }) {
    this.closes.push(input.conversationId);
    return Promise.resolve();
  }

  openConversation(
    input: ReactHostGatewayOpenRequest,
  ): ReturnType<ReactHostConversationGatewayPort['openConversation']> {
    this.opens.push(input);
    const registrationId = this.registrations.get(input.entrypointId);
    const selectedTheme = this.themes.find(
      (candidate) => candidate.payload.profileId === input.themeProfileIdHint,
    );
    if (registrationId === undefined || selectedTheme === undefined) {
      return Promise.reject(new Error('ENTRYPOINT_OR_THEME_NOT_FOUND'));
    }
    return Promise.resolve({
      actionAuthority: { authorityVersion: 1 },
      checkpoint: this.wireCheckpoint,
      conversationHistoryHead: {
        cursor: 'history-empty',
        generation: 0,
        headSequence: 0,
        mode: 'empty',
      },
      conversationId: `conversation-${input.entrypointId}`,
      entrypointId: input.entrypointId,
      registrationId,
      resolvedPresentation: {
        colorScheme: input.themeProfileIdHint === 'night' ? 'dark' : 'light',
        density: input.themeProfileIdHint === 'night' ? 'compact' : 'comfortable',
        locale: input.localeHint,
        localizationProfilePayloadDigest: this.localization.payloadDigest,
        themeProfilePayloadDigest: selectedTheme.payloadDigest,
        timeZone: input.timeZoneHint,
      },
      threadId: `thread-${input.entrypointId}`,
    });
  }

  cancelConversationRun(
    input: Parameters<ReactHostConversationGatewayPort['cancelConversationRun']>[0],
  ) {
    return Promise.resolve({ platformRunId: input.targetRunId, status: 'accepted' as const });
  }

  sendMessage(input: Parameters<ReactHostConversationGatewayPort['sendMessage']>[0]) {
    return Promise.resolve({
      events: [
        {
          deliverySequence: 1,
          event: {
            runId: input.platformRunId,
            threadId: 'thread-primary-menu',
            type: 'RUN_STARTED' as const,
          },
          publishedAt: '2026-08-15T10:00:00.000Z',
        },
        {
          checkpoint: this.wireCheckpoint,
          deliverySequence: 2,
          event: {
            activityType: 'a2ui-surface' as const,
            content: { a2ui_operations: this.wireCheckpoint.operations },
            messageId: 'assistant-activity',
            replace: true as const,
            type: 'ACTIVITY_SNAPSHOT' as const,
          },
          publishedAt: '2026-08-15T10:00:01.000Z',
        },
        {
          deliverySequence: 3,
          event: {
            outcome: { type: 'success' as const },
            runId: input.platformRunId,
            threadId: 'thread-primary-menu',
            type: 'RUN_FINISHED' as const,
          },
          publishedAt: '2026-08-15T10:00:02.000Z',
        },
      ],
      historyHead: {
        cursor: 'history-1',
        generation: 1,
        headSequence: 1,
        mode: 'non_empty' as const,
      },
      platformRunId: input.platformRunId,
      status: 'finished' as const,
    });
  }

  subscribeConversationEvents() {
    return Promise.resolve(() => undefined);
  }

  syncConversation() {
    return Promise.resolve({
      events: [],
      historyHead: {
        cursor: 'history-1',
        generation: 1,
        headSequence: 1,
        mode: 'non_empty' as const,
      },
      messages: [],
    });
  }
}

afterEach(() => {
  document.body.replaceChildren();
  document.head.querySelectorAll('style[data-rc-order]').forEach((style) => style.remove());
});

describe('React host SDK', () => {
  it('keeps Checkpoint and action authority together when replacement staging fails', async () => {
    const localizationProfile = await localization();
    const installedTheme = await theme('ocean', '#ffffff');
    const base = new Gateway({
      localization: localizationProfile,
      themes: [installedTheme],
      wireCheckpoint: await checkpoint(),
    });
    const actions: Parameters<ReactHostGatewayPort['dispatchAction']>[0][] = [];
    let attempt = 0;
    const gateway: ReactHostGatewayPort = {
      closeConversation: (input) => base.closeConversation(input),
      dispatchAction: (input) => {
        actions.push(structuredClone(input));
        attempt += 1;
        return attempt === 1
          ? unsupportedCheckpoint().then((next) => ({
              actionAuthority: { authorityVersion: 2 },
              checkpoint: next,
            }))
          : Promise.resolve({ actionAuthority: { authorityVersion: 2 } });
      },
      openConversation: (input) => base.openConversation(input),
    };
    const sdk = await ReactHostSdk.create({
      authProvider: { getCredential: () => Promise.resolve({ credentials: 'omit', headers: {} }) },
      clientInstanceId: 'client-atomic-action',
      enabledScenarios: ['primary-scenario'],
      environment: 'test',
      fallback: { provider: { open: vi.fn() }, registeredRouteId: 'safe' },
      gateway,
      gatewayUrl: 'https://mesh.example',
      localizationProfiles: [localizationProfile],
      locale: 'zh-CN',
      origin: 'https://host.example',
      projectId: 'project-host',
      themeProfileId: 'ocean',
      themeProfiles: [installedTheme],
      timeZone: 'Asia/Shanghai',
    });
    const root = document.createElement('section');
    const conversation = await sdk.mount(root, { entrypointId: 'primary-menu' });
    const action = {
      context: {},
      name: 'wire.continue',
      sourceComponentId: 'continue',
      surfaceId: 'wire-a-surface',
      timestamp: '2026-08-14T00:00:00.000Z',
    };

    await expect(conversation.dispatchAction(action)).rejects.toThrow('Unsupported Catalog');
    await expect(conversation.dispatchAction(action)).resolves.toBeUndefined();
    expect(actions[1]?.actionAuthority).toEqual({ authorityVersion: 1 });
    await conversation.dispose();
  });

  it('mounts isolated menu entrypoints and applies only server-resolved presentation profiles', async () => {
    const localizationProfile = await localization();
    const themes = [await theme('ocean', '#ffffff'), await theme('night', '#141414')];
    const gateway = new Gateway({
      localization: localizationProfile,
      themes,
      wireCheckpoint: await checkpoint(),
    });
    const fallback = vi.fn();
    const getCredential = vi.fn(() =>
      Promise.resolve({ credentials: 'include' as const, headers: { 'x-csrf-token': 'csrf' } }),
    );
    const sdk = await ReactHostSdk.create({
      authProvider: { getCredential },
      clientInstanceId: 'client-host',
      enabledScenarios: ['primary-scenario', 'secondary-scenario'],
      environment: 'test',
      fallback: { provider: { open: fallback }, registeredRouteId: 'host-safe-fallback' },
      gateway,
      gatewayUrl: 'https://mesh.example',
      localizationProfiles: [localizationProfile],
      locale: 'zh-CN',
      origin: 'https://host.example',
      projectId: 'project-host',
      themeProfileId: 'ocean',
      themeProfiles: themes,
      timeZone: 'Asia/Shanghai',
    });
    const primaryRoot = document.createElement('section');
    const secondaryRoot = document.createElement('section');
    const englishRoot = document.createElement('section');
    document.body.append(primaryRoot, secondaryRoot, englishRoot);

    const primary = await sdk.mount(primaryRoot, { entrypointId: 'primary-menu' });
    const secondary = await sdk.mount(secondaryRoot, { entrypointId: 'secondary-menu' });
    expect(primary.registrationId).toBe('primary-scenario');
    expect(secondary.registrationId).toBe('secondary-scenario');
    expect(primary.threadId).not.toBe(secondary.threadId);
    expect(primaryRoot.querySelector('[data-a2ui-state="committed"]')).not.toBeNull();
    expect(secondaryRoot.querySelector('[data-a2ui-state="committed"]')).not.toBeNull();
    expect(primaryRoot.querySelector('[data-a2ui-overlay-root]')?.parentElement).toBe(
      primaryRoot.querySelector('[data-a2ui-state="committed"]'),
    );
    await expect(sdk.mount(primaryRoot, { entrypointId: 'primary-menu' })).rejects.toThrow(
      'already mounted',
    );
    await primary.dispatchAction({
      context: { selection: 'wire-a-choice' },
      name: 'wire.continue',
      sourceComponentId: 'continue',
      surfaceId: 'wire-a-surface',
      timestamp: '2026-08-14T00:00:00.000Z',
    });
    expect(getCredential).toHaveBeenCalledTimes(3);

    sdk.setPresentationHints({ locale: 'en-US', themeProfileId: 'night', timeZone: 'UTC' });
    const english = await sdk.mount(englishRoot, { entrypointId: 'primary-menu' });
    expect(gateway.opens.at(-1)).toMatchObject({
      entrypointId: 'primary-menu',
      localeHint: 'en-US',
      themeProfileIdHint: 'night',
      timeZoneHint: 'UTC',
    });
    expect(fallback).not.toHaveBeenCalled();

    await Promise.all([primary.dispose(), secondary.dispose(), english.dispose()]);
    await primary.dispose();
    expect(gateway.closes).toEqual([
      'conversation-primary-menu',
      'conversation-secondary-menu',
      'conversation-primary-menu',
    ]);
    await expect(
      primary.dispatchAction({
        context: {},
        name: 'wire.continue',
        sourceComponentId: 'continue',
        surfaceId: 'wire-a-surface',
        timestamp: '2026-08-14T00:00:00.000Z',
      }),
    ).rejects.toThrow('disposed');
    expect(primaryRoot.childElementCount).toBe(0);
    expect(secondaryRoot.childElementCount).toBe(0);
    expect(englishRoot.childElementCount).toBe(0);
    const remounted = await sdk.mount(primaryRoot, { entrypointId: 'primary-menu' });
    await remounted.dispose();
    expect(gateway.closes).toHaveLength(4);
  });

  it('moves one interactive Surface to Workspace and returns it to chat', async () => {
    const localizationProfile = await localization();
    const installedTheme = await theme('ocean', '#ffffff');
    const gateway = new Gateway({
      localization: localizationProfile,
      themes: [installedTheme],
      wireCheckpoint: await checkpoint(),
    });
    const sdk = await ReactHostSdk.create({
      authProvider: {
        getCredential: () =>
          Promise.resolve({ credentials: 'include', headers: { 'x-csrf-token': 'csrf' } }),
      },
      clientInstanceId: 'client-workspace',
      enabledScenarios: ['primary-scenario'],
      environment: 'test',
      fallback: { provider: { open: vi.fn() }, registeredRouteId: 'host-safe-fallback' },
      gateway,
      gatewayUrl: 'https://mesh.example',
      localizationProfiles: [localizationProfile],
      locale: 'zh-CN',
      origin: 'https://host.example',
      projectId: 'project-host',
      themeProfileId: 'ocean',
      themeProfiles: [installedTheme],
      timeZone: 'Asia/Shanghai',
    });
    const inlineRoot = document.createElement('section');
    const workspaceRoot = document.createElement('aside');
    document.body.append(inlineRoot, workspaceRoot);
    const conversation = await sdk.mount(inlineRoot, { entrypointId: 'primary-menu' });
    const inlineButton = inlineRoot.querySelector<HTMLElement>(
      '[data-a2ui-component-id="continue"]',
    );
    expect(conversation.presentationTarget).toBe('inline');
    inlineButton?.focus();

    await conversation.openWorkspace(workspaceRoot);

    const workspaceButton = workspaceRoot.querySelector<HTMLElement>(
      '[data-a2ui-component-id="continue"]',
    );
    expect(conversation.presentationTarget).toBe('workspace');
    expect(
      inlineRoot
        .querySelector('[data-a2ui-presentation-target="inline"]')
        ?.getAttribute('data-a2ui-presentation-state'),
    ).toBe('inactive');
    expect(
      inlineRoot.querySelector<HTMLElement>('[data-a2ui-presentation-summary="inline"]')?.hidden,
    ).toBe(false);
    expect(
      workspaceRoot
        .querySelector('[data-a2ui-presentation-target="workspace"]')
        ?.getAttribute('data-a2ui-presentation-state'),
    ).toBe('interactive');
    expect(document.activeElement).toBe(workspaceButton);

    inlineButton?.click();
    await Promise.resolve();
    expect(gateway.actions).toHaveLength(0);
    workspaceButton?.click();
    await vi.waitFor(() => expect(gateway.actions).toHaveLength(1));
    workspaceButton?.focus();

    await conversation.returnToChat();

    const returnedButton = inlineRoot.querySelector<HTMLElement>(
      '[data-a2ui-component-id="continue"]',
    );
    expect(conversation.presentationTarget).toBe('inline');
    expect(
      inlineRoot
        .querySelector('[data-a2ui-presentation-target="inline"]')
        ?.getAttribute('data-a2ui-presentation-state'),
    ).toBe('interactive');
    expect(
      workspaceRoot.querySelector<HTMLElement>('[data-a2ui-presentation-summary="workspace"]')
        ?.hidden,
    ).toBe(false);
    expect(document.activeElement).toBe(returnedButton);

    await conversation.dispose();
    await expect(conversation.openWorkspace(workspaceRoot)).rejects.toThrow('disposed');
    expect(inlineRoot.childElementCount).toBe(0);
    expect(workspaceRoot.childElementCount).toBe(0);
  });

  it('preserves the inline LKG and releases a Workspace root when staging fails', async () => {
    const localizationProfile = await localization();
    const installedTheme = await theme('ocean', '#ffffff');
    const gateway = new Gateway({
      localization: localizationProfile,
      themes: [installedTheme],
      wireCheckpoint: await checkpoint(),
    });
    const sdk = await ReactHostSdk.create({
      authProvider: {
        getCredential: () => Promise.resolve({ credentials: 'omit', headers: {} }),
      },
      clientInstanceId: 'client-workspace',
      enabledScenarios: ['primary-scenario'],
      environment: 'test',
      fallback: { provider: { open: vi.fn() }, registeredRouteId: 'host-safe-fallback' },
      gateway,
      gatewayUrl: 'https://mesh.example',
      localizationProfiles: [localizationProfile],
      locale: 'zh-CN',
      origin: 'https://host.example',
      projectId: 'project-host',
      themeProfileId: 'ocean',
      themeProfiles: [installedTheme],
      timeZone: 'Asia/Shanghai',
    });
    const inlineRoot = document.createElement('section');
    const failedRoot = document.createElement('aside');
    const healthyRoot = document.createElement('aside');
    document.body.append(inlineRoot, failedRoot, healthyRoot);
    const conversation = await sdk.mount(inlineRoot, { entrypointId: 'primary-menu' });
    const append = failedRoot.append.bind(failedRoot);
    let appendCount = 0;
    vi.spyOn(failedRoot, 'append').mockImplementation((...nodes) => {
      appendCount += 1;
      if (appendCount === 2) throw new Error('WORKSPACE_STAGE_FAILED');
      append(...nodes);
    });

    await expect(conversation.openWorkspace(failedRoot)).rejects.toThrow('WORKSPACE_STAGE_FAILED');
    expect(conversation.presentationTarget).toBe('inline');
    expect(
      inlineRoot
        .querySelector('[data-a2ui-presentation-target="inline"]')
        ?.getAttribute('data-a2ui-presentation-state'),
    ).toBe('interactive');
    expect(failedRoot.childElementCount).toBe(0);

    await conversation.openWorkspace(healthyRoot);
    expect(conversation.presentationTarget).toBe('workspace');
    await conversation.dispose();
  });

  it('cleans the local renderer even when the gateway close fails', async () => {
    const localizationProfile = await localization();
    const installedTheme = await theme('ocean', '#ffffff');
    const baseGateway = new Gateway({
      localization: localizationProfile,
      themes: [installedTheme],
      wireCheckpoint: await checkpoint(),
    });
    const gateway: ReactHostGatewayPort = {
      closeConversation: () => Promise.reject(new Error('CLOSE_FAILED')),
      dispatchAction: () => baseGateway.dispatchAction(),
      openConversation: (input) => baseGateway.openConversation(input),
    };
    const sdk = await ReactHostSdk.create({
      authProvider: {
        getCredential: () => Promise.resolve({ credentials: 'omit', headers: {} }),
      },
      clientInstanceId: 'client-host',
      enabledScenarios: ['primary-scenario'],
      environment: 'test',
      fallback: { provider: { open: vi.fn() }, registeredRouteId: 'host-safe-fallback' },
      gateway,
      gatewayUrl: 'https://mesh.example',
      localizationProfiles: [localizationProfile],
      locale: 'zh-CN',
      origin: 'https://host.example',
      projectId: 'project-host',
      themeProfileId: 'ocean',
      themeProfiles: [installedTheme],
      timeZone: 'Asia/Shanghai',
    });
    const root = document.createElement('section');
    document.body.append(root);
    const conversation = await sdk.mount(root, { entrypointId: 'primary-menu' });

    await expect(conversation.dispose()).rejects.toThrow('CLOSE_FAILED');
    expect(conversation.disposed).toBe(true);
    expect(root.childElementCount).toBe(0);
    const remounted = await sdk.mount(root, { entrypointId: 'primary-menu' });
    await expect(remounted.dispose()).rejects.toThrow('CLOSE_FAILED');
  });

  it('waits for an in-flight Action before disposing the conversation', async () => {
    const localizationProfile = await localization();
    const installedTheme = await theme('ocean', '#ffffff');
    const base = new Gateway({
      localization: localizationProfile,
      themes: [installedTheme],
      wireCheckpoint: await checkpoint(),
    });
    let releaseAction: (() => void) | undefined;
    let markStarted: (() => void) | undefined;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const gateway: ReactHostGatewayPort = {
      closeConversation: (input) => base.closeConversation(input),
      dispatchAction: () => {
        markStarted?.();
        return new Promise((resolve) => {
          releaseAction = () => resolve({ actionAuthority: { authorityVersion: 2 } });
        });
      },
      openConversation: (input) => base.openConversation(input),
    };
    const sdk = await ReactHostSdk.create({
      authProvider: { getCredential: () => Promise.resolve({ credentials: 'omit', headers: {} }) },
      clientInstanceId: 'client-dispose-action',
      enabledScenarios: ['primary-scenario'],
      environment: 'test',
      fallback: { provider: { open: vi.fn() }, registeredRouteId: 'safe' },
      gateway,
      gatewayUrl: 'https://mesh.example',
      localizationProfiles: [localizationProfile],
      locale: 'zh-CN',
      origin: 'https://host.example',
      projectId: 'project-host',
      themeProfileId: 'ocean',
      themeProfiles: [installedTheme],
      timeZone: 'Asia/Shanghai',
    });
    const root = document.createElement('section');
    const conversation = await sdk.mount(root, { entrypointId: 'primary-menu' });
    const action = conversation.dispatchAction({
      context: {},
      name: 'wire.continue',
      sourceComponentId: 'continue',
      surfaceId: 'wire-a-surface',
      timestamp: '2026-08-14T00:00:00.000Z',
    });
    await started;
    const disposal = conversation.dispose();
    expect(conversation.disposed).toBe(false);
    if (releaseAction === undefined) throw new Error('action release was not installed');
    releaseAction();
    await Promise.all([action, disposal]);
    expect(conversation.disposed).toBe(true);
    expect(base.closes).toEqual(['conversation-primary-menu']);
  });

  it('fails closed to the registered fallback without accepting unknown presentation profiles', async () => {
    const localizationProfile = await localization();
    const installedTheme = await theme('ocean', '#ffffff');
    const closeConversation = vi.fn(() => Promise.resolve());
    const gateway: ReactHostGatewayPort = {
      closeConversation,
      dispatchAction: () => Promise.resolve({ actionAuthority: {} }),
      openConversation: async (input) => ({
        actionAuthority: {},
        checkpoint: await checkpoint(),
        conversationId: 'bad-conversation',
        entrypointId: input.entrypointId,
        registrationId: 'primary-scenario',
        resolvedPresentation: {
          colorScheme: 'light',
          density: 'comfortable',
          locale: 'zh-CN',
          localizationProfilePayloadDigest: localizationProfile.payloadDigest,
          themeProfilePayloadDigest: 'f'.repeat(64),
          timeZone: 'Asia/Shanghai',
        },
        threadId: 'bad-thread',
      }),
    };
    const root = document.createElement('section');
    const fallback = vi.fn(({ root: fallbackRoot }: { root: HTMLElement }) => {
      fallbackRoot.textContent = '安全回退';
    });
    const sdk = await ReactHostSdk.create({
      authProvider: {
        getCredential: () => Promise.resolve({ credentials: 'omit', headers: {} }),
      },
      clientInstanceId: 'client-host',
      enabledScenarios: [],
      environment: 'test',
      fallback: { provider: { open: fallback }, registeredRouteId: 'host-safe-fallback' },
      gateway,
      gatewayUrl: 'https://mesh.example',
      localizationProfiles: [localizationProfile],
      locale: 'zh-CN',
      origin: 'https://host.example',
      projectId: 'project-host',
      themeProfileId: 'ocean',
      themeProfiles: [installedTheme],
      timeZone: 'Asia/Shanghai',
    });
    await expect(sdk.mount(root, { entrypointId: 'primary-menu' })).rejects.toThrow(
      'resolved presentation profile is not installed',
    );
    expect(fallback).toHaveBeenCalledWith(
      expect.objectContaining({ registeredRouteId: 'host-safe-fallback' }),
    );
    expect(root.textContent).toBe('安全回退');
    expect(closeConversation).toHaveBeenCalledWith(
      expect.objectContaining({ conversationId: 'bad-conversation' }),
    );
  });

  it('serializes the public HTTP transport and validates response envelopes', async () => {
    const wireCheckpoint = await checkpoint();
    const fetch = vi.fn((url: string, init: RequestInit) => {
      if (init.method === 'DELETE') {
        expect(url).toBe('https://mesh.example/v1/conversations/conversation-http');
        expect(init.headers).toMatchObject({ authorization: 'Bearer opaque' });
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (typeof init.body !== 'string') throw new Error('request body is missing');
      const request = parseJsonObject(JSON.parse(init.body));
      expect(init.credentials).toBe('include');
      expect(init.headers).toMatchObject({ authorization: 'Bearer opaque' });
      if (url.endsWith('/actions')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({ actionAuthority: { version: 2 }, checkpoint: wireCheckpoint }),
            { headers: { 'content-type': 'application/json' }, status: 200 },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            actionAuthority: { version: 1 },
            checkpoint: wireCheckpoint,
            conversationId: 'conversation-http',
            entrypointId: request['entrypointId'],
            registrationId: 'primary-scenario',
            resolvedPresentation: {
              colorScheme: 'light',
              density: 'comfortable',
              locale: 'zh-CN',
              localizationProfilePayloadDigest: 'a'.repeat(64),
              themeProfilePayloadDigest: 'b'.repeat(64),
              timeZone: 'Asia/Shanghai',
            },
            threadId: 'thread-http',
          }),
          { headers: { 'content-type': 'application/json' }, status: 200 },
        ),
      );
    });
    const port = createHttpHostGateway(fetch);
    const result = await port.openConversation({
      auth: { credentials: 'include', headers: { authorization: 'Bearer opaque' } },
      clientInstanceId: 'client-http',
      enabledScenariosHint: [],
      entrypointId: 'primary-menu',
      environmentHint: 'test',
      gatewayUrl: 'https://mesh.example',
      localeHint: 'zh-CN',
      origin: 'https://host.example',
      projectIdHint: 'project-host',
      themeProfileIdHint: 'ocean',
      timeZoneHint: 'Asia/Shanghai',
    });
    expect(result.registrationId).toBe('primary-scenario');
    const actionResult = await port.dispatchAction({
      action: {
        context: {},
        name: 'wire.continue',
        sourceComponentId: 'continue',
        surfaceId: 'wire-a-surface',
        timestamp: '2026-08-14T00:00:00.000Z',
      },
      actionAuthority: result.actionAuthority,
      auth: { credentials: 'include', headers: { authorization: 'Bearer opaque' } },
      conversationId: result.conversationId,
      gatewayUrl: 'https://mesh.example',
    });
    expect(actionResult.checkpoint?.checkpointDigest).toBe(wireCheckpoint.checkpointDigest);
    await port.closeConversation?.({
      auth: { credentials: 'include', headers: { authorization: 'Bearer opaque' } },
      conversationId: result.conversationId,
      gatewayUrl: 'https://mesh.example',
    });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('rejects malformed profile contracts, capabilities, hints and HTTP responses', async () => {
    const localizationProfile = await localization();
    const installedTheme = await theme('ocean', '#ffffff');
    await expect(
      validateThemeContract({ ...installedTheme, payloadDigest: '0'.repeat(64) }),
    ).rejects.toThrow('digest mismatch');
    await expect(
      validateThemeContract({
        ...installedTheme,
        payload: { ...installedTheme.payload, colorSchemes: [] },
        payloadDigest: await digestJson(
          parseJsonObject({ ...installedTheme.payload, colorSchemes: [] }),
        ),
      }),
    ).rejects.toThrow('capabilities are empty');
    await expect(
      validateLocalizationContract({
        ...localizationProfile,
        payloadDigest: '0'.repeat(64),
      }),
    ).rejects.toThrow('digest mismatch');
    const unsupportedDefaultPayload = {
      ...localizationProfile.payload,
      defaultLocale: 'en-US' as const,
      supportedLocales: ['zh-CN'] as const,
    };
    await expect(
      validateLocalizationContract({
        ...localizationProfile,
        payload: unsupportedDefaultPayload,
        payloadDigest: await digestJson(parseJsonObject(unsupportedDefaultPayload)),
      }),
    ).rejects.toThrow('default locale is unsupported');
    const missingFallbackPayload = {
      ...localizationProfile.payload,
      fallbackChains: { 'en-US': [] as const, 'zh-CN': ['zh-CN'] as const },
    };
    await expect(
      validateLocalizationContract({
        ...localizationProfile,
        payload: missingFallbackPayload,
        payloadDigest: await digestJson(parseJsonObject(missingFallbackPayload)),
      }),
    ).rejects.toThrow('fallback chain is missing');
    expect(() =>
      resolvePresentationContracts(
        {
          colorScheme: 'dark',
          density: 'comfortable',
          locale: 'zh-CN',
          localizationProfilePayloadDigest: localizationProfile.payloadDigest,
          themeProfilePayloadDigest: installedTheme.payloadDigest,
          timeZone: 'Asia/Shanghai',
        },
        [
          {
            ...installedTheme,
            payload: { ...installedTheme.payload, colorSchemes: ['light'] },
          },
        ],
        [localizationProfile],
      ),
    ).toThrow('exceeds installed capabilities');

    const port = createHttpHostGateway(() =>
      Promise.resolve(
        new Response(JSON.stringify({ reasonCode: 'SESSION_DENIED' }), {
          headers: { 'content-type': 'application/json' },
          status: 403,
        }),
      ),
    );
    await expect(
      port.openConversation({
        auth: { credentials: 'omit', headers: {} },
        clientInstanceId: 'client',
        enabledScenariosHint: [],
        entrypointId: 'entry',
        environmentHint: 'test',
        gatewayUrl: 'https://mesh.example',
        localeHint: 'zh-CN',
        origin: 'https://host.example',
        projectIdHint: 'project',
        themeProfileIdHint: 'ocean',
        timeZoneHint: 'Asia/Shanghai',
      }),
    ).rejects.toThrow('SESSION_DENIED');
  });

  it('rejects unsafe SDK configuration, credentials, hints and entrypoint substitution', async () => {
    const localizationProfile = await localization();
    const installedTheme = await theme('ocean', '#ffffff');
    const wireCheckpoint = await checkpoint();
    const gateway = new Gateway({
      localization: localizationProfile,
      themes: [installedTheme],
      wireCheckpoint,
    });
    const fallback = vi.fn();
    const base: ReactHostSdkConfig = {
      authProvider: {
        getCredential: () => Promise.resolve({ credentials: 'omit', headers: {} }),
      },
      clientInstanceId: 'client-host',
      enabledScenarios: ['primary-scenario'],
      environment: 'test',
      fallback: { provider: { open: fallback }, registeredRouteId: 'host-safe-fallback' },
      gateway,
      gatewayUrl: 'https://mesh.example',
      localizationProfiles: [localizationProfile],
      locale: 'zh-CN',
      origin: 'https://host.example',
      projectId: 'project-host',
      themeProfileId: 'ocean',
      themeProfiles: [installedTheme],
      timeZone: 'Asia/Shanghai',
    };
    await expect(
      ReactHostSdk.create({ ...base, gatewayUrl: 'http://mesh.example' }),
    ).rejects.toThrow('must use HTTPS');
    await expect(
      ReactHostSdk.create({ ...base, enabledScenarios: ['primary-scenario', 'primary-scenario'] }),
    ).rejects.toThrow('duplicates');
    await expect(ReactHostSdk.create({ ...base, themeProfiles: [] })).rejects.toThrow(
      'profiles are empty',
    );
    const sdk = await ReactHostSdk.create(base);
    expect(() =>
      sdk.setPresentationHints({ locale: 'en-US', themeProfileId: 'missing', timeZone: 'UTC' }),
    ).toThrow('hints are unsupported');

    const unsafe = await ReactHostSdk.create({
      ...base,
      authProvider: {
        getCredential: () =>
          Promise.resolve({ credentials: 'include', headers: { cookie: 'do-not-forward' } }),
      },
    });
    await expect(
      unsafe.mount(document.createElement('div'), { entrypointId: 'primary-menu' }),
    ).rejects.toThrow('unsafe request header');

    const substituted = await ReactHostSdk.create({
      ...base,
      gateway: {
        dispatchAction: () => Promise.resolve({ actionAuthority: {} }),
        openConversation: (input) =>
          Promise.resolve({
            actionAuthority: {},
            checkpoint: wireCheckpoint,
            conversationId: 'wrong',
            entrypointId: 'other-menu',
            registrationId: 'other-registration',
            resolvedPresentation: {
              colorScheme: 'light',
              density: 'comfortable',
              locale: input.localeHint,
              localizationProfilePayloadDigest: localizationProfile.payloadDigest,
              themeProfilePayloadDigest: installedTheme.payloadDigest,
              timeZone: input.timeZoneHint,
            },
            threadId: 'wrong-thread',
          }),
      },
    });
    await expect(
      substituted.mount(document.createElement('div'), { entrypointId: 'primary-menu' }),
    ).rejects.toThrow('different entrypoint');
    expect(fallback).toHaveBeenCalled();
  });

  it('rejects malformed HTTP presentation values and supports action responses without a Surface', async () => {
    const wireCheckpoint = await checkpoint();
    const openInput: ReactHostGatewayOpenRequest = {
      auth: { credentials: 'omit', headers: {} },
      clientInstanceId: 'client',
      enabledScenariosHint: [],
      entrypointId: 'entry',
      environmentHint: 'test',
      gatewayUrl: 'https://mesh.example',
      localeHint: 'zh-CN',
      origin: 'https://host.example',
      projectIdHint: 'project',
      themeProfileIdHint: 'ocean',
      timeZoneHint: 'Asia/Shanghai',
    };
    for (const resolvedPresentation of [
      {
        colorScheme: 'sepia',
        density: 'comfortable',
        locale: 'zh-CN',
      },
      {
        colorScheme: 'light',
        density: 'huge',
        locale: 'zh-CN',
      },
    ]) {
      const port = createHttpHostGateway(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              actionAuthority: {},
              checkpoint: wireCheckpoint,
              conversationId: 'conversation',
              entrypointId: 'entry',
              registrationId: 'registration',
              resolvedPresentation: {
                ...resolvedPresentation,
                localizationProfilePayloadDigest: 'a'.repeat(64),
                themeProfilePayloadDigest: 'b'.repeat(64),
                timeZone: 'Asia/Shanghai',
              },
              threadId: 'thread',
            }),
            { status: 200 },
          ),
        ),
      );
      await expect(port.openConversation(openInput)).rejects.toThrow('unsupported');
    }
    const actionOnly = createHttpHostGateway(() =>
      Promise.resolve(
        new Response(JSON.stringify({ actionAuthority: { version: 2 } }), { status: 200 }),
      ),
    );
    const result = await actionOnly.dispatchAction({
      action: {
        context: {},
        name: 'wire.continue',
        sourceComponentId: 'continue',
        surfaceId: 'surface',
        timestamp: '2026-08-14T00:00:00.000Z',
      },
      actionAuthority: {},
      auth: openInput.auth,
      conversationId: 'conversation',
      gatewayUrl: openInput.gatewayUrl,
    });
    expect(result.checkpoint).toBeUndefined();
  });

  it('opens the authoritative Conversation Store and keeps Gateway credentials behind the SDK', async () => {
    const localizationProfile = await localization();
    const installedTheme = await theme('ocean', '#ffffff');
    const wireCheckpoint = await checkpoint();
    const gateway = new Gateway({
      localization: localizationProfile,
      themes: [installedTheme],
      wireCheckpoint,
    });
    const authProvider = vi.fn(() =>
      Promise.resolve({ credentials: 'omit' as const, headers: { authorization: 'Bearer test' } }),
    );
    const config: ReactHostSdkConfig = {
      authProvider: { getCredential: authProvider },
      clientInstanceId: 'conversation-client',
      enabledScenarios: ['primary-scenario'],
      environment: 'test',
      fallback: { provider: { open: vi.fn() }, registeredRouteId: 'safe' },
      gateway,
      gatewayUrl: 'https://mesh.example',
      localizationProfiles: [localizationProfile],
      locale: 'zh-CN',
      origin: 'https://host.example',
      projectId: 'project-host',
      themeProfileId: 'ocean',
      themeProfiles: [installedTheme],
      timeZone: 'Asia/Shanghai',
    };
    const sdk = await ReactHostSdk.create(config);
    let id = 0;
    const store = await sdk.openConversationStore(
      { entrypointId: 'primary-menu' },
      { createId: (kind) => `${kind}-${++id}` },
    );

    await store.send('生成界面');
    await store.reconnect();
    await store.dispatchAction({
      context: {},
      name: 'continue',
      sourceComponentId: 'continue',
      surfaceId: wireCheckpoint.surfaceId,
      timestamp: '2026-08-15T10:00:00.000Z',
    });
    await store.dispose();

    expect(authProvider).toHaveBeenCalledTimes(7);
    expect(gateway.actions[0]).toMatchObject({
      actionAuthority: { authorityVersion: 1 },
      auth: { headers: { authorization: 'Bearer test' } },
    });
    const legacyOnly = await ReactHostSdk.create({
      ...config,
      gateway: {
        dispatchAction: gateway.dispatchAction.bind(gateway),
        openConversation: gateway.openConversation.bind(gateway),
      },
    });
    await expect(
      legacyOnly.openConversationStore({ entrypointId: 'primary-menu' }),
    ).rejects.toThrow('CONVERSATION_GATEWAY_UNSUPPORTED');
    await expect(
      sdk.openConversationStore({ entrypointId: 'primary-menu', timeZone: 'Mars/Olympus' }),
    ).rejects.toThrow('hints are unsupported');
  });
});
