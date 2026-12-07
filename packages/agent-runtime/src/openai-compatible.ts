import {
  canonicalizeJson,
  digestJson,
  parseArtifactIdentity,
  parseJsonObject,
  parseJsonValue,
  sha256Hex,
  type JsonObject,
  type JsonValue,
} from '@a2ui-mesh/contracts';

import { createEnvelope, jsonByteLength } from './artifacts.js';
import { serializeProviderPayload } from './deterministic.js';
import type {
  AuthorizedProviderRequest,
  ModelEgressReceipt,
  ModelEgressTransport,
  ModelOutputKind,
  ProviderTransportResult,
} from './types.js';

export interface OpenAICompatibleTransportProfile {
  readonly agentExecutionProfilePayloadDigest: string;
  readonly baseUrlRef: string;
  readonly credentialRef: string;
  readonly endpointFlavor: 'chat_completions' | 'responses';
  readonly maxResponseBytes: number;
  readonly maxOutputTokens?: number;
  readonly thinkingMode?: 'disabled' | 'enabled';
  readonly toolChoice?: 'auto' | 'required_first_step';
  readonly timeoutMs: number;
}

export interface ProviderEndpointResolver {
  resolve(baseUrlRef: string): Promise<string>;
}

export interface ProviderCredentialResolver {
  resolve(credentialRef: string): Promise<string>;
}

export interface OpenAICompatibleTransportOptions {
  readonly credentials: ProviderCredentialResolver;
  readonly endpoints: ProviderEndpointResolver;
  readonly fetch?: typeof fetch;
  readonly now?: () => Date;
  readonly profile: OpenAICompatibleTransportProfile;
}

interface ParsedProviderCandidate {
  readonly content: JsonValue;
  readonly outputKind: ModelOutputKind;
}

