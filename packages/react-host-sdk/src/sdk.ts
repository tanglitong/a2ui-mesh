import {
  validateWireCheckpoint,
  type HostConversationGatewayPort,
  type JsonObject,
  type WireCheckpoint,
} from '@a2ui-mesh/contracts';
import {
  InMemoryPresentationPlacementStore,
  PresentationOwnershipCoordinator,
  type PresentationOwnershipToken,
  type PresentationPlacementStore,
  type PresentationSurfaceSnapshot,
  type PresentationTarget,
} from '@a2ui-mesh/presentation-host';
import { type MeshClientAction } from '@a2ui-mesh/react-antd';

import {
  ReactConversationStore,
  type ReactConversationStoreOptions,
  type ReactConversationStoreTransport,
} from './conversation-store.js';
import {
  ReactPresentationHost,
  type ReactCommittedPresentation,
  type ReactPresentationFocusState,
  type ReactStagedPresentation,
} from './presentation.js';
import {
  resolvePresentationContracts,
  validateLocalizationContract,
  validateThemeContract,
} from './profiles.js';
import type {
  ReactHostAuthCredential,
  ReactHostGatewayConversation,
  ReactHostLocale,
  ReactHostOpenRequest,
  ReactHostSdkConfig,
} from './types.js';

function isConversationGateway(
  gateway: ReactHostSdkConfig['gateway'],
): gateway is HostConversationGatewayPort {
  const candidate = gateway as Partial<HostConversationGatewayPort>;
  return (
    typeof candidate.sendMessage === 'function' &&
    typeof candidate.syncConversation === 'function' &&
    typeof candidate.cancelConversationRun === 'function' &&
    typeof candidate.subscribeConversationEvents === 'function'
  );
}

function nonEmpty(value: string, label: string): void {
  if (value.trim().length === 0) throw new Error(`${label} is empty`);
}

function validateConfig(config: ReactHostSdkConfig): void {
  nonEmpty(config.gatewayUrl, 'gatewayUrl');
  nonEmpty(config.projectId, 'projectId');
  nonEmpty(config.clientInstanceId, 'clientInstanceId');
  nonEmpty(config.origin, 'origin');
  nonEmpty(config.themeProfileId, 'themeProfileId');
  nonEmpty(config.timeZone, 'timeZone');
  nonEmpty(config.fallback.registeredRouteId, 'fallback route');
  const url = new URL(config.gatewayUrl);
  if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
    throw new Error('gatewayUrl must use HTTPS outside local development');
  }
  if (new Set(config.enabledScenarios).size !== config.enabledScenarios.length) {
    throw new Error('enabledScenarios contains duplicates');
  }
}

function validateCredential(credential: ReactHostAuthCredential): void {
  const forbidden = new Set(['content-length', 'cookie', 'host', 'origin']);
  for (const [name, value] of Object.entries(credential.headers)) {
    if (forbidden.has(name.toLowerCase()) || value.length === 0) {
      throw new Error('auth provider returned an unsafe request header');
    }
  }
}

function presentationSnapshot(
  conversationId: string,
  checkpoint: WireCheckpoint,
): PresentationSurfaceSnapshot<WireCheckpoint> {
  return {
    checkpoint,
    identity: {
      checkpointPayloadDigest: checkpoint.checkpointDigest,
      conversationId,
      surfaceEpoch: checkpoint.surfaceEpoch,
      surfaceId: checkpoint.surfaceId,
      surfaceRevision: checkpoint.surfaceRevision,
    },
  };
}

export interface ReactHostConversation {
  readonly conversationId: string;
  readonly disposed: boolean;
  readonly entrypointId: string;
  readonly registrationId: string;
  readonly threadId: string;
  readonly presentationTarget: PresentationTarget;
  dispatchAction(action: MeshClientAction): Promise<void>;
  openWorkspace(root: HTMLElement): Promise<void>;
  returnToChat(): Promise<void>;
  dispose(): Promise<void>;
}

