/**
 * Element Plus implementation of the frozen G3/G4 semantic Catalog.
 *
 * The historical Catalog ID contains `react-antd`, but it is the protocol identity already emitted
 * by the accepted compiler. G5 deliberately installs that exact ID in both renderers so a validated
 * Checkpoint never needs a framework-specific UiPlan or server-side rewrite. The ID can be aliased
 * to a neutral name only through the separately tested legacy migration path.
 */
import {
  ElAlert,
  ElButton,
  ElCard,
  ElCheckbox,
  ElCol,
  ElDescriptions,
  ElDescriptionsItem,
  ElDivider,
  ElEmpty,
  ElImage,
  ElInput,
  ElInputNumber,
  ElOption,
  ElProgress,
  ElResult,
  ElRow,
  ElSelect,
  ElSpace,
  ElStatistic,
  ElTable,
  ElTableColumn,
  ElTag,
  ElText,
} from 'element-plus';
import { h, type Component, type VNodeChild } from 'vue';
import { Catalog, type ComponentApi } from '@a2ui/web_core/v0_9';

import {
  generativeSemanticCatalogV2Authority,
  type RendererFormFieldKind,
  type RendererFormFieldRegistration,
} from '@a2ui-mesh/contracts';
import {
  activeSemanticComponentOrder,
  AlertApi,
  ButtonApi,
  CardApi,
  CheckBoxApi,
  ChoicePickerApi,
  ColumnApi,
  DataTableApi,
  DescriptionsApi,
  DividerApi,
  EmptyStateApi,
  GridApi,
  ImageApi,
  ListApi,
  MetricApi,
  MoneyApi,
  NumberStepperApi,
  ProgressApi,
  ResultApi,
  RowApi,
  StatusBadgeApi,
  TextApi,
  TextFieldApi,
} from '@a2ui-mesh/semantic-catalog';

import type { VueElementComponentImplementation, VueElementRenderContext } from './catalog.js';
import { resolveVueEditableDraftField } from './editable-draft.js';
import { registerVueFormField, updateVueFormFieldValue } from './form-validation.js';

export const MESH_GENERATIVE_VUE_ELEMENT_CATALOG_ID =
  'urn:a2ui-mesh:catalog:react-antd:generative-g3:1';
export const MESH_GENERATIVE_VUE_ELEMENT_V2_PREVIEW_CATALOG_ID = `${MESH_GENERATIVE_VUE_ELEMENT_CATALOG_ID}:v2-preview`;
const activeComponentOrder = activeSemanticComponentOrder;

type ChildReference = string | { readonly basePath: string; readonly id: string };

interface TextProps {
  readonly text: unknown;
  readonly variant?: 'body' | 'h3';
}

interface ContainerProps {
  readonly align?: 'center' | 'end' | 'start' | 'stretch';
  readonly children: readonly ChildReference[];
  readonly direction?: 'horizontal' | 'vertical';
  readonly justify?: 'center' | 'end' | 'spaceAround' | 'spaceBetween' | 'spaceEvenly' | 'start';
  readonly weight?: number;
}

interface CardProps {
  readonly child: string;
  readonly weight?: number;
}

interface ButtonProps {
  readonly action?: () => void;
  readonly child: string;
  readonly formId?: string;
  readonly isValid?: boolean;
  readonly variant?: 'borderless' | 'primary';
}

interface TextFieldProps {
  readonly fieldKey?: string;
  readonly formId?: string;
  readonly format?: 'email' | 'plain';
  readonly label: string;
  readonly maxLength?: number;
  readonly minLength?: number;
  readonly required?: boolean;
  readonly setValue: (value: string) => void;
  readonly validationErrors?: readonly string[];
  readonly value?: unknown;
  readonly variant?: 'longText' | 'number' | 'obscured' | 'shortText';
}

interface CheckBoxProps {
  readonly fieldKey?: string;
  readonly formId?: string;
  readonly label: string;
  readonly required?: boolean;
  readonly setValue: (value: boolean) => void;
  readonly validationErrors?: readonly string[];
  readonly value?: unknown;
}

