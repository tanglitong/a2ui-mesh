import { parseJsonObject, validateWireCheckpoint, type JsonObject } from '@a2ui-mesh/contracts';

import type {
  ReactHostGatewayActionResult,
  ReactHostGatewayConversation,
  ReactHostGatewayOpenRequest,
  ReactHostGatewayPort,
  ReactHostResolvedPresentation,
} from './types.js';

type HostFetch = (url: string, init: RequestInit) => Promise<Response>;

function requiredString(object: JsonObject, key: string): string {
  const value = object[key];
  if (typeof value !== 'string' || value.length === 0) throw new Error(`${key} is missing`);
  return value;
}

function parsePresentation(value: unknown): ReactHostResolvedPresentation {
  const object = parseJsonObject(value);
  const locale = requiredString(object, 'locale');
  const colorScheme = requiredString(object, 'colorScheme');
  const density = requiredString(object, 'density');
  if (locale !== 'en-US' && locale !== 'zh-CN') throw new Error('resolved locale is unsupported');
  if (colorScheme !== 'dark' && colorScheme !== 'light') {
    throw new Error('resolved color scheme is unsupported');
  }
  if (density !== 'comfortable' && density !== 'compact') {
    throw new Error('resolved density is unsupported');
  }
  return {
    colorScheme,
    density,
    locale,
    localizationProfilePayloadDigest: requiredString(object, 'localizationProfilePayloadDigest'),
    themeProfilePayloadDigest: requiredString(object, 'themeProfilePayloadDigest'),
    timeZone: requiredString(object, 'timeZone'),
  };
}

async function request(fetch: HostFetch, url: string, init: RequestInit): Promise<JsonObject> {
  const response = await fetch(url, init);
  const responseText = await response.text();
  const body: unknown = responseText.trim().length === 0 ? {} : JSON.parse(responseText);
  if (!response.ok) {
    const error = parseJsonObject(body);
    throw new Error(
      typeof error['reasonCode'] === 'string' ? error['reasonCode'] : 'HOST_GATEWAY_ERROR',
    );
  }
  return parseJsonObject(body);
}

export function createHttpHostGateway(fetch: HostFetch = globalThis.fetch): ReactHostGatewayPort {
  return {
    async closeConversation(input): Promise<void> {
      await request(
        fetch,
        `${input.gatewayUrl}/v1/conversations/${encodeURIComponent(input.conversationId)}`,
        {
          credentials: input.auth.credentials,
          headers: { ...input.auth.headers },
          method: 'DELETE',
        },
      );
    },
    async openConversation(
      input: ReactHostGatewayOpenRequest,
    ): Promise<ReactHostGatewayConversation> {
      const body = await request(fetch, `${input.gatewayUrl}/v1/conversations`, {
        body: JSON.stringify({
          clientInstanceId: input.clientInstanceId,
          enabledScenariosHint: input.enabledScenariosHint,
          entrypointId: input.entrypointId,
          environmentHint: input.environmentHint,
          existingThreadId: input.existingThreadId,
          localeHint: input.localeHint,
          origin: input.origin,
          projectIdHint: input.projectIdHint,
          themeProfileIdHint: input.themeProfileIdHint,
          timeZoneHint: input.timeZoneHint,
        }),
        credentials: input.auth.credentials,
        headers: { 'content-type': 'application/json', ...input.auth.headers },
        method: 'POST',
      });
      return {
        actionAuthority: parseJsonObject(body['actionAuthority']),
        checkpoint: await validateWireCheckpoint(body['checkpoint']),
        conversationId: requiredString(body, 'conversationId'),
        entrypointId: requiredString(body, 'entrypointId'),
        registrationId: requiredString(body, 'registrationId'),
        resolvedPresentation: parsePresentation(body['resolvedPresentation']),
        threadId: requiredString(body, 'threadId'),
      };
    },
    async dispatchAction(input): Promise<ReactHostGatewayActionResult> {
      const body = await request(
        fetch,
        `${input.gatewayUrl}/v1/conversations/${encodeURIComponent(input.conversationId)}/actions`,
        {
          body: JSON.stringify({ action: input.action, actionAuthority: input.actionAuthority }),
          credentials: input.auth.credentials,
          headers: { 'content-type': 'application/json', ...input.auth.headers },
          method: 'POST',
        },
      );
      return {
        actionAuthority: parseJsonObject(body['actionAuthority']),
        ...(body['checkpoint'] === undefined
          ? {}
          : { checkpoint: await validateWireCheckpoint(body['checkpoint']) }),
      };
    },
  };
}
