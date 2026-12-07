import { describe, expect, it } from 'vitest';
import type { z } from 'zod';

import { generativeSemanticCatalogV2Authority } from '@a2ui-mesh/contracts';

import {
  activeSemanticComponentOrder,
  resolveActiveSemanticComponentOrder,
  semanticComponentApis,
} from './semantic-component-apis.js';

function objectShape(
  api: (typeof semanticComponentApis)[keyof typeof semanticComponentApis],
): Record<string, z.ZodTypeAny> {
  return (api.schema as z.AnyZodObject).shape as Record<string, z.ZodTypeAny>;
}

describe('semantic Catalog single source', () => {
  it('keeps authority order, schema fields and required fields in exact parity', () => {
    const definitions = [
      ...generativeSemanticCatalogV2Authority.payload.components,
      ...(generativeSemanticCatalogV2Authority.payload.plannedComponentsActivated
        ? generativeSemanticCatalogV2Authority.payload.plannedComponents
        : []),
    ];
    expect(activeSemanticComponentOrder).toEqual(
      definitions.map(({ capabilityId }) => capabilityId),
    );
    expect(Object.keys(semanticComponentApis)).toEqual(activeSemanticComponentOrder);

    for (const definition of definitions) {
      const api =
        semanticComponentApis[definition.capabilityId as keyof typeof semanticComponentApis];
      expect(api?.name).toBe(definition.capabilityId);
      const shape = objectShape(api);
      expect(Object.keys(shape)).toEqual(expect.arrayContaining([...definition.semanticProps]));
      const required = Object.entries(shape)
        .filter(
          ([name, schema]) =>
            definition.semanticProps.includes(name) && !schema.safeParse(undefined).success,
        )
        .map(([name]) => name)
        .sort();
      expect(required).toEqual([...definition.requiredProps].sort());
    }
  });

  it('retains bounded form and data semantics once for both renderers', () => {
    expect(
      resolveActiveSemanticComponentOrder({
        componentOrder: ['Text'],
        plannedComponentOrder: ['Grid'],
        plannedComponentsActivated: false,
      }),
    ).toEqual(['Text']);
    expect(
      semanticComponentApis.TextField.schema.safeParse({ label: '邮箱', value: { path: '/email' } })
        .success,
    ).toBe(true);
    expect(
      semanticComponentApis.TextField.schema.safeParse({
        label: '邮箱',
        maxLength: 5_000,
        value: { path: '/email' },
      }).success,
    ).toBe(false);
    expect(
      semanticComponentApis.DataTable.schema.safeParse({
        ariaLabel: '查询结果',
        columns: [{ key: 'name', label: '姓名' }],
        rowKey: 'id',
        rows: { path: '/rows' },
      }).success,
    ).toBe(true);
  });
});
