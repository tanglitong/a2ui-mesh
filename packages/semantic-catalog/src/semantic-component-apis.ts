import {
  ActionSchema,
  ChildListSchema,
  ComponentIdSchema,
  DataBindingSchema,
  DynamicBooleanSchema,
  DynamicNumberSchema,
  DynamicStringListSchema,
  DynamicStringSchema,
  type ComponentApi,
} from '@a2ui/web_core/v0_9';
import { CardApi, ColumnApi, ListApi, RowApi, TextApi } from '@a2ui/web_core/v0_9/basic_catalog';
import { z } from 'zod';

import {
  FORM_FIELD_KEY_PATTERN_SOURCE,
  FORM_ID_PATTERN_SOURCE,
  generativeSemanticCatalogV2Authority,
} from '@a2ui-mesh/contracts';

export { CardApi, ColumnApi, ListApi, RowApi, TextApi };

const scalarSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const dynamicTextSchema = z.union([z.string(), DataBindingSchema]);
const dynamicScalarSchema = z.union([scalarSchema, DataBindingSchema]);
const formIdSchema = z.string().regex(new RegExp(FORM_ID_PATTERN_SOURCE, 'u'));
const fieldKeySchema = z.string().regex(new RegExp(FORM_FIELD_KEY_PATTERN_SOURCE, 'u'));
const validationErrorsSchema = z.array(z.string().min(1)).max(8).optional();

export const ButtonApi = {
  name: 'Button',
  schema: z
    .object({
      action: ActionSchema.optional(),
      child: ComponentIdSchema,
      formId: formIdSchema.optional(),
      isValid: z.boolean().optional(),
      variant: z.enum(['borderless', 'primary']).optional(),
    })
    .strict(),
} satisfies ComponentApi;

export const TextFieldApi = {
  name: 'TextField',
  schema: z
    .object({
      fieldKey: fieldKeySchema.optional(),
      formId: formIdSchema.optional(),
      format: z.enum(['email', 'plain']).optional(),
      label: z.string().min(1),
      maxLength: z.number().int().min(1).max(4096).optional(),
      minLength: z.number().int().min(0).max(4096).optional(),
      required: z.boolean().optional(),
      validationErrors: validationErrorsSchema,
      value: DynamicStringSchema,
      variant: z.enum(['longText', 'number', 'obscured', 'shortText']).optional(),
    })
    .strict(),
} satisfies ComponentApi;

export const CheckBoxApi = {
  name: 'CheckBox',
  schema: z
    .object({
      fieldKey: fieldKeySchema.optional(),
      formId: formIdSchema.optional(),
      label: z.string().min(1),
      required: z.boolean().optional(),
      validationErrors: validationErrorsSchema,
      value: DynamicBooleanSchema,
    })
    .strict(),
} satisfies ComponentApi;

export const ChoicePickerApi = {
  name: 'ChoicePicker',
  schema: z
    .object({
      fieldKey: fieldKeySchema.optional(),
      filterable: z.boolean().optional(),
      formId: formIdSchema.optional(),
      label: z.string().min(1),
      maxSelections: z.number().int().min(1).max(100).optional(),
      minSelections: z.number().int().min(0).max(100).optional(),
      options: z
        .array(z.object({ label: DynamicStringSchema, value: z.string().min(1) }).strict())
        .max(100),
      required: z.boolean().optional(),
      validationErrors: validationErrorsSchema,
      value: DynamicStringListSchema,
      variant: z.enum(['multipleSelection', 'mutuallyExclusive']).optional(),
    })
    .strict(),
} satisfies ComponentApi;

export const DataTableApi = {
  name: 'DataTable',
  schema: z
    .object({
      ariaLabel: z.string().min(1),
      columns: z
        .array(z.object({ key: z.string().min(1), label: z.string().min(1) }).strict())
        .min(1)
        .max(12),
      emptyText: z.string().optional(),
      rowKey: z.string().min(1),
      rows: z.union([z.array(z.record(z.string(), scalarSchema)).max(100), DataBindingSchema]),
      size: z.enum(['compact', 'default']).optional(),
    })
    .strict(),
} satisfies ComponentApi;

export const MetricApi = {
  name: 'Metric',
  schema: z
    .object({
      label: z.string().min(1),
      precision: z.number().int().min(0).max(6).optional(),
      suffix: z.string().optional(),
      value: z.union([z.number(), z.string(), DataBindingSchema]),
    })
    .strict(),
} satisfies ComponentApi;

export const StatusBadgeApi = {
  name: 'StatusBadge',
  schema: z
    .object({
      label: z.union([z.string().min(1), DataBindingSchema]),
      tone: z.enum(['danger', 'info', 'neutral', 'success', 'warning']),
    })
    .strict(),
} satisfies ComponentApi;

export const AlertApi = {
  name: 'Alert',
  schema: z
    .object({
      description: dynamicTextSchema.optional(),
      message: dynamicTextSchema,
      showIcon: z.boolean().optional(),
      tone: z.enum(['error', 'info', 'success', 'warning']),
    })
    .strict(),
} satisfies ComponentApi;