class MountedReactHostConversation implements ReactHostConversation {
  readonly conversationId: string;
  readonly entrypointId: string;
  readonly registrationId: string;
  readonly threadId: string;
  readonly #config: ReactHostSdkConfig;
  readonly #coordinator: PresentationOwnershipCoordinator<
    WireCheckpoint,
    ReactStagedPresentation,
    ReactCommittedPresentation
  >;
  readonly #inlineHost: ReactPresentationHost;
  readonly #root: HTMLElement;
  readonly #onDispose: () => void;
  readonly #claimWorkspaceRoot: (root: HTMLElement) => () => void;
  readonly #workspaceHost: ReactPresentationHost;
  #actionAuthority: JsonObject;
  #checkpoint: WireCheckpoint;
  #disposePromise?: Promise<void>;
  #disposed = false;
  #releaseWorkspaceRoot: (() => void) | undefined;
  #runningAction: Promise<void> | undefined;

  constructor(input: {
    readonly config: ReactHostSdkConfig;
    readonly coordinator: PresentationOwnershipCoordinator<
      WireCheckpoint,
      ReactStagedPresentation,
      ReactCommittedPresentation
    >;
    readonly conversation: ReactHostGatewayConversation;
    readonly inlineHost: ReactPresentationHost;
    readonly onDispose: () => void;
    readonly root: HTMLElement;
    readonly claimWorkspaceRoot: (root: HTMLElement) => () => void;
    readonly releaseWorkspaceRoot?: () => void;
    readonly workspaceHost: ReactPresentationHost;
  }) {
    this.#config = input.config;
    this.#coordinator = input.coordinator;
    this.#inlineHost = input.inlineHost;
    this.#root = input.root;
    this.#onDispose = input.onDispose;
    this.#claimWorkspaceRoot = input.claimWorkspaceRoot;
    this.#workspaceHost = input.workspaceHost;
    this.#actionAuthority = input.conversation.actionAuthority;
    this.#checkpoint = input.conversation.checkpoint;
    this.#releaseWorkspaceRoot = input.releaseWorkspaceRoot;
    this.conversationId = input.conversation.conversationId;
    this.entrypointId = input.conversation.entrypointId;
    this.registrationId = input.conversation.registrationId;
    this.threadId = input.conversation.threadId;
  }

  get disposed(): boolean {
    return this.#disposed;
  }

  get presentationTarget(): PresentationTarget {
    const active = this.#coordinator.active;
    if (active === undefined) throw new Error('presentation ownership is unavailable');
    return active.target;
  }