function object(value: JsonValue | undefined, path: string): JsonObject {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${path} must be an object`);
  }
  return value;
}

function text(value: JsonValue | undefined, path: string): string {
  if (typeof value !== 'string') throw new Error(`${path} must be text`);
  return value;
}

function providerToolIdentity(
  functionName: string,
  allowedReadTools: readonly JsonValue[],
): { readonly toolId: string; readonly toolVersion: string } {
  for (const raw of allowedReadTools) {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const providerName = raw['providerName'] ?? raw['name'] ?? raw['toolId'];
    if (
      providerName === functionName &&
      typeof raw['toolId'] === 'string' &&
      typeof raw['toolVersion'] === 'string'
    ) {
      return { toolId: raw['toolId'], toolVersion: raw['toolVersion'] };
    }
  }
  const separator = functionName.lastIndexOf('@');
  return separator <= 0
    ? { toolId: functionName, toolVersion: '1' }
    : {
        toolId: functionName.slice(0, separator),
        toolVersion: functionName.slice(separator + 1),
      };
}

function parseToolCall(
  name: JsonValue | undefined,
  rawArguments: JsonValue | undefined,
  allowedReadTools: readonly JsonValue[],
): ParsedProviderCandidate {
  const functionName = text(name, '$response/tool/name');
  const argumentsValue =
    typeof rawArguments === 'string' ? (JSON.parse(rawArguments) as unknown) : rawArguments;
  const argumentsObject = parseJsonObject(argumentsValue, '$response/tool/arguments');
  const identity = providerToolIdentity(functionName, allowedReadTools);
  return {
    content: { arguments: argumentsObject, ...identity },
    outputKind: 'tool_candidate',
  };
}

function parseTextCandidate(content: string, hasOutputSchema: boolean): ParsedProviderCandidate {
  if (!hasOutputSchema) return { content, outputKind: 'text' };
  const parsed = parseJsonValue(JSON.parse(content), '$response/content');
  if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const outputKind = parsed['outputKind'];
    if (
      (outputKind === 'structured_candidate' ||
        outputKind === 'tool_candidate' ||
        outputKind === 'interrupt_candidate') &&
      Object.hasOwn(parsed, 'content')
    ) {
      return { content: parseJsonValue(parsed['content']), outputKind };
    }
  }
  return { content: parsed, outputKind: 'structured_candidate' };
}

function parseChatCompletion(
  response: JsonObject,
  allowedReadTools: readonly JsonValue[],
  hasOutputSchema: boolean,
): ParsedProviderCandidate {
  const choices = response['choices'];
  if (!Array.isArray(choices) || choices.length !== 1) throw new Error('one choice required');
  const message = object(object(choices[0], '$response/choices/0')['message'], '$response/message');
  const toolCalls = message['tool_calls'];
  if (Array.isArray(toolCalls) && toolCalls.length === 1) {
    const functionCall = object(
      object(toolCalls[0], '$response/tool_calls/0')['function'],
      '$response/tool/function',
    );
    return parseToolCall(functionCall['name'], functionCall['arguments'], allowedReadTools);
  }
  return parseTextCandidate(text(message['content'], '$response/message/content'), hasOutputSchema);
}

function parseResponsesApi(
  response: JsonObject,
  allowedReadTools: readonly JsonValue[],
  hasOutputSchema: boolean,
): ParsedProviderCandidate {
  const output = response['output'];
  if (!Array.isArray(output) || output.length !== 1) throw new Error('one output required');
  const item = object(output[0], '$response/output/0');
  if (item['type'] === 'function_call') {
    return parseToolCall(item['name'], item['arguments'], allowedReadTools);
  }
  const content = item['content'];
  if (!Array.isArray(content) || content.length !== 1) throw new Error('one content item required');
  const contentItem = object(content[0], '$response/output/0/content/0');
  return parseTextCandidate(text(contentItem['text'], '$response/output/text'), hasOutputSchema);
}

function endpointUrl(baseUrl: string, flavor: OpenAICompatibleTransportProfile['endpointFlavor']) {
  const parsed = new URL(baseUrl);
  if (
    parsed.protocol !== 'https:' &&
    parsed.hostname !== '127.0.0.1' &&
    parsed.hostname !== 'localhost'
  ) {
    throw new Error('provider endpoint must use https');
  }
  if (parsed.username.length > 0 || parsed.password.length > 0) {
    throw new Error('provider endpoint cannot contain credentials');
  }
  const basePath = parsed.pathname.endsWith('/') ? parsed.pathname : `${parsed.pathname}/`;
  parsed.pathname = `${basePath}${flavor === 'chat_completions' ? 'chat/completions' : 'responses'}`;
  return parsed.toString();
}

function providerMessage(raw: JsonValue): JsonObject {
  const message = object(raw, '$modelInput/messages');
  const role = text(message['role'], '$modelInput/messages/role');
  const content = message['content'];
  const serialized =
    typeof content === 'string' ? content : canonicalizeJson(parseJsonValue(content));
  // Mesh executes and records Tool calls outside the Provider conversation. Sending a bare
  // OpenAI `tool` role without the Provider's ephemeral tool_call_id is invalid, so the exact
  // authorized projection is reintroduced as user context for the next bounded model step.
  if (role === 'tool') {
    return { role: 'user', content: `Authorized READ tool result:\n${serialized}` };
  }
  return {
    role,
    content: serialized,
  };
}

function providerTool(raw: JsonValue, flavor: OpenAICompatibleTransportProfile['endpointFlavor']) {
  const definition = object(raw, '$modelInput/allowedReadTools');
  const functionDefinition = object(
    definition['function'],
    '$modelInput/allowedReadTools/function',
  );
  const name = text(functionDefinition['name'], '$modelInput/allowedReadTools/function/name');
  const description = text(
    functionDefinition['description'],
    '$modelInput/allowedReadTools/function/description',
  );
  const parameters = object(
    functionDefinition['parameters'],
    '$modelInput/allowedReadTools/function/parameters',
  );
  return flavor === 'chat_completions'
    ? { type: 'function', function: { name, description, parameters } }
    : { type: 'function', name, description, parameters };
}

function requestPayload(
  request: AuthorizedProviderRequest,
  profile: OpenAICompatibleTransportProfile,
): JsonObject {
  const flavor = profile.endpointFlavor;
  const portable = serializeProviderPayload(request);
  const outputSchema = request.modelInput.payload.outputSchema;
  const schemaInstruction =
    outputSchema === undefined
      ? ''
      : [
          '',
          'Return exactly one JSON object that validates against this JSON Schema.',
          'Do not add properties that the schema does not allow.',
          canonicalizeJson(outputSchema),
        ].join('\n');
  const messages: JsonValue[] = [
    {
      role: 'system',
      content: `${request.trustedPrompt.payload.systemInstructions.join('\n')}${schemaInstruction}`,
    },
    ...request.modelInput.payload.messages.map(providerMessage),
  ];
  const tools = request.modelInput.payload.allowedReadTools.map((tool) =>
    providerTool(tool, flavor),
  );
  const hasAuthorizedToolResult = request.modelInput.payload.messages.some(
    (message) => object(message, '$modelInput/messages')['role'] === 'tool',
  );
  const toolChoice =
    tools.length === 0 || profile.toolChoice !== 'required_first_step'
      ? undefined
      : hasAuthorizedToolResult
        ? 'none'
        : 'required';
  return flavor === 'chat_completions'
    ? {
        model: request.profile.payload.modelId,
        ...(profile.maxOutputTokens === undefined ? {} : { max_tokens: profile.maxOutputTokens }),
        messages,
        purpose: portable['purpose'] ?? null,
        ...(profile.thinkingMode === undefined ? {} : { thinking: { type: profile.thinkingMode } }),
        ...(tools.length === 0 ? {} : { tools }),
        ...(toolChoice === undefined ? {} : { tool_choice: toolChoice }),
        ...(outputSchema === undefined ? {} : { response_format: { type: 'json_object' } }),
      }
    : {
        model: request.profile.payload.modelId,
        ...(profile.maxOutputTokens === undefined
          ? {}
          : { max_output_tokens: profile.maxOutputTokens }),
        input: messages,
        purpose: portable['purpose'] ?? null,
        ...(tools.length === 0 ? {} : { tools }),
        ...(toolChoice === undefined ? {} : { tool_choice: toolChoice }),
        ...(outputSchema === undefined ? {} : { text: { format: { type: 'json_object' } } }),
      };
}

export class OpenAICompatibleModelEgressTransport implements ModelEgressTransport {
  readonly #credentials: ProviderCredentialResolver;
  readonly #endpoints: ProviderEndpointResolver;
  readonly #fetch: typeof fetch;
  readonly #now: () => Date;
  readonly #profile: OpenAICompatibleTransportProfile;

  constructor(options: OpenAICompatibleTransportOptions) {
    this.#credentials = options.credentials;
    this.#endpoints = options.endpoints;
    this.#fetch = options.fetch ?? globalThis.fetch;
    this.#now = options.now ?? (() => new Date());
    this.#profile = options.profile;
  }

  async execute(request: AuthorizedProviderRequest): Promise<ProviderTransportResult> {
    parseArtifactIdentity(
      { ref: request.profile.ref, payloadDigest: request.profile.payloadDigest },
      '$profile',
    );
    const payload = requestPayload(request, this.#profile);
    const providerRequestDigest = await digestJson(payload);
    const receipt = (outcome: 'accepted' | 'failed' | 'rejected') =>
      this.#receipt(request, providerRequestDigest, jsonByteLength(payload), outcome);
    if (request.profile.payloadDigest !== this.#profile.agentExecutionProfilePayloadDigest) {
      return {
        egressReceipt: await receipt('rejected'),
        outcome: 'transport_error',
        providerRequestDigest,
      };
    }
    const controller = new AbortController();
    const abortFromCaller = () => controller.abort(request.abortSignal.reason);
    request.abortSignal.addEventListener('abort', abortFromCaller, { once: true });
    if (request.abortSignal.aborted) abortFromCaller();
    const timeout = setTimeout(
      () => {
        controller.abort();
      },
      Math.min(this.#profile.timeoutMs, request.profile.payload.timeoutMs),
    );
    try {
      const baseUrl = await this.#endpoints.resolve(this.#profile.baseUrlRef);
      const credential = await this.#credentials.resolve(this.#profile.credentialRef);
      const response = await this.#fetch(endpointUrl(baseUrl, this.#profile.endpointFlavor), {
        body: JSON.stringify(payload),
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${credential}`,
          'Content-Type': 'application/json',
        },
        method: 'POST',
        signal: controller.signal,
      });
      if (!response.ok) {
        return {
          egressReceipt: await receipt('failed'),
          outcome: 'provider_error',
          providerRequestDigest,
        };
      }
      const responseText = await response.text();
      if (new TextEncoder().encode(responseText).byteLength > this.#profile.maxResponseBytes) {
        return {
          egressReceipt: await receipt('failed'),
          outcome: 'provider_error',
          providerRequestDigest,
        };
      }
      const responseValue = parseJsonObject(JSON.parse(responseText), '$response');
      const candidate =
        this.#profile.endpointFlavor === 'chat_completions'
          ? parseChatCompletion(
              responseValue,
              request.modelInput.payload.allowedReadTools,
              request.modelInput.payload.outputSchema !== undefined,
            )
          : parseResponsesApi(
              responseValue,
              request.modelInput.payload.allowedReadTools,
              request.modelInput.payload.outputSchema !== undefined,
            );
      return {
        candidate,
        chunks: [new TextEncoder().encode(responseText)],
        egressReceipt: await receipt('accepted'),
        outcome: 'completed',
        providerRequestDigest,
        providerResponseDigest: await sha256Hex(responseText),
      };
    } catch {
      return {
        egressReceipt: await receipt('failed'),
        outcome: request.abortSignal.aborted ? 'cancelled' : 'transport_error',
        providerRequestDigest,
      };
    } finally {
      clearTimeout(timeout);
      request.abortSignal.removeEventListener('abort', abortFromCaller);
    }
  }

  async #receipt(
    request: AuthorizedProviderRequest,
    providerRequestDigest: string,
    requestBytes: number,
    outcome: 'accepted' | 'failed' | 'rejected',
  ): Promise<ModelEgressReceipt> {
    return createEnvelope('model-egress-receipt', {
      agentExecutionProfilePayloadDigest: request.profile.payloadDigest,
      attemptId: request.routing.attemptId,
      classificationCounts: request.routing.classificationCounts,
      egressAuthorizationId: request.routing.egressAuthorizationId,
      executionRegion: request.profile.payload.executionRegion,
      modelDataPolicyPayloadDigest: request.modelInput.payload.modelDataPolicyPayloadDigest,
      modelInputPayloadDigest: request.modelInput.payloadDigest,
      occurredAt: this.#now().toISOString(),
      outcome,
      partitionDigest: request.routing.partitionDigest,
      platformRunId: request.routing.platformRunId,
      providerRequestDigest,
      requestBytes,
      resolvedModelId: request.profile.payload.modelId,
      resolvedProviderId: request.profile.payload.providerId,
      sourceProjectionPayloadDigests: request.modelInput.payload.sourceProjectionPayloadDigests,
    });
  }
}
