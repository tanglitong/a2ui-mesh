/**
 * Installs the private Demo's content-addressed theme and localization profiles in the Host.
 * These presentation contracts contain no business routing, Provider credentials or API code.
 */
import { createDemoPresentationContracts as createSharedDemoPresentationContracts } from '@a2ui-mesh/demo-contracts';
import type {
  ReactHostLocalizationContract,
  ReactHostThemeContract,
} from '@a2ui-mesh/react-host-sdk';

/** Returns fresh, content-addressed profiles shared with the Demo Gateway. */
export async function createDemoPresentationContracts(): Promise<{
  readonly localizations: readonly ReactHostLocalizationContract[];
  readonly themes: readonly ReactHostThemeContract[];
}> {
  return createSharedDemoPresentationContracts();
}