  dispatchAction(action: MeshClientAction): Promise<void> {
    if (this.#disposed || this.#disposePromise !== undefined) {
      return Promise.reject(new Error('host conversation is disposed'));
    }
    if (this.#runningAction !== undefined) {
      return Promise.reject(new Error('host conversation already has an action in flight'));
    }
    if (action.surfaceId !== this.#checkpoint.surfaceId) {
      return Promise.reject(new Error('action targets a stale Surface'));
    }
    const operation = (async () => {
      const auth = await this.#config.authProvider.getCredential({
        entrypointId: this.entrypointId,
        gatewayUrl: this.#config.gatewayUrl,
      });
      validateCredential(auth);
      const result = await this.#config.gateway.dispatchAction({
        action,
        actionAuthority: this.#actionAuthority,
        auth,
        conversationId: this.conversationId,
        gatewayUrl: this.#config.gatewayUrl,
      });
      if (result.checkpoint !== undefined) {
        const checkpoint = await validateWireCheckpoint(result.checkpoint);
        const expected = this.#activeToken();
        await this.#coordinator.replaceActive({
          checkpointValidated: true,
          expected,
          snapshot: presentationSnapshot(this.conversationId, checkpoint),
        });
        this.#checkpoint = checkpoint;
      }
      this.#actionAuthority = result.actionAuthority;
    })();
    this.#runningAction = operation;
    return operation.finally(() => {
      if (this.#runningAction === operation) this.#runningAction = undefined;
    });
  }

  dispatchPresentationAction(target: PresentationTarget, action: MeshClientAction): Promise<void> {
    if (this.#disposed || this.#coordinator.active?.target !== target) return Promise.resolve();
    return this.dispatchAction(action);
  }

  async openWorkspace(root: HTMLElement): Promise<void> {
    this.#assertTransferAllowed();
    let attachedHere = false;
    if (this.#workspaceHost.attachedRoot === undefined) {
      this.#releaseWorkspaceRoot = this.#claimWorkspaceRoot(root);
      try {
        this.#workspaceHost.attach(root);
        attachedHere = true;
      } catch (error) {
        this.#releaseWorkspaceRoot();
        this.#releaseWorkspaceRoot = undefined;
        throw error;
      }
    } else if (this.#workspaceHost.attachedRoot !== root) {
      throw new Error('workspace presentation host is attached to another root');
    }
    try {
      await this.#coordinator.transfer({
        expected: this.#activeToken(),
        snapshot: presentationSnapshot(this.conversationId, this.#checkpoint),
        target: 'workspace',
      });
    } catch (error) {
      if (attachedHere && !this.#workspaceHost.hasCommittedPresentation) {
        this.#workspaceHost.detachIfEmpty();
        this.#releaseWorkspaceRoot?.();
        this.#releaseWorkspaceRoot = undefined;
      }
      throw error;
    }
  }

  async returnToChat(): Promise<void> {
    this.#assertTransferAllowed();
    await this.#coordinator.transfer({
      expected: this.#activeToken(),
      snapshot: presentationSnapshot(this.conversationId, this.#checkpoint),
      target: 'inline',
    });
  }

  async dispose(): Promise<void> {
    if (this.#disposed) return;
    if (this.#disposePromise !== undefined) return this.#disposePromise;
    this.#disposePromise = this.#disposeAfterAction();
    return this.#disposePromise;
  }

  async #disposeAfterAction(): Promise<void> {
    try {
      await this.#runningAction;
    } catch {
      // The Action caller still receives its failure; disposal must nevertheless release ownership.
    }
    await this.#dispose();
  }

  async #dispose(): Promise<void> {
    let closeError: unknown;
    try {
      if (this.#config.gateway.closeConversation !== undefined) {
        const auth = await this.#config.authProvider.getCredential({
          entrypointId: this.entrypointId,
          gatewayUrl: this.#config.gatewayUrl,
        });
        validateCredential(auth);
        await this.#config.gateway.closeConversation({
          auth,
          conversationId: this.conversationId,
          gatewayUrl: this.#config.gatewayUrl,
        });
      }
    } catch (error) {
      closeError = error;
    } finally {
      await this.#coordinator.dispose();
      this.#root.replaceChildren();
      this.#workspaceHost.attachedRoot?.replaceChildren();
      this.#inlineHost.detachIfEmpty();
      this.#workspaceHost.detachIfEmpty();
      this.#releaseWorkspaceRoot?.();
      this.#releaseWorkspaceRoot = undefined;
      this.#disposed = true;
      this.#onDispose();
    }
    if (closeError !== undefined) {
      throw closeError instanceof Error ? closeError : new Error('gateway close failed');
    }
  }

  #activeToken(): PresentationOwnershipToken {
    const active = this.#coordinator.active;
    if (active === undefined) throw new Error('presentation ownership is unavailable');
    return active;
  }

  #assertTransferAllowed(): void {
    if (this.#disposed || this.#disposePromise !== undefined) {
      throw new Error('host conversation is disposed');
    }
    if (this.#runningAction) throw new Error('host conversation has an action in flight');
  }
}

export class ReactHostSdk {
  readonly #config: ReactHostSdkConfig;
  readonly #presentationPlacementStore: PresentationPlacementStore | undefined;
  #locale: ReactHostLocale;
  #themeProfileId: string;
  #timeZone: string;
  readonly #mountedRoots = new WeakSet<HTMLElement>();

  private constructor(config: ReactHostSdkConfig) {
    this.#config = config;
    this.#presentationPlacementStore = config.presentationPlacementStore;
    this.#locale = config.locale;
    this.#themeProfileId = config.themeProfileId;
    this.#timeZone = config.timeZone;
  }

