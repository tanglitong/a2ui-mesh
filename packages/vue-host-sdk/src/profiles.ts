import { digestJson, parseJsonObject } from '@a2ui-mesh/contracts';

import type {
  VueHostLocalizationContract,
  VueHostResolvedPresentation,
  VueHostThemeContract,
} from './types.js';

function nonEmpty(value: string, label: string): void {
  if (value.trim().length === 0) throw new Error(`${label} is empty`);
}

function channel(value: string): number {
  const normalized = Number.parseInt(value, 16) / 255;
  return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
}

function luminance(color: string): number {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/iu.exec(color);
  if (match === null) throw new Error('theme colors must use canonical six-digit hex values');
  const red = match[1];
  const green = match[2];
  const blue = match[3];
  if (red === undefined || green === undefined || blue === undefined) {
    throw new Error('theme color channels are incomplete');
  }
  return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue);
}

function contrast(left: string, right: string): number {
  const leftLuminance = luminance(left);
  const rightLuminance = luminance(right);
  const lighter = Math.max(leftLuminance, rightLuminance);
  const darker = Math.min(leftLuminance, rightLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

function noDuplicates(values: readonly string[], label: string): void {
  if (new Set(values).size !== values.length) throw new Error(`${label} contains duplicates`);
}

function validateTimeZone(timeZone: string): void {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(0);
  } catch {
    throw new Error(`localization time zone is invalid: ${timeZone}`);
  }
}

export async function validateVueThemeContract(profile: VueHostThemeContract): Promise<void> {
  nonEmpty(profile.ref, 'theme ref');
  nonEmpty(profile.payload.profileId, 'theme profileId');
  if (profile.payloadDigest !== (await digestJson(parseJsonObject(profile.payload)))) {
    throw new Error('theme profile digest mismatch');
  }
  if (profile.payload.colorSchemes.length === 0 || profile.payload.densities.length === 0) {
    throw new Error('theme profile capabilities are empty');
  }
  noDuplicates(profile.payload.colorSchemes, 'theme colorSchemes');
  noDuplicates(profile.payload.densities, 'theme densities');
  if (
    profile.payload.contrastPolicy !== 'WCAG_2_2_AA' ||
    profile.payload.focusIndicatorPolicy !== 'always_visible_for_keyboard' ||
    profile.payload.reducedMotionPolicy !== 'honor_prefers_reduced_motion' ||
    profile.payload.rawCssFromPlanAllowed !== false
  ) {
    throw new Error('theme presentation policy is unsupported');
  }
  for (const color of [
    profile.payload.tokens.accent,
    profile.payload.tokens.danger,
    profile.payload.tokens.focus,
    profile.payload.tokens.surface,
    profile.payload.tokens.text,
  ]) {
    luminance(color);
  }
  if (contrast(profile.payload.tokens.text, profile.payload.tokens.surface) < 4.5) {
    throw new Error('theme text contrast does not meet WCAG 2.2 AA');
  }
  if (contrast(profile.payload.tokens.focus, profile.payload.tokens.surface) < 3) {
    throw new Error('theme focus indicator contrast does not meet WCAG 2.2 AA');
  }
  if (
    !Number.isInteger(profile.payload.tokens.borderRadius) ||
    profile.payload.tokens.borderRadius < 0 ||
    profile.payload.tokens.borderRadius > 32
  ) {
    throw new Error('theme border radius is invalid');
  }
}

export async function validateVueLocalizationContract(
  profile: VueHostLocalizationContract,
): Promise<void> {
  nonEmpty(profile.ref, 'localization ref');
  nonEmpty(profile.payload.profileId, 'localization profileId');
  if (profile.payloadDigest !== (await digestJson(parseJsonObject(profile.payload)))) {
    throw new Error('localization profile digest mismatch');
  }
  if (!profile.payload.supportedLocales.includes(profile.payload.defaultLocale)) {
    throw new Error('localization default locale is unsupported');
  }
  if (profile.payload.direction !== 'ltr') {
    throw new Error('localization direction is unsupported');
  }
  noDuplicates(profile.payload.supportedLocales, 'localization supportedLocales');
  noDuplicates(profile.payload.allowedTimeZones, 'localization allowedTimeZones');
  profile.payload.allowedTimeZones.forEach(validateTimeZone);
  for (const locale of profile.payload.supportedLocales) {
    const chain = profile.payload.fallbackChains[locale];
    if (chain === undefined || chain.length === 0) {
      throw new Error(`localization fallback chain is missing for ${locale}`);
    }
    noDuplicates(chain, `localization fallback chain for ${locale}`);
    if (
      chain[0] !== locale ||
      chain.some((candidate) => !profile.payload.supportedLocales.includes(candidate))
    ) {
      throw new Error(`localization fallback chain is invalid for ${locale}`);
    }
  }
}

export function resolveVuePresentationContracts(
  resolved: VueHostResolvedPresentation,
  themes: readonly VueHostThemeContract[],
  localizations: readonly VueHostLocalizationContract[],
): {
  readonly localization: VueHostLocalizationContract;
  readonly theme: VueHostThemeContract;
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
