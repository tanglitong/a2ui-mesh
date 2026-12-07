// @vitest-environment jsdom

import { readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';

import {
  digestCheckpointOperations,
  digestJson,
  parseJsonObject,
  type WireCheckpoint,
} from '@a2ui-mesh/contracts';
import {
  loadAndParseArtifact,
  parseFixedRecipeFixturePayload,
  parseViewDataFixturePayload,
} from '@a2ui-mesh/contracts/tooling';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createHttpVueHostGateway } from './http.js';
import {
  resolveVuePresentationContracts,
  validateVueLocalizationContract,
  validateVueThemeContract,
} from './profiles.js';
import { VueHostSdk } from './sdk.js';
import type {
  VueHostGatewayConversation,
  VueHostGatewayOpenRequest,
  VueHostGatewayPort,
  VueHostLocalizationContract,
  VueHostSdkConfig,
  VueHostThemeContract,
} from './types.js';

function repositoryRoot(): string {
  return basename(process.cwd()) === 'vue-host-sdk'
    ? resolve(process.cwd(), '..', '..')
    : process.cwd();
}

async function readFixture(name: string): Promise<unknown> {
  return JSON.parse(
    await readFile(resolve(repositoryRoot(), 'docs', 'contracts', 'fixtures', name), 'utf8'),
  );
}

async function checkpoint(revision = 1, summary?: string): Promise<WireCheckpoint> {
  const recipe = await loadAndParseArtifact(
    await readFixture('wire-a-fixed-recipe-v1.json'),
    parseFixedRecipeFixturePayload,
  );
  const viewData = await loadAndParseArtifact(
    await readFixture('wire-a-view-data-v1.json'),
    parseViewDataFixturePayload,
  );
  const operations = structuredClone([...recipe.payload.messages, viewData.payload.message]);
  const data = operations[2];
  if (summary !== undefined && data !== undefined && 'updateDataModel' in data) {
    data.updateDataModel.value['summary'] = summary;
  }
  return {
    catalogId: recipe.payload.catalogId,
    checkpointDigest: await digestCheckpointOperations(operations),
    operations,
    surfaceEpoch: 1,
    surfaceId: recipe.payload.surfaceId,
    surfaceRevision: revision,
  };
}

async function unsupportedCheckpoint(): Promise<WireCheckpoint> {
  const value = structuredClone(await checkpoint(2));
  const catalogId = 'urn:a2ui-mesh:catalog:unsupported';
  value.catalogId = catalogId;
  const create = value.operations[0];
  if (create === undefined || !('createSurface' in create)) {
    throw new Error('fixture is missing createSurface');
  }
  create.createSurface.catalogId = catalogId;
  value.checkpointDigest = await digestCheckpointOperations(value.operations);
  return value;
}

async function theme(profileId = 'ocean'): Promise<VueHostThemeContract> {
  const payload = {
    colorSchemes: ['light', 'dark'] as const,
    contrastPolicy: 'WCAG_2_2_AA' as const,
    densities: ['comfortable', 'compact'] as const,
    focusIndicatorPolicy: 'always_visible_for_keyboard' as const,
    profileId,
    rawCssFromPlanAllowed: false as const,
    reducedMotionPolicy: 'honor_prefers_reduced_motion' as const,
    tokens: {
      accent: '#409eff',
      borderRadius: 6,
      danger: '#f56c6c',
      focus: profileId === 'night' ? '#79bbff' : '#005fcc',
      surface: profileId === 'night' ? '#141414' : '#ffffff',
      text: profileId === 'night' ? '#ffffff' : '#111111',
    },
  };
  return {
    payload,
    payloadDigest: await digestJson(parseJsonObject(payload)),
    ref: `urn:test:theme:${profileId}`,
  };
}