  static async create(config: ReactHostSdkConfig): Promise<ReactHostSdk> {
    validateConfig(config);
    if (config.themeProfiles.length === 0 || config.localizationProfiles.length === 0) {
      throw new Error('host presentation profiles are empty');
    }
    await Promise.all(config.themeProfiles.map(validateThemeContract));
    await Promise.all(config.localizationProfiles.map(validateLocalizationContract));
    const selectedTheme = config.themeProfiles.find(
      (candidate) => candidate.payload.profileId === config.themeProfileId,
    );
    const selectedLocalization = config.localizationProfiles.find((candidate) =>
      candidate.payload.supportedLocales.includes(config.locale),
    );
    if (
      selectedTheme === undefined ||
      selectedLocalization?.payload.allowedTimeZones.includes(config.timeZone) !== true
    ) {
      throw new Error('initial host presentation hints are unsupported');
    }
    return new ReactHostSdk(config);
  }

  setPresentationHints(input: {
    readonly locale: ReactHostLocale;
    readonly themeProfileId: string;
    readonly timeZone: string;
  }): void {
    const theme = this.#config.themeProfiles.find(
      (candidate) => candidate.payload.profileId === input.themeProfileId,
    );
    const localization = this.#config.localizationProfiles.find(
      (candidate) =>
        candidate.payload.supportedLocales.includes(input.locale) &&
        candidate.payload.allowedTimeZones.includes(input.timeZone),
    );
    if (theme === undefined || localization === undefined) {
      throw new Error('host presentation hints are unsupported');
    }
    this.#locale = input.locale;
    this.#themeProfileId = input.themeProfileId;
    this.#timeZone = input.timeZone;
  }

  /**
   * Opens a message-first conversation without mounting a fixed page Surface.
   *
   * The returned store is the only API a Chatbox shell needs. Authentication and the Gateway
   * remain captured here, so replacing the visual shell cannot bypass history cursors, request
   * identity, cancellation or Action authority.
   */
  async openConversationStore(
    request: ReactHostOpenRequest,
    options: { readonly createId?: ReactConversationStoreOptions['createId'] } = {},
  ): Promise<ReactConversationStore> {
    nonEmpty(request.entrypointId, 'entrypointId');
    if (!isConversationGateway(this.#config.gateway)) {
      throw new Error('CONVERSATION_GATEWAY_UNSUPPORTED');
    }
    const gateway = this.#config.gateway;
    const locale = request.locale ?? this.#locale;
    const themeProfileId = request.themeProfileId ?? this.#themeProfileId;
    const timeZone = request.timeZone ?? this.#timeZone;
    const requestedTheme = this.#config.themeProfiles.find(
      (candidate) => candidate.payload.profileId === themeProfileId,
    );
    const requestedLocalization = this.#config.localizationProfiles.find(
      (candidate) =>
        candidate.payload.supportedLocales.includes(locale) &&
        candidate.payload.allowedTimeZones.includes(timeZone),
    );
    if (requestedTheme === undefined || requestedLocalization === undefined) {
      throw new Error('host presentation hints are unsupported');
    }

    const credential = async (): Promise<ReactHostAuthCredential> => {
      const auth = await this.#config.authProvider.getCredential({
        entrypointId: request.entrypointId,
        gatewayUrl: this.#config.gatewayUrl,
      });
      validateCredential(auth);
      return auth;
    };
    const conversation = await gateway.openConversation({
      auth: await credential(),
      clientInstanceId: this.#config.clientInstanceId,
      enabledScenariosHint: this.#config.enabledScenarios,
      entrypointId: request.entrypointId,
      environmentHint: this.#config.environment,
      ...(request.existingThreadId === undefined
        ? {}
        : { existingThreadId: request.existingThreadId }),
      gatewayUrl: this.#config.gatewayUrl,
      localeHint: locale,
      origin: this.#config.origin,
      projectIdHint: this.#config.projectId,
      themeProfileIdHint: themeProfileId,
      timeZoneHint: timeZone,
    });
    if (conversation.entrypointId !== request.entrypointId) {
      throw new Error('gateway resolved a different entrypoint');
    }
    resolvePresentationContracts(
      conversation.resolvedPresentation,
      this.#config.themeProfiles,
      this.#config.localizationProfiles,
    );
    await validateWireCheckpoint(conversation.checkpoint);

    const transport: ReactConversationStoreTransport = {
      cancel: async (input) =>
        gateway.cancelConversationRun({
          auth: await credential(),
          clientInstanceId: this.#config.clientInstanceId,
          conversationId: conversation.conversationId,
          gatewayUrl: this.#config.gatewayUrl,
          ...input,
        }),
      close: async () => {
        if (gateway.closeConversation === undefined) return;
        await gateway.closeConversation({
          auth: await credential(),
          conversationId: conversation.conversationId,
          gatewayUrl: this.#config.gatewayUrl,
        });
      },
      dispatchAction: async ({ action, actionAuthority }) =>
        gateway.dispatchAction({
          action,
          actionAuthority,
          auth: await credential(),
          conversationId: conversation.conversationId,
          gatewayUrl: this.#config.gatewayUrl,
        }),
      send: async (input) =>
        gateway.sendMessage({
          auth: await credential(),
          clientInstanceId: this.#config.clientInstanceId,
          conversationId: conversation.conversationId,
          gatewayUrl: this.#config.gatewayUrl,
          ...input,
        }),
      subscribe: async (onEvent) =>
        gateway.subscribeConversationEvents({
          auth: await credential(),
          clientInstanceId: this.#config.clientInstanceId,
          conversationId: conversation.conversationId,
          gatewayUrl: this.#config.gatewayUrl,
          onEvent,
        }),
      sync: async (input) =>
        gateway.syncConversation({
          auth: await credential(),
          clientInstanceId: this.#config.clientInstanceId,
          conversationId: conversation.conversationId,
          gatewayUrl: this.#config.gatewayUrl,
          ...input,
        }),
    };
    try {
      return await ReactConversationStore.open({
        conversation,
        ...(options.createId === undefined ? {} : { createId: options.createId }),
        transport,
      });
    } catch (error) {
      await transport.close().catch(() => undefined);
      throw error;
    }
  }

  async mount(root: HTMLElement, request: ReactHostOpenRequest): Promise<ReactHostConversation> {
    nonEmpty(request.entrypointId, 'entrypointId');
    const locale = request.locale ?? this.#locale;
    const themeProfileId = request.themeProfileId ?? this.#themeProfileId;
    const timeZone = request.timeZone ?? this.#timeZone;
    const releaseInlineRoot = this.#claimRoot(root);
    let coordinator:
      | PresentationOwnershipCoordinator<
          WireCheckpoint,
          ReactStagedPresentation,
          ReactCommittedPresentation
        >
      | undefined;
    let inlineHost: ReactPresentationHost | undefined;
    let workspaceHost: ReactPresentationHost | undefined;
    let releaseWorkspaceRoot: (() => void) | undefined;
    let openedAuth: ReactHostAuthCredential | undefined;
    let openedConversationId: string | undefined;
    try {
      const requestedTheme = this.#config.themeProfiles.find(
        (candidate) => candidate.payload.profileId === themeProfileId,
      );
      const requestedLocalization = this.#config.localizationProfiles.find(
        (candidate) =>
          candidate.payload.supportedLocales.includes(locale) &&
          candidate.payload.allowedTimeZones.includes(timeZone),
      );
      if (requestedTheme === undefined || requestedLocalization === undefined) {
        throw new Error('host presentation hints are unsupported');
      }
      const auth = await this.#config.authProvider.getCredential({
        entrypointId: request.entrypointId,
        gatewayUrl: this.#config.gatewayUrl,
      });
      validateCredential(auth);
      openedAuth = auth;
      const conversation = await this.#config.gateway.openConversation({
        auth,
        clientInstanceId: this.#config.clientInstanceId,
        enabledScenariosHint: this.#config.enabledScenarios,
        entrypointId: request.entrypointId,
        environmentHint: this.#config.environment,
        ...(request.existingThreadId === undefined
          ? {}
          : { existingThreadId: request.existingThreadId }),
        gatewayUrl: this.#config.gatewayUrl,
        localeHint: locale,
        origin: this.#config.origin,
        projectIdHint: this.#config.projectId,
        themeProfileIdHint: themeProfileId,
        timeZoneHint: timeZone,
      });
      openedConversationId = conversation.conversationId;
      if (conversation.entrypointId !== request.entrypointId) {
        throw new Error('gateway resolved a different entrypoint');
      }
      const profiles = resolvePresentationContracts(
        conversation.resolvedPresentation,
        this.#config.themeProfiles,
        this.#config.localizationProfiles,
      );
      const semanticTheme = {
        colorScheme: conversation.resolvedPresentation.colorScheme,
        density: conversation.resolvedPresentation.density,
        locale: conversation.resolvedPresentation.locale,
        tokens: profiles.theme.payload.tokens,
      };
      const checkpoint = await validateWireCheckpoint(conversation.checkpoint);
      const conversationRef: { current?: MountedReactHostConversation } = {};
      const focusState: ReactPresentationFocusState = { componentId: undefined };
      inlineHost = new ReactPresentationHost({
        actionListener: (action) => {
          if (conversationRef.current === undefined) {
            throw new Error('host conversation is not ready');
          }
          return conversationRef.current.dispatchPresentationAction('inline', action);
        },
        focusState,
        ...(this.#config.rendererCandidateBuilder === undefined
          ? {}
          : { rendererCandidateBuilder: this.#config.rendererCandidateBuilder }),
        root,
        semanticTheme,
        target: 'inline',
      });
      workspaceHost = new ReactPresentationHost({
        actionListener: (action) => {
          if (conversationRef.current === undefined) {
            throw new Error('host conversation is not ready');
          }
          return conversationRef.current.dispatchPresentationAction('workspace', action);
        },
        focusState,
        ...(this.#config.rendererCandidateBuilder === undefined
          ? {}
          : { rendererCandidateBuilder: this.#config.rendererCandidateBuilder }),
        semanticTheme,
        target: 'workspace',
      });
      if (request.workspaceRoot !== undefined) {
        releaseWorkspaceRoot = this.#claimRoot(request.workspaceRoot);
        workspaceHost.attach(request.workspaceRoot);
      }
      coordinator = new PresentationOwnershipCoordinator({
        hosts: { inline: inlineHost, workspace: workspaceHost },
        placementStore:
          this.#presentationPlacementStore ?? new InMemoryPresentationPlacementStore(),
      });
      await coordinator.recover({
        checkpointValidated: true,
        snapshot: presentationSnapshot(conversation.conversationId, checkpoint),
      });
      const mounted = new MountedReactHostConversation({
        config: this.#config,
        coordinator,
        conversation: { ...conversation, checkpoint },
        inlineHost,
        onDispose: releaseInlineRoot,
        root,
        claimWorkspaceRoot: (workspaceRoot) => this.#claimRoot(workspaceRoot),
        ...(releaseWorkspaceRoot === undefined ? {} : { releaseWorkspaceRoot }),
        workspaceHost,
      });
      conversationRef.current = mounted;
      return mounted;
    } catch (error) {
      try {
        await coordinator?.dispose();
      } catch {
        // The original mount failure remains authoritative.
      }
      root.replaceChildren();
      request.workspaceRoot?.replaceChildren();
      inlineHost?.detachIfEmpty();
      workspaceHost?.detachIfEmpty();
      releaseWorkspaceRoot?.();
      releaseInlineRoot();
      if (
        openedConversationId !== undefined &&
        openedAuth !== undefined &&
        this.#config.gateway.closeConversation !== undefined
      ) {
        try {
          await this.#config.gateway.closeConversation({
            auth: openedAuth,
            conversationId: openedConversationId,
            gatewayUrl: this.#config.gatewayUrl,
          });
        } catch {
          // Fallback remains available even when best-effort remote cleanup cannot complete.
        }
      }
      await this.#config.fallback.provider.open({
        entrypointId: request.entrypointId,
        reasonCode: error instanceof Error ? error.message : 'HOST_MOUNT_FAILED',
        registeredRouteId: this.#config.fallback.registeredRouteId,
        root,
      });
      throw error;
    }
  }

  #claimRoot(root: HTMLElement): () => void {
    if (this.#mountedRoots.has(root)) throw new Error('host root is already mounted');
    this.#mountedRoots.add(root);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.#mountedRoots.delete(root);
    };
  }
}