export const DescriptionsApi = {
  name: 'Descriptions',
  schema: z
    .object({
      ariaLabel: z.string().min(1),
      columns: z.number().int().min(1).max(3).optional(),
      items: z
        .array(z.object({ label: dynamicTextSchema, value: dynamicScalarSchema }).strict())
        .min(1)
        .max(24),
      size: z.enum(['compact', 'default']).optional(),
    })
    .strict(),
} satisfies ComponentApi;

export const DividerApi = {
  name: 'Divider',
  schema: z
    .object({
      label: dynamicTextSchema.optional(),
      orientation: z.enum(['center', 'left', 'right']).optional(),
    })
    .strict(),
} satisfies ComponentApi;

export const EmptyStateApi = {
  name: 'EmptyState',
  schema: z
    .object({
      child: z.string().min(1),
      description: dynamicTextSchema,
      imageTone: z.enum(['default', 'simple']).optional(),
    })
    .strict(),
} satisfies ComponentApi;

export const GridApi = {
  name: 'Grid',
  schema: z
    .object({
      children: ChildListSchema,
      columns: z.number().int().min(1).max(4),
      gap: z.enum(['compact', 'default', 'relaxed']).optional(),
    })
    .strict(),
} satisfies ComponentApi;

export const ImageApi = {
  name: 'Image',
  schema: z
    .object({
      alt: z.string(),
      assetRef: z.union([
        z.string().regex(/^\/(?:assets|demo-assets)\/[A-Za-z0-9._/-]+$/u),
        DataBindingSchema,
      ]),
      fit: z.enum(['contain', 'cover']).optional(),
      ratio: z.enum(['1:1', '4:3', '16:9']).optional(),
    })
    .strict(),
} satisfies ComponentApi;

export const MoneyApi = {
  name: 'Money',
  schema: z
    .object({
      amount: z.union([z.number().int(), DataBindingSchema]),
      currency: z.union([z.string().regex(/^[A-Z]{3}$/u), DataBindingSchema]),
      emphasis: z.enum(['normal', 'strong']).optional(),
      label: dynamicTextSchema.optional(),
    })
    .strict(),
} satisfies ComponentApi;

export const NumberStepperApi = {
  name: 'NumberStepper',
  schema: z
    .object({
      fieldKey: fieldKeySchema.optional(),
      formId: formIdSchema.optional(),
      label: z.string().min(1),
      max: z.number().finite(),
      min: z.number().finite(),
      required: z.boolean().optional(),
      step: z.number().positive().optional(),
      validationErrors: validationErrorsSchema,
      value: DynamicNumberSchema,
    })
    .strict(),
} satisfies ComponentApi;

export const ProgressApi = {
  name: 'Progress',
  schema: z
    .object({
      label: dynamicTextSchema.optional(),
      percent: z.union([z.number().min(0).max(100), DataBindingSchema]),
      status: z.enum(['active', 'error', 'normal', 'success']).optional(),
    })
    .strict(),
} satisfies ComponentApi;

export const ResultApi = {
  name: 'Result',
  schema: z
    .object({
      child: z.string().min(1),
      status: z.enum(['error', 'info', 'success', 'warning']),
      subtitle: dynamicTextSchema.optional(),
      title: dynamicTextSchema,
    })
    .strict(),
} satisfies ComponentApi;

/** Every semantic component API, keyed by the portable capability identity. */
export const semanticComponentApis = Object.freeze({
  Button: ButtonApi,
  Card: CardApi,
  CheckBox: CheckBoxApi,
  ChoicePicker: ChoicePickerApi,
  Column: ColumnApi,
  DataTable: DataTableApi,
  List: ListApi,
  Metric: MetricApi,
  Row: RowApi,
  StatusBadge: StatusBadgeApi,
  Text: TextApi,
  TextField: TextFieldApi,
  Alert: AlertApi,
  Descriptions: DescriptionsApi,
  Divider: DividerApi,
  EmptyState: EmptyStateApi,
  Grid: GridApi,
  Image: ImageApi,
  Money: MoneyApi,
  NumberStepper: NumberStepperApi,
  Progress: ProgressApi,
  Result: ResultApi,
});

/** Resolves the active order without coupling framework code to preview activation mechanics. */
export function resolveActiveSemanticComponentOrder(input: {
  readonly componentOrder: readonly string[];
  readonly plannedComponentOrder: readonly string[];
  readonly plannedComponentsActivated: boolean;
}): readonly string[] {
  return Object.freeze([
    ...input.componentOrder,
    ...(input.plannedComponentsActivated ? input.plannedComponentOrder : []),
  ]);
}

/** Ordered API projection used by both renderers and by drift/conformance tests. */
export const activeSemanticComponentOrder = resolveActiveSemanticComponentOrder(
  generativeSemanticCatalogV2Authority.payload,
);
