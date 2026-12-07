import { describe, expect, it } from 'vitest';

import { demoCatalogPromptProjection, demoGenerativeCatalogAuthority } from './demo-catalog.js';

const expectedCapabilities = [
  'Button',
  'Card',
  'CheckBox',
  'ChoicePicker',
  'Column',
  'DataTable',
  'List',
  'Metric',
  'Row',
  'StatusBadge',
  'Text',
  'TextField',
  'Alert',
  'Descriptions',
  'Divider',
  'EmptyState',
  'Grid',
  'Image',
  'Money',
  'NumberStepper',
  'Progress',
  'Result',
];

describe('Demo Gateway generative Catalog projection', () => {
  it('exposes every validated runtime capability to the model in the same order', () => {
    const authority = demoGenerativeCatalogAuthority();
    const projection = demoCatalogPromptProjection();
    const promptCapabilities = projection['capabilities'] as unknown as readonly {
      readonly capabilityId: string;
      readonly childMode: string;
      readonly propContract: object;
    }[];

    expect(authority.capabilities.map(({ capabilityId }) => capabilityId)).toEqual(
      expectedCapabilities,
    );
    expect(promptCapabilities.map(({ capabilityId }) => capabilityId)).toEqual(
      expectedCapabilities,
    );
    expect(promptCapabilities.find(({ capabilityId }) => capabilityId === 'Button')).toEqual(
      expect.objectContaining({ childMode: 'single' }),
    );
    const choicePicker = promptCapabilities.find(
      ({ capabilityId }) => capabilityId === 'ChoicePicker',
    );
    expect(choicePicker?.childMode).toBe('none');
    expect(choicePicker?.propContract).toMatchObject({ value: 'string-array binding' });
    expect(promptCapabilities.find(({ capabilityId }) => capabilityId === 'TextField')).toEqual(
      expect.objectContaining({ childMode: 'none' }),
    );
  });

  it('keeps renderer-native props outside the model projection', () => {
    const serialized = JSON.stringify(demoCatalogPromptProjection());
    expect(serialized).not.toContain('antdProps');
    expect(serialized).not.toContain('pagination');
    expect(serialized).not.toContain('onClick');
  });
});