async function localization(): Promise<VueHostLocalizationContract> {
  const payload = {
    allowedTimeZones: ['Asia/Shanghai', 'UTC'],
    defaultLocale: 'zh-CN' as const,
    direction: 'ltr' as const,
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

class Gateway implements VueHostGatewayPort {
  readonly closes: string[] = [];
  readonly dispatches: string[] = [];
  readonly opens: VueHostGatewayOpenRequest[] = [];
  readonly registrations = new Map([
    ['primary-menu', 'primary-scenario'],
    ['secondary-menu', 'secondary-scenario'],
  ]);

  constructor(
    readonly localizationProfile: VueHostLocalizationContract,
    readonly themes: readonly VueHostThemeContract[],
    readonly initialCheckpoint: WireCheckpoint,
    readonly updatedCheckpoint: WireCheckpoint,
  ) {}

  closeConversation(input: { readonly conversationId: string }): Promise<void> {
    this.closes.push(input.conversationId);
    return Promise.resolve();
  }

  dispatchAction(input: { readonly action: { readonly surfaceId: string } }) {
    this.dispatches.push(input.action.surfaceId);
    return Promise.resolve({
      actionAuthority: { authorityVersion: 2 },
      checkpoint: this.updatedCheckpoint,
    });
  }

  openConversation(input: VueHostGatewayOpenRequest): Promise<VueHostGatewayConversation> {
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
      checkpoint: this.initialCheckpoint,
      conversationId: `conversation-${input.entrypointId}`,
      entrypointId: input.entrypointId,
      registrationId,
      resolvedPresentation: {
        colorScheme: input.themeProfileIdHint === 'night' ? 'dark' : 'light',
        density: input.themeProfileIdHint === 'night' ? 'compact' : 'comfortable',
        locale: input.localeHint,
        localizationProfilePayloadDigest: this.localizationProfile.payloadDigest,
        themeProfilePayloadDigest: selectedTheme.payloadDigest,
        timeZone: input.timeZoneHint,
      },
      threadId: `thread-${input.entrypointId}`,
    });
  }
}