interface ChoicePickerProps {
  readonly fieldKey?: string;
  readonly filterable?: boolean;
  readonly formId?: string;
  readonly label: string;
  readonly options: readonly { readonly label: unknown; readonly value: string }[];
  readonly maxSelections?: number;
  readonly minSelections?: number;
  readonly required?: boolean;
  readonly setValue: (value: string[]) => void;
  readonly validationErrors?: readonly string[];
  readonly value?: unknown;
  readonly variant?: 'multipleSelection' | 'mutuallyExclusive';
}

interface DataTableProps {
  readonly ariaLabel: string;
  readonly columns: readonly { readonly key: string; readonly label: string }[];
  readonly emptyText?: string;
  readonly rowKey: string;
  readonly rows: readonly Record<string, string | number | boolean | null>[];
  readonly size?: 'compact' | 'default';
}

interface MetricProps {
  readonly label: string;
  readonly precision?: number;
  readonly suffix?: string;
  readonly value: string | number;
}

interface StatusBadgeProps {
  readonly label: unknown;
  readonly tone: 'danger' | 'info' | 'neutral' | 'success' | 'warning';
}

interface AlertProps {
  readonly description?: unknown;
  readonly message: unknown;
  readonly showIcon?: boolean;
  readonly tone: 'error' | 'info' | 'success' | 'warning';
}

interface DescriptionsProps {
  readonly ariaLabel: string;
  readonly columns?: number;
  readonly items: readonly { readonly label: unknown; readonly value: unknown }[];
  readonly size?: 'compact' | 'default';
}

interface DividerProps {
  readonly label?: unknown;
  readonly orientation?: 'center' | 'left' | 'right';
}

interface SingleChildFeedbackProps {
  readonly child: string;
  readonly description?: unknown;
  readonly imageTone?: 'default' | 'simple';
  readonly status?: 'error' | 'info' | 'success' | 'warning';
  readonly subtitle?: unknown;
  readonly title?: unknown;
}

interface GridProps {
  readonly children: readonly ChildReference[];
  readonly columns: number;
  readonly gap?: 'compact' | 'default' | 'relaxed';
}

interface ImageProps {
  readonly alt: string;
  readonly assetRef: string;
  readonly fit?: 'contain' | 'cover';
  readonly ratio?: '1:1' | '4:3' | '16:9';
}

interface MoneyProps {
  readonly amount: number;
  readonly currency: string;
  readonly emphasis?: 'normal' | 'strong';
  readonly label?: unknown;
}

interface NumberStepperProps {
  readonly fieldKey?: string;
  readonly formId?: string;
  readonly label: string;
  readonly max: number;
  readonly min: number;
  readonly required?: boolean;
  readonly setValue: (value: number) => void;
  readonly step?: number;
  readonly validationErrors?: readonly string[];
  readonly value?: unknown;
}

interface ProgressProps {
  readonly label?: unknown;
  readonly percent: number;
  readonly status?: 'active' | 'error' | 'normal' | 'success';
}

function implementation<TProps>(
  api: ComponentApi,
  render: (input: VueElementRenderContext<TProps>) => VNodeChild,
): VueElementComponentImplementation {
  return {
    name: api.name,
    schema: api.schema,
    render: (input) => render(input as VueElementRenderContext<TProps>),
  };
}

function fieldErrors(
  context: VueElementRenderContext<unknown>,
  input: {
    readonly authoredErrors?: readonly string[] | undefined;
    readonly fieldKey?: string | undefined;
    readonly formId?: string | undefined;
    readonly kind: RendererFormFieldKind;
    readonly label: string;
    readonly value: unknown;
  } & Omit<RendererFormFieldRegistration, 'fieldKey' | 'formId' | 'kind' | 'label' | 'value'>,
): readonly string[] {
  const registration =
    input.formId === undefined || input.fieldKey === undefined
      ? undefined
      : {
          ...input,
          fieldKey: input.fieldKey,
          formId: input.formId,
        };
  return registerVueFormField({
    authoredErrors: input.authoredErrors,
    registration,
    sourceComponentId: context.context.componentModel.id,
    store: context.formValidation,
  });
}

function commitFieldValue<T>(
  context: VueElementRenderContext<unknown>,
  props: { readonly fieldKey?: string; readonly formId?: string },
  value: T,
  commit: (value: T) => void,
): void {
  updateVueFormFieldValue({
    fieldKey: props.fieldKey,
    formId: props.formId,
    store: context.formValidation,
    value,
  });
  commit(value);
}

