import {
  OpenAICompatibleModelEgressTransport,
  type RegisteredAgentExecutionProfile,
} from '@a2ui-mesh/agent-runtime';

import type { DemoGatewayConfig } from './config.js';

const baseUrlRef = 'endpoint://demo/providers/openai-compatible';
const credentialRef = 'secret://demo/providers/openai-compatible/api-key';

/** Creates the server-only Direct Provider transport. No credential escapes this closure. */
export function createOpenAiCompatibleTransport(
  config: DemoGatewayConfig,
  profile: RegisteredAgentExecutionProfile,
): OpenAICompatibleModelEgressTransport {
  const provider = config.provider;
  if (provider === undefined) throw new Error('DYNAMIC_MODEL_UNAVAILABLE');
  return new OpenAICompatibleModelEgressTransport({
    credentials: {
      resolve(reference) {
        if (reference !== credentialRef) return Promise.reject(new Error('CREDENTIAL_REF_UNKNOWN'));
        return Promise.resolve(provider.apiKey);
      },
    },
    endpoints: {
      resolve(reference) {
        if (reference !== baseUrlRef) return Promise.reject(new Error('ENDPOINT_REF_UNKNOWN'));
        return Promise.resolve(provider.baseUrl);
      },
    },
    profile: {
      agentExecutionProfilePayloadDigest: profile.payloadDigest,
      baseUrlRef,
      credentialRef,
      endpointFlavor: 'chat_completions',
      // Reasoning-capable OpenAI-compatible models account hidden reasoning tokens inside this
      // limit. A 2K ceiling can therefore produce an empty public JSON candidate even though the
      // Provider completed successfully. 6K keeps the bounded Demo plan practical.
      maxOutputTokens: 6_144,
      maxResponseBytes: 256 * 1024,
      // Mesh deliberately does not retain Provider-private chains of thought. DeepSeek requires
      // reasoning_content to be replayed after a thinking-mode Tool call, so this Demo uses its
      // documented non-thinking mode for the bounded Decision -> Tool -> Decision loop.
      thinkingMode: 'disabled',
      // The Decision router runs without tools. Once it delegates to one registered READ Tool,
      // the first Tool-loop step must produce a real Provider Tool Call; after the authorized
      // result is appended, tool_choice becomes none so the model can return the final decision.
      toolChoice: 'required_first_step',
      timeoutMs: 30_000,
    },
  });
}
