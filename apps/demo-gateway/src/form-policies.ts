import { parseActionErrorMappingContract, parseFormConstraintManifest } from '@a2ui-mesh/contracts';

/**
 * Demo Registration data. The platform consumes the same contracts for any integrating project;
 * food-specific field names and public messages do not live in platform or renderer code.
 */
export const foodCustomizationFormManifest = parseFormConstraintManifest({
  fields: [
    {
      capabilityId: 'ChoicePicker',
      fieldKey: 'spicyLevel',
      formId: 'food-customization',
      rules: { minSelections: 1, required: true },
      valueBindingId: 'draft.spicyLevel',
    },
    {
      capabilityId: 'NumberStepper',
      fieldKey: 'quantity',
      formId: 'food-customization',
      rules: { required: true },
      valueBindingId: 'draft.quantity',
    },
  ],
  manifestId: 'demo.food-customization',
  manifestVersion: '1',
  submissions: [
    {
      actionDefinitionId: 'quote.refresh',
      allowedCapabilityIds: ['Button'],
      formId: 'food-customization',
    },
  ],
});

export const demoActionErrorMapping = parseActionErrorMappingContract({
  contractId: 'demo.food-action-errors',
  contractVersion: '1',
  mappings: [
    {
      fieldErrors: [{ fieldKey: 'spicyLevel', publicMessages: ['请选择辣度'] }],
      publicMessage: '请检查口味和份数后重试',
      reasonCode: 'FOOD_CUSTOMIZATION_INCOMPLETE',
    },
    {
      publicMessage: '所选口味或份数当前不可用，请重新选择',
      reasonCode: 'FOOD_CUSTOMIZATION_INVALID',
    },
  ],
});