function errorNodes(errors: readonly string[]): VNodeChild[] {
  return errors.map((message) =>
    h(
      'p',
      { role: 'alert', style: { color: 'var(--el-color-danger)', margin: '4px 0 0' } },
      message,
    ),
  );
}

function children(
  values: readonly ChildReference[],
  buildChild: (id: string, basePath?: string) => VNodeChild,
): VNodeChild[] {
  return values.map((child) =>
    typeof child === 'string' ? buildChild(child) : buildChild(child.id, child.basePath),
  );
}

function semanticDisplayValue(value: unknown, field: string): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  throw new Error(`${field} must resolve to a scalar value before rendering`);
}

function flexStyle(props: ContainerProps, vertical: boolean): Record<string, string | number> {
  const justify = {
    center: 'center',
    end: 'flex-end',
    spaceAround: 'space-around',
    spaceBetween: 'space-between',
    spaceEvenly: 'space-evenly',
    start: 'flex-start',
  }[props.justify ?? 'start'];
  return {
    alignItems: props.align === 'end' ? 'flex-end' : (props.align ?? 'stretch'),
    display: 'flex',
    flexDirection: vertical ? 'column' : 'row',
    flexGrow: props.weight ?? 0,
    flexWrap: vertical ? 'nowrap' : 'wrap',
    gap: '12px',
    justifyContent: justify,
  };
}

const Text = implementation<TextProps>(TextApi, ({ props, context }) =>
  props.variant === 'h3'
    ? h('h3', { 'data-a2ui-component-id': context.componentModel.id }, String(props.text))
    : h(ElText as Component, { 'data-a2ui-component-id': context.componentModel.id }, () =>
        String(props.text),
      ),
);

const Column = implementation<ContainerProps>(ColumnApi, ({ props, buildChild, context }) =>
  h(
    'div',
    {
      'data-a2ui-component-id': context.componentModel.id,
      style: flexStyle(props, true),
    },
    children(props.children, buildChild),
  ),
);

const Row = implementation<ContainerProps>(RowApi, ({ props, buildChild, context }) =>
  h(
    'div',
    { 'data-a2ui-component-id': context.componentModel.id, style: flexStyle(props, false) },
    children(props.children, buildChild),
  ),
);

const List = implementation<ContainerProps>(ListApi, ({ props, buildChild, context }) =>
  h(
    ElSpace as Component,
    {
      'data-a2ui-component-id': context.componentModel.id,
      alignment: props.align ?? 'stretch',
      direction: props.direction === 'horizontal' ? 'horizontal' : 'vertical',
      wrap: props.direction === 'horizontal',
    },
    () => children(props.children, buildChild),
  ),
);

const Card = implementation<CardProps>(CardApi, ({ props, buildChild, context }) =>
  h(
    ElCard as Component,
    {
      'data-a2ui-component-id': context.componentModel.id,
      shadow: 'never',
      style: { flexGrow: props.weight ?? 0 },
    },
    () => buildChild(props.child),
  ),
);

const Button = implementation<ButtonProps>(
  ButtonApi,
  ({ props, buildChild, context, formValidation }) =>
    h(
      ElButton as Component,
      {
        'data-a2ui-component-id': context.componentModel.id,
        disabled: props.isValid === false,
        link: props.variant === 'borderless',
        onClick: () => {
          if (props.isValid === false || props.action === undefined) return;
          if (props.formId !== undefined && formValidation?.validate(props.formId) === false)
            return;
          props.action();
        },
        type: props.variant === 'primary' ? 'primary' : 'default',
      },
      () => buildChild(props.child),
    ),
);

