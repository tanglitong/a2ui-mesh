import type { JsonObject } from '@a2ui-mesh/contracts';
import type { GenerativeCatalogAuthority } from '@a2ui-mesh/generative-ui-core';
import {
  buildGenerativeCatalogPrompt,
  buildGenerativeCatalogPromptProjection,
  buildGenerativeCatalogValidatorProfile,
  generativeCatalogSourceIdentity,
  MESH_GENERATIVE_G3_CATALOG_ID,
} from '@a2ui-mesh/react-antd';

/** Semantic-only Catalog authority shared by Provider projection and Compiler validation. */
export function demoGenerativeCatalogAuthority(): GenerativeCatalogAuthority {
  const schemas = buildGenerativeCatalogValidatorProfile();
  const promptEntries = buildGenerativeCatalogPrompt();
  return {
    catalogId: MESH_GENERATIVE_G3_CATALOG_ID,
    sourceIdentity: generativeCatalogSourceIdentity,
    capabilities: promptEntries.map(({ capabilityId, childMode }) => ({ capabilityId, childMode })),
    validateProps(capabilityId, props) {
      const result = schemas.get(capabilityId)?.safeParse(props);
      if (result?.success !== true) {
        if (process.env['NODE_ENV'] !== 'test') {
          process.stderr.write(
            `${JSON.stringify({
              capabilityId,
              event: 'dynamic_catalog_props_rejected',
              issues:
                result === undefined
                  ? [{ code: 'CATALOG_CAPABILITY_SCHEMA_MISSING', path: [] }]
                  : result.error.issues.map((issue) => ({ code: issue.code, path: issue.path })),
            })}\n`,
          );
        }
        throw new Error('DEMO_GENERATIVE_CATALOG_PROPS_INVALID');
      }
    },
  };
}

/** Provider gets semantic hints only, never renderer-native implementations or props. */
export function demoCatalogPromptProjection(): JsonObject {
  return buildGenerativeCatalogPromptProjection();
}
