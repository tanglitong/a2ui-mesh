import { digestJson, parseJsonObject } from '@a2ui-mesh/contracts';

import type {
  ReactHostLocalizationContract,
  ReactHostResolvedPresentation,
  ReactHostThemeContract,
} from './types.js';

function nonEmpty(value: string, label: string): void {
  if (value.trim().length === 0) throw new Error(`${label} is empty`);
}

export async function validateThemeContract(profile: ReactHostThemeContract): Promise<void> {
  nonEmpty(profile.ref, 'theme ref');
  nonEmpty(profile.payload.profileId, 'theme profileId');
  if (profile.payloadDigest !== (await digestJson(parseJsonObject(profile.payload)))) {
    throw new Error('theme profile digest mismatch');
  }
  if (profile.payload.colorSchemes.length === 0 || profile.payload.densities.length === 0) {
    throw new Error('theme profile capabilities are empty');
  }
}

export async function validateLocalizationContract(
  profile: ReactHostLocalizationContract,
): Promise<void> {
  nonEmpty(profile.ref, 'localization ref');
  nonEmpty(profile.payload.profileId, 'localization profileId');
  if (profile.payloadDigest !== (await digestJson(parseJsonObject(profile.payload)))) {
    throw new Error('localization profile digest mismatch');
  }
  if (!profile.payload.supportedLocales.includes(profile.payload.defaultLocale)) {
    throw new Error('localization default locale is unsupported');
  }
  for (const locale of profile.payload.supportedLocales) {
    const chain = profile.payload.fallbackChains[locale];
    if (chain === undefined || chain.length === 0) {
      throw new Error(`localization fallback chain is missing for ${locale}`);
    }
  }
}

export function resolvePresentationContracts(
  resolved: ReactHostResolvedPresentation,
  themes: readonly ReactHostThemeContract[],
  localizations: readonly ReactHostLocalizationContract[],
): {
  readonly localization: ReactHostLocalizationContract;
  readonly theme: ReactHostThemeContract;
} {
  const theme = themes.find(
    (candidate) => candidate.payloadDigest === resolved.themeProfilePayloadDigest,
  );
  const localization = localizations.find(
    (candidate) => candidate.payloadDigest === resolved.localizationProfilePayloadDigest,
  );
  if (theme === undefined || localization === undefined) {
    throw new Error('resolved presentation profile is not installed');
  }
  if (
    !theme.payload.colorSchemes.includes(resolved.colorScheme) ||
    !theme.payload.densities.includes(resolved.density) ||
    !localization.payload.supportedLocales.includes(resolved.locale) ||
    !localization.payload.allowedTimeZones.includes(resolved.timeZone)
  ) {
    throw new Error('resolved presentation profile exceeds installed capabilities');
  }
  return { localization, theme };
}