const TextField = implementation<TextFieldProps>(TextFieldApi, (renderContext) => {
  const { props, context, draftRuntime } = renderContext;
  const committedValue =
    typeof props.value === 'string' || typeof props.value === 'number' ? String(props.value) : '';
  const field =
    draftRuntime === undefined
      ? { setValue: props.setValue, value: committedValue }
      : resolveVueEditableDraftField({
          committedValue,
          context,
          runtime: draftRuntime,
          sensitive: props.variant === 'obscured',
          setCommittedValue: props.setValue,
        });
  const errors = fieldErrors(renderContext, {
    authoredErrors: props.validationErrors,
    fieldKey: props.fieldKey,
    format: props.format,
    formId: props.formId,
    kind: 'text',
    label: props.label,
    maxLength: props.maxLength,
    minLength: props.minLength,
    required: props.required,
    value: field.value,
  });
  return h('div', { 'data-a2ui-component-id': context.componentModel.id }, [
    h(ElInput as Component, {
      'aria-label': props.label,
      'aria-invalid': errors.length > 0 || undefined,
      modelValue: field.value,
      onInput: (next: string) =>
        commitFieldValue(renderContext, props, String(next), field.setValue),
      placeholder: props.label,
      rows: props.variant === 'longText' ? 3 : undefined,
      showPassword: props.variant === 'obscured',
      type:
        props.variant === 'longText'
          ? 'textarea'
          : props.variant === 'number'
            ? 'number'
            : props.variant === 'obscured'
              ? 'password'
              : 'text',
    }),
    ...errorNodes(errors),
  ]);
});

const CheckBox = implementation<CheckBoxProps>(CheckBoxApi, (renderContext) => {
  const { props, context, draftRuntime } = renderContext;
  const committedValue = Boolean(props.value);
  const field =
    draftRuntime === undefined
      ? { setValue: props.setValue, value: committedValue }
      : resolveVueEditableDraftField({
          committedValue,
          context,
          runtime: draftRuntime,
          setCommittedValue: props.setValue,
        });
  const errors = fieldErrors(renderContext, {
    authoredErrors: props.validationErrors,
    fieldKey: props.fieldKey,
    formId: props.formId,
    kind: 'boolean',
    label: props.label,
    required: props.required,
    value: field.value,
  });
  return h('div', { 'data-a2ui-component-id': context.componentModel.id }, [
    h(
      ElCheckbox as Component,
      {
        'aria-invalid': errors.length > 0 || undefined,
        modelValue: field.value,
        onChange: (next: unknown) =>
          commitFieldValue(renderContext, props, Boolean(next), field.setValue),
      },
      () => props.label,
    ),
    ...errorNodes(errors),
  ]);
});

const ChoicePicker = implementation<ChoicePickerProps>(ChoicePickerApi, (renderContext) => {
  const { props, context, draftRuntime } = renderContext;
  const committedValue = Array.isArray(props.value)
    ? props.value.filter((value): value is string => typeof value === 'string')
    : [];
  const field =
    draftRuntime === undefined
      ? { setValue: props.setValue, value: committedValue }
      : resolveVueEditableDraftField({
          committedValue,
          context,
          runtime: draftRuntime,
          setCommittedValue: props.setValue,
        });
  const values = field.value;
  const errors = fieldErrors(renderContext, {
    authoredErrors: props.validationErrors,
    fieldKey: props.fieldKey,
    formId: props.formId,
    kind: 'choice',
    label: props.label,
    maxSelections: props.maxSelections,
    minSelections: props.minSelections,
    required: props.required,
    value: values,
  });
  return h('div', { 'data-a2ui-component-id': context.componentModel.id }, [
    h(
      ElSelect as Component,
      {
        'aria-label': props.label,
        'aria-invalid': errors.length > 0 || undefined,
        filterable: props.filterable,
        modelValue: props.variant === 'mutuallyExclusive' ? values[0] : values,
        multiple: props.variant !== 'mutuallyExclusive',
        onChange: (next: unknown) => {
          const selected = Array.isArray(next)
            ? next.filter((value): value is string => typeof value === 'string')
            : typeof next === 'string'
              ? [next]
              : [];
          commitFieldValue(renderContext, props, selected, field.setValue);
        },
        placeholder: props.label,
      },
      () =>
        props.options.map((option) =>
          h(ElOption as Component, {
            key: option.value,
            label: String(option.label),
            value: option.value,
          }),
        ),
    ),
    ...errorNodes(errors),
  ]);
});

const DataTable = implementation<DataTableProps>(DataTableApi, ({ props, context }) =>
  h(
    'section',
    { 'aria-label': props.ariaLabel, 'data-a2ui-component-id': context.componentModel.id },
    h(
      ElTable as Component,
      { data: props.rows, emptyText: props.emptyText ?? 'No data', rowKey: props.rowKey },
      () =>
        props.columns.map((column) =>
          h(ElTableColumn as Component, {
            key: column.key,
            label: column.label,
            prop: column.key,
          }),
        ),
    ),
  ),
);

