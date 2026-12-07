/**
 * Private, content-addressed contracts shared only by the local Demo Host and Demo Gateway.
 * Keeping the payloads here prevents either process from inventing a digest independently.
 */
import { digestJson, parseJsonObject } from '@a2ui-mesh/contracts';

const themePayload = {
  colorSchemes: ['light', 'dark'] as const,
  densities: ['comfortable', 'compact'] as const,
  profileId: 'default',
  tokens: {
    accent: '#1677ff',
    borderRadius: 8,
    danger: '#ff4d4f',
    surface: '#ffffff',
    text: '#111111',
  },
};

const localizationPayload = {
  allowedTimeZones: ['Asia/Shanghai'],
  defaultLocale: 'zh-CN' as const,
  fallbackChains: {
    'en-US': ['en-US'] as const,
    'zh-CN': ['zh-CN', 'en-US'] as const,
  },
  profileId: 'bilingual',
  supportedLocales: ['zh-CN', 'en-US'] as const,
};

/** Returns fresh envelopes so callers cannot mutate the shared payload authority. */
export async function createDemoPresentationContracts() {
  return {
    localizations: [
      {
        payload: structuredClone(localizationPayload),
        payloadDigest: await digestJson(parseJsonObject(localizationPayload)),
        ref: 'urn:a2ui-mesh:demo:localization:bilingual',
      },
    ],
    themes: [
      {
        payload: structuredClone(themePayload),
        payloadDigest: await digestJson(parseJsonObject(themePayload)),
        ref: 'urn:a2ui-mesh:demo:theme:default',
      },
    ],
  } as const;
}