async function config(
  gateway: VueHostGatewayPort,
  overrides: Partial<VueHostSdkConfig> = {},
): Promise<VueHostSdkConfig> {
  const localizationProfile = await localization();
  const themes = [await theme(), await theme('night')];
  return {
    authProvider: {
      getCredential: () =>
        Promise.resolve({ credentials: 'include', headers: { 'x-csrf-token': 'csrf' } }),
    },
    clientInstanceId: 'vue-client',
    enabledScenarios: ['primary-scenario', 'secondary-scenario'],
    environment: 'test',
    fallback: { provider: { open: vi.fn() }, registeredRouteId: 'host-safe-fallback' },
    gateway,
    gatewayUrl: 'https://mesh.example',
    localizationProfiles: [localizationProfile],
    locale: 'zh-CN',
    origin: 'https://host.example',
    projectId: 'project-vue',
    themeProfileId: 'ocean',
    themeProfiles: themes,
    timeZone: 'Asia/Shanghai',
    ...overrides,
  };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('Vue host SDK', () => {
  it('keeps Checkpoint and action authority together when replacement staging fails', async () => {
    const localizationProfile = await localization();
    const themes = [await theme()];
    const base = new Gateway(localizationProfile, themes, await checkpoint(), await checkpoint(2));
    const authorities: unknown[] = [];
    let attempt = 0;
    const gateway: VueHostGatewayPort = {
      closeConversation: (input) => base.closeConversation(input),
      dispatchAction: (input) => {
        authorities.push(structuredClone(input.actionAuthority));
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
    const sdk = await VueHostSdk.create(
      await config(gateway, { localizationProfiles: [localizationProfile], themeProfiles: themes }),
    );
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
    expect(authorities[1]).toEqual({ authorityVersion: 1 });
    await conversation.dispose();
  });

  it('mounts isolated conversations, dispatches Actions, updates and remounts cleanly', async () => {
    const localizationProfile = await localization();
    const themes = [await theme(), await theme('night')];
    const gateway = new Gateway(
      localizationProfile,
      themes,
      await checkpoint(),
      await checkpoint(2, 'Action 后的新版本'),
    );
    const sdk = await VueHostSdk.create(
      await config(gateway, { localizationProfiles: [localizationProfile], themeProfiles: themes }),
    );
    const primaryRoot = document.createElement('section');
    const secondaryRoot = document.createElement('section');
    document.body.append(primaryRoot, secondaryRoot);

    const primary = await sdk.mount(primaryRoot, { entrypointId: 'primary-menu' });
    const secondary = await sdk.mount(secondaryRoot, { entrypointId: 'secondary-menu' });
    expect(primary.registrationId).toBe('primary-scenario');
    expect(secondary.registrationId).toBe('secondary-scenario');
    expect(primary.threadId).not.toBe(secondary.threadId);
    expect(primary.surfaceRevision).toBe(1);
    expect(primaryRoot.querySelector('[data-a2ui-state="committed"]')).not.toBeNull();
    expect(secondaryRoot.querySelector('[data-a2ui-state="committed"]')).not.toBeNull();
    await expect(sdk.mount(primaryRoot, { entrypointId: 'primary-menu' })).rejects.toThrow(
      'already mounted',
    );

    primaryRoot.querySelector<HTMLButtonElement>('button')?.click();
    await vi.waitFor(() => expect(primary.surfaceRevision).toBe(2));
    expect(primaryRoot.textContent).toContain('Action 后的新版本');
    expect(gateway.dispatches).toEqual(['wire-a-surface']);
    await expect(
      primary.dispatchAction({
        context: {},
        name: 'wire.continue',
        sourceComponentId: 'continue',
        surfaceId: 'retired-surface',
        timestamp: '2026-08-14T00:00:00.000Z',
      }),
    ).rejects.toThrow('stale Surface');

    await Promise.all([primary.dispose(), secondary.dispose()]);
    expect(primaryRoot.childElementCount).toBe(0);
    expect(secondaryRoot.childElementCount).toBe(0);
    expect(gateway.closes).toEqual(['conversation-primary-menu', 'conversation-secondary-menu']);
    const remounted = await sdk.mount(primaryRoot, { entrypointId: 'primary-menu' });
    await remounted.dispose();
  });

  it('moves one interactive Surface to Workspace and returns it to chat', async () => {
    const localizationProfile = await localization();
    const themes = [await theme()];
    const gateway = new Gateway(
      localizationProfile,
      themes,
      await checkpoint(),
      await checkpoint(2, 'Workspace Action 已提交'),
    );
    const sdk = await VueHostSdk.create(
      await config(gateway, { localizationProfiles: [localizationProfile], themeProfiles: themes }),
    );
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

    let workspaceButton = workspaceRoot.querySelector<HTMLElement>(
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
    expect(gateway.dispatches).toHaveLength(0);
    workspaceButton?.click();
    await vi.waitFor(() => expect(conversation.surfaceRevision).toBe(2));
    expect(gateway.dispatches).toEqual(['wire-a-surface']);
    workspaceButton = workspaceRoot.querySelector<HTMLElement>(
      '[data-a2ui-component-id="continue"]',
    );
    workspaceButton?.focus();

    await conversation.returnToChat();

    const returnedButton = inlineRoot.querySelector<HTMLElement>(
      '[data-a2ui-component-id="continue"]',
    );
    expect(conversation.presentationTarget).toBe('inline');
    expect(inlineRoot.textContent).toContain('Workspace Action 已提交');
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
    const themes = [await theme()];
    const gateway = new Gateway(
      localizationProfile,
      themes,
      await checkpoint(),
      await checkpoint(2),
    );
    const sdk = await VueHostSdk.create(
      await config(gateway, { localizationProfiles: [localizationProfile], themeProfiles: themes }),
    );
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

  it('applies supported hints and fails closed for unsupported or substituted authority', async () => {
    const localizationProfile = await localization();
    const themes = [await theme(), await theme('night')];
    const base = new Gateway(localizationProfile, themes, await checkpoint(), await checkpoint(2));
    const fallback = vi.fn(({ root }: { root: HTMLElement }) => {
      root.textContent = '安全回退';
    });
    const sdk = await VueHostSdk.create(
      await config(base, {
        fallback: { provider: { open: fallback }, registeredRouteId: 'safe' },
        localizationProfiles: [localizationProfile],
        themeProfiles: themes,
      }),
    );
    sdk.setPresentationHints({ locale: 'en-US', themeProfileId: 'night', timeZone: 'UTC' });
    const root = document.createElement('section');
    const mounted = await sdk.mount(root, { entrypointId: 'primary-menu' });
    expect(base.opens.at(-1)).toMatchObject({
      localeHint: 'en-US',
      themeProfileIdHint: 'night',
      timeZoneHint: 'UTC',
    });
    await mounted.dispose();
    expect(() =>
      sdk.setPresentationHints({ locale: 'en-US', themeProfileId: 'missing', timeZone: 'UTC' }),
    ).toThrow('unsupported');

    const substituted: VueHostGatewayPort = {
      dispatchAction: (input) => base.dispatchAction(input),
      openConversation: async (input) => ({
        ...(await base.openConversation(input)),
        entrypointId: 'other-entrypoint',
      }),
    };
    const rejected = await VueHostSdk.create(
      await config(substituted, {
        fallback: { provider: { open: fallback }, registeredRouteId: 'safe' },
        localizationProfiles: [localizationProfile],
        themeProfiles: themes,
      }),
    );
    await expect(rejected.mount(root, { entrypointId: 'primary-menu' })).rejects.toThrow(
      'different entrypoint',
    );
    expect(root.textContent).toBe('安全回退');
  });

  it('cleans local state when close fails and rejects unsafe configuration and credentials', async () => {
    const localizationProfile = await localization();
    const themes = [await theme()];
    const base = new Gateway(localizationProfile, themes, await checkpoint(), await checkpoint(2));
    const closing: VueHostGatewayPort = {
      closeConversation: () => Promise.reject(new Error('CLOSE_FAILED')),
      dispatchAction: (input) => base.dispatchAction(input),
      openConversation: (input) => base.openConversation(input),
    };
    const root = document.createElement('section');
    const sdk = await VueHostSdk.create(
      await config(closing, { localizationProfiles: [localizationProfile], themeProfiles: themes }),
    );
    const mounted = await sdk.mount(root, { entrypointId: 'primary-menu' });
    await expect(mounted.dispose()).rejects.toThrow('CLOSE_FAILED');
    expect(mounted.disposed).toBe(true);
    expect(root.childElementCount).toBe(0);

    await expect(
      VueHostSdk.create(await config(base, { gatewayUrl: 'http://mesh.example' })),
    ).rejects.toThrow('must use HTTPS');
    await expect(
      VueHostSdk.create(
        await config(base, { enabledScenarios: ['primary-scenario', 'primary-scenario'] }),
      ),
    ).rejects.toThrow('duplicates');
    const unsafe = await VueHostSdk.create(
      await config(base, {
        authProvider: {
          getCredential: () =>
            Promise.resolve({ credentials: 'include', headers: { cookie: 'unsafe' } }),
        },
        localizationProfiles: [localizationProfile],
        themeProfiles: themes,
      }),
    );
    await expect(unsafe.mount(root, { entrypointId: 'primary-menu' })).rejects.toThrow(
      'unsafe request header',
    );
  });

  it('waits for an in-flight Action before disposing the conversation', async () => {
    const localizationProfile = await localization();
    const themes = [await theme()];
    const base = new Gateway(localizationProfile, themes, await checkpoint(), await checkpoint(2));
    let releaseAction: (() => void) | undefined;
    let markStarted: (() => void) | undefined;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const gateway: VueHostGatewayPort = {
      closeConversation: (input) => base.closeConversation(input),
      dispatchAction: () => {
        markStarted?.();
        return new Promise((resolve) => {
          releaseAction = () => resolve({ actionAuthority: { authorityVersion: 2 } });
        });
      },
      openConversation: (input) => base.openConversation(input),
    };
    const sdk = await VueHostSdk.create(
      await config(gateway, { localizationProfiles: [localizationProfile], themeProfiles: themes }),
    );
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

  it('serializes and validates the shared HTTP Gateway contract', async () => {
    const wireCheckpoint = await checkpoint();
    const fetch = vi.fn((url: string, init: RequestInit) => {
      if (init.method === 'DELETE') {
        expect(url).toBe('https://mesh.example/v1/conversations/conversation-http');
        expect(init.headers).toMatchObject({ authorization: 'Bearer opaque' });
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (typeof init.body !== 'string') throw new Error('missing request body');
      const body = parseJsonObject(JSON.parse(init.body));
      if (url.endsWith('/actions')) {
        return Promise.resolve(
          new Response(JSON.stringify({ actionAuthority: { version: 2 } }), { status: 200 }),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            actionAuthority: { version: 1 },
            checkpoint: wireCheckpoint,
            conversationId: 'conversation-http',
            entrypointId: body['entrypointId'],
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
          { status: 200 },
        ),
      );
    });
    const port = createHttpVueHostGateway(fetch);
    const opened = await port.openConversation({
      auth: { credentials: 'include', headers: { authorization: 'Bearer opaque' } },
      clientInstanceId: 'vue-client',
      enabledScenariosHint: [],
      entrypointId: 'primary-menu',
      environmentHint: 'test',
      gatewayUrl: 'https://mesh.example',
      localeHint: 'zh-CN',
      origin: 'https://host.example',
      projectIdHint: 'project',
      themeProfileIdHint: 'ocean',
      timeZoneHint: 'Asia/Shanghai',
    });
    expect(opened.registrationId).toBe('primary-scenario');
    const action = await port.dispatchAction({
      action: {
        context: {},
        name: 'wire.continue',
        sourceComponentId: 'continue',
        surfaceId: wireCheckpoint.surfaceId,
        timestamp: '2026-08-14T00:00:00.000Z',
      },
      actionAuthority: opened.actionAuthority,
      auth: { credentials: 'include', headers: { authorization: 'Bearer opaque' } },
      conversationId: opened.conversationId,
      gatewayUrl: 'https://mesh.example',
    });
    expect(action.checkpoint).toBeUndefined();
    await port.closeConversation?.({
      auth: { credentials: 'include', headers: { authorization: 'Bearer opaque' } },
      conversationId: opened.conversationId,
      gatewayUrl: 'https://mesh.example',
    });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('rejects malformed presentation contracts and capabilities', async () => {
    const installedTheme = await theme();
    const localizationProfile = await localization();
    await expect(
      validateVueThemeContract({ ...installedTheme, payloadDigest: '0'.repeat(64) }),
    ).rejects.toThrow('digest mismatch');
    const emptyThemePayload = { ...installedTheme.payload, colorSchemes: [] as const };
    await expect(
      validateVueThemeContract({
        ...installedTheme,
        payload: emptyThemePayload,
        payloadDigest: await digestJson(parseJsonObject(emptyThemePayload)),
      }),
    ).rejects.toThrow('capabilities are empty');
    for (const [payload, message] of [
      [
        {
          ...installedTheme.payload,
          tokens: { ...installedTheme.payload.tokens, focus: 'blue' },
        },
        'canonical six-digit hex',
      ],
      [
        {
          ...installedTheme.payload,
          tokens: { ...installedTheme.payload.tokens, text: '#fefefe' },
        },
        'text contrast',
      ],
      [
        {
          ...installedTheme.payload,
          tokens: { ...installedTheme.payload.tokens, focus: '#ffffff' },
        },
        'focus indicator contrast',
      ],
      [
        {
          ...installedTheme.payload,
          tokens: { ...installedTheme.payload.tokens, borderRadius: -1 },
        },
        'border radius',
      ],
      [{ ...installedTheme.payload, rawCssFromPlanAllowed: true }, 'presentation policy'],
      [{ ...installedTheme.payload, densities: ['compact', 'compact'] }, 'contains duplicates'],
    ] as const) {
      await expect(
        validateVueThemeContract({
          ...installedTheme,
          payload: payload as unknown as VueHostThemeContract['payload'],
          payloadDigest: await digestJson(parseJsonObject(payload)),
        }),
      ).rejects.toThrow(message);
    }
    const badDefaultPayload = {
      ...localizationProfile.payload,
      defaultLocale: 'en-US' as const,
      supportedLocales: ['zh-CN'] as const,
    };
    await expect(
      validateVueLocalizationContract({
        ...localizationProfile,
        payload: badDefaultPayload,
        payloadDigest: await digestJson(parseJsonObject(badDefaultPayload)),
      }),
    ).rejects.toThrow('default locale is unsupported');
    const missingFallbackPayload = {
      ...localizationProfile.payload,
      fallbackChains: { 'en-US': [] as const, 'zh-CN': [] as const },
    };
    await expect(
      validateVueLocalizationContract({
        ...localizationProfile,
        payload: missingFallbackPayload,
        payloadDigest: await digestJson(parseJsonObject(missingFallbackPayload)),
      }),
    ).rejects.toThrow('fallback chain is missing');
    for (const [payload, message] of [
      [
        { ...localizationProfile.payload, allowedTimeZones: ['Mars/Olympus'] },
        'time zone is invalid',
      ],
      [{ ...localizationProfile.payload, allowedTimeZones: ['UTC', 'UTC'] }, 'contains duplicates'],
      [{ ...localizationProfile.payload, direction: 'rtl' }, 'direction is unsupported'],
      [
        {
          ...localizationProfile.payload,
          fallbackChains: { 'en-US': ['zh-CN'], 'zh-CN': ['zh-CN', 'en-US'] },
        },
        'fallback chain is invalid',
      ],
    ] as const) {
      await expect(
        validateVueLocalizationContract({
          ...localizationProfile,
          payload: payload as unknown as VueHostLocalizationContract['payload'],
          payloadDigest: await digestJson(parseJsonObject(payload)),
        }),
      ).rejects.toThrow(message);
    }
    expect(() =>
      resolveVuePresentationContracts(
        {
          colorScheme: 'light',
          density: 'comfortable',
          locale: 'zh-CN',
          localizationProfilePayloadDigest: localizationProfile.payloadDigest,
          themeProfilePayloadDigest: 'f'.repeat(64),
          timeZone: 'Asia/Shanghai',
        },
        [installedTheme],
        [localizationProfile],
      ),
    ).toThrow('not installed');
    expect(() =>
      resolveVuePresentationContracts(
        {
          colorScheme: 'light',
          density: 'comfortable',
          locale: 'zh-CN',
          localizationProfilePayloadDigest: localizationProfile.payloadDigest,
          themeProfilePayloadDigest: installedTheme.payloadDigest,
          timeZone: 'Europe/London',
        },
        [installedTheme],
        [localizationProfile],
      ),
    ).toThrow('exceeds installed capabilities');
  });

  it('rejects malformed and denied HTTP responses', async () => {
    const wireCheckpoint = await checkpoint();
    const input: VueHostGatewayOpenRequest = {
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
      { colorScheme: 'sepia', density: 'comfortable', locale: 'zh-CN' },
      { colorScheme: 'light', density: 'huge', locale: 'zh-CN' },
      { colorScheme: 'light', density: 'comfortable', locale: 'fr-FR' },
    ]) {
      const port = createHttpVueHostGateway(() =>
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
      await expect(port.openConversation(input)).rejects.toThrow();
    }
    const denied = createHttpVueHostGateway(() =>
      Promise.resolve(
        new Response(JSON.stringify({ reasonCode: 'SESSION_DENIED' }), { status: 403 }),
      ),
    );
    await expect(denied.openConversation(input)).rejects.toThrow('SESSION_DENIED');
    const generic = createHttpVueHostGateway(() =>
      Promise.resolve(new Response(JSON.stringify({}), { status: 500 })),
    );
    await expect(generic.openConversation(input)).rejects.toThrow('HOST_GATEWAY_ERROR');
  });
});