const Metric = implementation<MetricProps>(MetricApi, ({ props, context }) =>
  h(ElStatistic as Component, {
    'data-a2ui-component-id': context.componentModel.id,
    precision: props.precision,
    suffix: props.suffix,
    title: props.label,
    value: props.value,
  }),
);

const StatusBadge = implementation<StatusBadgeProps>(StatusBadgeApi, ({ props, context }) => {
  const type = {
    danger: 'danger',
    info: 'primary',
    neutral: 'info',
    success: 'success',
    warning: 'warning',
  }[props.tone];
  return h(ElTag as Component, { 'data-a2ui-component-id': context.componentModel.id, type }, () =>
    String(props.label),
  );
});

const Alert = implementation<AlertProps>(AlertApi, ({ props, context }) =>
  h(ElAlert as Component, {
    'data-a2ui-component-id': context.componentModel.id,
    closable: false,
    description:
      props.description === undefined
        ? undefined
        : semanticDisplayValue(props.description, 'Alert description'),
    showIcon: props.showIcon ?? true,
    title: semanticDisplayValue(props.message, 'Alert message'),
    type: props.tone,
  }),
);

const Descriptions = implementation<DescriptionsProps>(DescriptionsApi, ({ props, context }) =>
  h(
    'section',
    { 'aria-label': props.ariaLabel, 'data-a2ui-component-id': context.componentModel.id },
    h(
      ElDescriptions as Component,
      {
        border: true,
        column: props.columns ?? 2,
        size: props.size === 'compact' ? 'small' : 'default',
      },
      () =>
        props.items.map((item, index) =>
          h(
            ElDescriptionsItem as Component,
            { key: index, label: semanticDisplayValue(item.label, 'Descriptions item label') },
            () => semanticDisplayValue(item.value, 'Descriptions item value'),
          ),
        ),
    ),
  ),
);

const Divider = implementation<DividerProps>(DividerApi, ({ props, context }) =>
  h(
    ElDivider as Component,
    {
      'data-a2ui-component-id': context.componentModel.id,
      contentPosition: props.orientation ?? 'center',
    },
    props.label === undefined
      ? undefined
      : () => semanticDisplayValue(props.label, 'Divider label'),
  ),
);

const EmptyState = implementation<SingleChildFeedbackProps>(
  EmptyStateApi,
  ({ props, buildChild, context }) =>
    h(
      ElEmpty as Component,
      {
        'data-a2ui-component-id': context.componentModel.id,
        description: semanticDisplayValue(props.description, 'EmptyState description'),
        imageSize: props.imageTone === 'simple' ? 72 : 120,
      },
      { default: () => buildChild(props.child) },
    ),
);

const Grid = implementation<GridProps>(GridApi, ({ props, buildChild, context }) => {
  const gutter = { compact: 8, default: 16, relaxed: 24 }[props.gap ?? 'default'];
  return h(
    ElRow as Component,
    { 'data-a2ui-component-id': context.componentModel.id, gutter },
    () =>
      props.children.map((child: ChildReference, index: number) => {
        const id = typeof child === 'string' ? child : child.id;
        const basePath = typeof child === 'string' ? undefined : child.basePath;
        return h(
          ElCol as Component,
          { key: `${id}-${basePath ?? 'current'}-${index}`, span: 24 / props.columns },
          () => buildChild(id, basePath),
        );
      }),
  );
});

const Image = implementation<ImageProps>(ImageApi, ({ props, context }) =>
  h(ElImage as Component, {
    alt: props.alt,
    'data-a2ui-component-id': context.componentModel.id,
    fit: props.fit ?? 'cover',
    src: props.assetRef,
    style: {
      aspectRatio: props.ratio?.replace(':', ' / ') ?? '4 / 3',
      width: '100%',
    },
  }),
);

const Money = implementation<MoneyProps>(MoneyApi, ({ props, context }) =>
  h(ElStatistic as Component, {
    'data-a2ui-component-id': context.componentModel.id,
    precision: 2,
    prefix: props.currency,
    title: props.label === undefined ? undefined : semanticDisplayValue(props.label, 'Money label'),
    value: props.amount / 100,
    valueStyle: props.emphasis === 'strong' ? { fontWeight: 700 } : undefined,
  }),
);

const NumberStepper = implementation<NumberStepperProps>(NumberStepperApi, (renderContext) => {
  const { props, context, draftRuntime } = renderContext;
  const committedValue = typeof props.value === 'number' ? props.value : props.min;
  const field =
    draftRuntime === undefined
      ? { setValue: props.setValue, value: committedValue }
      : resolveVueEditableDraftField({
          committedValue,
          context,
          runtime: draftRuntime,
          setCommittedValue: props.setValue,
        });
  const errors = fieldErrors(renderContext, {
    authoredErrors: props.validationErrors,
    fieldKey: props.fieldKey,
    formId: props.formId,
    kind: 'number',
    label: props.label,
    max: props.max,
    min: props.min,
    required: props.required,
    value: field.value,
  });
  return h('div', { 'data-a2ui-component-id': context.componentModel.id }, [
    h('label', { for: `${context.componentModel.id}-input` }, props.label),
    h(ElInputNumber as Component, {
      'aria-label': props.label,
      'aria-invalid': errors.length > 0 || undefined,
      id: `${context.componentModel.id}-input`,
      max: props.max,
      min: props.min,
      modelValue: field.value,
      'onUpdate:modelValue': (value: number | undefined) => {
        if (typeof value === 'number')
          commitFieldValue(renderContext, props, value, field.setValue);
      },
      step: props.step ?? 1,
    }),
    ...errorNodes(errors),
  ]);
});

const Progress = implementation<ProgressProps>(ProgressApi, ({ props, context }) =>
  h(
    'section',
    {
      'aria-label':
        props.label === undefined
          ? 'Progress'
          : semanticDisplayValue(props.label, 'Progress label'),
    },
    [
      props.label === undefined
        ? undefined
        : h('span', semanticDisplayValue(props.label, 'Progress label')),
      h(ElProgress as Component, {
        'data-a2ui-component-id': context.componentModel.id,
        percentage: props.percent,
        status: props.status === 'error' ? 'exception' : props.status,
      }),
    ],
  ),
);

const Result = implementation<SingleChildFeedbackProps>(
  ResultApi,
  ({ props, buildChild, context }) =>
    h(
      ElResult as Component,
      {
        'data-a2ui-component-id': context.componentModel.id,
        subTitle:
          props.subtitle === undefined
            ? undefined
            : semanticDisplayValue(props.subtitle, 'Result subtitle'),
        title: semanticDisplayValue(props.title, 'Result title'),
        icon: props.status,
      },
      { extra: () => buildChild(props.child) },
    ),
);

export const meshGenerativeVueElementComponents = Object.freeze({
  Alert,
  Button,
  Card,
  CheckBox,
  ChoicePicker,
  Column,
  DataTable,
  Descriptions,
  Divider,
  EmptyState,
  Grid,
  Image,
  List,
  Metric,
  Money,
  NumberStepper,
  Progress,
  Result,
  Row,
  StatusBadge,
  Text,
  TextField,
});

export const meshGenerativeVueElementV2PreviewCatalog =
  new Catalog<VueElementComponentImplementation>(
    MESH_GENERATIVE_VUE_ELEMENT_V2_PREVIEW_CATALOG_ID,
    [
      ...generativeSemanticCatalogV2Authority.payload.componentOrder,
      ...generativeSemanticCatalogV2Authority.payload.plannedComponentOrder,
    ].map((name) => {
      const renderer =
        meshGenerativeVueElementComponents[name as keyof typeof meshGenerativeVueElementComponents];
      if (renderer === undefined) throw new Error(`Missing Vue V2 renderer for ${name}`);
      return renderer;
    }),
  );

export const meshGenerativeVueElementCatalog = new Catalog<VueElementComponentImplementation>(
  MESH_GENERATIVE_VUE_ELEMENT_CATALOG_ID,
  activeComponentOrder.map((name) => {
    const implementation =
      meshGenerativeVueElementComponents[name as keyof typeof meshGenerativeVueElementComponents];
    if (implementation === undefined) throw new Error(`Missing Vue renderer for ${name}`);
    return implementation;
  }),
);
