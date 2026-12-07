import {
  createElement,
  Fragment,
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type CompositionEvent,
  type ReactNode,
} from 'react';
import {
  Card as BasicCard,
  Column as BasicColumn,
  List as BasicList,
  Row as BasicRow,
  Text as BasicText,
  createComponentImplementation,
  type ReactA2uiComponentProps,
  type ReactComponentImplementation,
} from '@a2ui/react/v0_9';
import { Catalog } from '@a2ui/web_core/v0_9';
import {
  Alert as AntAlert,
  Button as AntButton,
  Card as AntCard,
  Checkbox as AntCheckbox,
  Col as AntCol,
  Descriptions as AntDescriptions,
  Divider as AntDivider,
  Empty as AntEmpty,
  Flex,
  Form as AntForm,
  Image as AntImage,
  Input,
  InputNumber,
  Progress as AntProgress,
  Result as AntResult,
  Row as AntGridRow,
  Select,
  Statistic,
  Table,
  Tag,
  Typography,
} from 'antd';
import {
  digestJson,
  generativeSemanticCatalogV2Authority,
  type ArtifactIdentity,
  type JsonObject,
} from '@a2ui-mesh/contracts';
import {
  activeSemanticComponentOrder,
  AlertApi,
  ButtonApi,
  CheckBoxApi,
  ChoicePickerApi,
  DataTableApi,
  DescriptionsApi,
  DividerApi,
  EmptyStateApi,
  GridApi,
  ImageApi,
  MetricApi,
  MoneyApi,
  NumberStepperApi,
  ProgressApi,
  ResultApi,
  StatusBadgeApi,
  TextFieldApi,
} from '@a2ui-mesh/semantic-catalog';

import { useEditableDraftField } from './editable-draft.js';
import {
  useRendererFormField,
  useRendererFormValidation,
  type FormFieldKind,
  type RendererFormFieldRegistration,
} from './form-validation.js';
import { useRendererActionExecution } from './action-execution.js';

const catalogAuthority = generativeSemanticCatalogV2Authority;
const activeComponentOrder = activeSemanticComponentOrder;
const activeComponentDefinitions = Object.freeze([
  ...catalogAuthority.payload.components,
  ...(catalogAuthority.payload.plannedComponentsActivated
    ? catalogAuthority.payload.plannedComponents
    : []),
]);

export const MESH_GENERATIVE_G3_CATALOG_ID = 'urn:a2ui-mesh:catalog:react-antd:generative-g3:1';

/**
 * Auditable runtime mapping from portable semantic capabilities to installed Ant Design
 * implementations. This object is never projected into the model prompt and does not permit
 * native props; it exists so conformance tests and host diagnostics can prove the actual renderer
 * rather than inferring it from a similar-looking DOM tree.
 */
export const reactAntdSemanticImplementationMap = Object.freeze({
  Button: ['Button'],
  Card: ['Card'],
  CheckBox: ['Checkbox'],
  ChoicePicker: ['Form.Item', 'Select'],
  Column: ['Flex'],
  DataTable: ['Table'],
  List: ['Flex'],
  Metric: ['Statistic'],
  Row: ['Flex'],
  StatusBadge: ['Tag'],
  Text: ['Typography'],
  TextField: ['Form.Item', 'Input'],
  Alert: ['Alert'],
  Descriptions: ['Descriptions'],
  Divider: ['Divider'],
  EmptyState: ['Empty'],
  Grid: ['Row', 'Col'],
  Image: ['Image'],
  Money: ['Statistic'],
  NumberStepper: ['Form.Item', 'InputNumber'],
  Progress: ['Progress'],
  Result: ['Result'],
} satisfies Record<string, readonly string[]>);

type ChildReference = string | { readonly basePath: string; readonly id: string };

interface SemanticTextProps {
  readonly text: unknown;
  readonly variant?: 'body' | 'h3';
}

interface SemanticContainerProps {
  readonly align?: 'center' | 'end' | 'start' | 'stretch';
  readonly children: readonly ChildReference[];
  readonly direction?: 'horizontal' | 'vertical';
  readonly justify?: 'center' | 'end' | 'spaceAround' | 'spaceBetween' | 'spaceEvenly' | 'start';
  readonly weight?: number;
}

interface SemanticCardProps {
  readonly child: string;
  readonly weight?: number;
}

interface SemanticButtonProps {
  readonly action?: (() => void) | undefined;
  readonly child: string;
  readonly formId?: string | undefined;
  readonly isValid?: boolean | undefined;
  readonly variant?: 'borderless' | 'primary' | undefined;
}

interface SemanticTextFieldProps {
  readonly fieldKey?: string | undefined;
  readonly formId?: string | undefined;
  readonly format?: 'email' | 'plain' | undefined;
  readonly label: string;
  readonly maxLength?: number | undefined;
  readonly minLength?: number | undefined;
  readonly required?: boolean | undefined;
  readonly setValue: (value: string) => void;
  readonly validationErrors?: readonly string[] | undefined;
  readonly value?: unknown;
  readonly variant?: 'longText' | 'number' | 'obscured' | 'shortText' | undefined;
}

interface SemanticCheckBoxProps {
  readonly fieldKey?: string | undefined;
  readonly formId?: string | undefined;
  readonly label: string;
  readonly required?: boolean | undefined;
  readonly setValue: (value: boolean) => void;
  readonly validationErrors?: readonly string[] | undefined;
  readonly value?: unknown;
}

interface SemanticChoicePickerProps {
  readonly fieldKey?: string | undefined;
  readonly filterable?: boolean | undefined;
  readonly formId?: string | undefined;
  readonly label: string;
  readonly options: readonly { readonly label: unknown; readonly value: string }[];
  readonly maxSelections?: number | undefined;
  readonly minSelections?: number | undefined;
  readonly required?: boolean | undefined;
  readonly setValue: (value: string[]) => void;
  readonly validationErrors?: readonly string[] | undefined;
  readonly value?: unknown;
  readonly variant?: 'multipleSelection' | 'mutuallyExclusive' | undefined;
}

interface SemanticGridProps {
  readonly children: readonly ChildReference[];
  readonly columns: number;
  readonly gap?: 'compact' | 'default' | 'relaxed' | undefined;
}

function useFieldErrors(
  input: {
    readonly fieldKey?: string | undefined;
    readonly formId?: string | undefined;
    readonly kind: FormFieldKind;
    readonly label: string;
    readonly value: unknown;
  } & Omit<RendererFormFieldRegistration, 'fieldKey' | 'formId' | 'kind' | 'label' | 'value'>,
  authoredErrors: readonly string[] | undefined,
): readonly string[] {
  const execution = useRendererActionExecution();
  const registration = useMemo<RendererFormFieldRegistration | undefined>(
    () =>
      input.formId === undefined || input.fieldKey === undefined
        ? undefined
        : {
            ...input,
            fieldKey: input.fieldKey,
            formId: input.formId,
          },
    [input],
  );
  const clientErrors = useRendererFormField(registration);
  const formValidation = useRendererFormValidation();
  useEffect(() => {
    if (
      execution?.phase !== 'failed' ||
      input.fieldKey === undefined ||
      input.formId === undefined
    ) {
      return;
    }
    formValidation?.setFieldErrors(
      input.formId,
      input.fieldKey,
      execution.fieldErrors?.[input.fieldKey] ?? [],
    );
  }, [execution, formValidation, input.fieldKey, input.formId]);
  return [...(authoredErrors ?? []), ...clientErrors];
}

function childList(
  children: readonly ChildReference[],
  buildChild: (id: string, basePath?: string) => ReactNode,
): ReactNode {
  return children.map((child, index) => {
    const id = typeof child === 'string' ? child : child.id;
    const basePath = typeof child === 'string' ? undefined : child.basePath;
    return createElement(
      Fragment,
      { key: `${id}-${basePath ?? 'current'}-${index}` },
      buildChild(id, basePath),
    );
  });
}

function semanticDisplayValue(value: unknown, field: string): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  throw new Error(`${field} must resolve to a scalar value before rendering`);
}

function mapAlign(value: SemanticContainerProps['align']): 'center' | 'end' | 'start' | 'stretch' {
  return value ?? 'stretch';
}

function mapJustify(
  value: SemanticContainerProps['justify'],
): 'center' | 'end' | 'space-around' | 'space-between' | 'space-evenly' | 'start' {
  const mapping = {
    center: 'center',
    end: 'end',
    spaceAround: 'space-around',
    spaceBetween: 'space-between',
    spaceEvenly: 'space-evenly',
    start: 'start',
  } as const;
  return value === undefined ? 'start' : mapping[value];
}

const Text = createComponentImplementation(
  BasicText,
  ({ props, context }: ReactA2uiComponentProps<SemanticTextProps>) => {
    const value = String(props.text);
    return props.variant === 'h3'
      ? createElement(
          'div',
          { 'data-a2ui-component-id': context.componentModel.id },
          createElement(Typography.Title, { level: 3, style: { color: 'inherit' } }, value),
        )
      : createElement(
          'span',
          { 'data-a2ui-component-id': context.componentModel.id },
          createElement(Typography.Text, { style: { color: 'inherit' } }, value),
        );
  },
);

const Column = createComponentImplementation(
  BasicColumn,
  ({ props, buildChild, context }: ReactA2uiComponentProps<SemanticContainerProps>) =>
    createElement(
      'div',
      {
        'data-a2ui-component-id': context.componentModel.id,
        ...(props.weight === undefined ? {} : { style: { flexGrow: props.weight } }),
      },
      createElement(
        Flex,
        {
          align: mapAlign(props.align),
          gap: 'middle',
          justify: mapJustify(props.justify),
          vertical: true,
        },
        childList(props.children, buildChild),
      ),
    ),
);

const Row = createComponentImplementation(
  BasicRow,
  ({ props, buildChild, context }: ReactA2uiComponentProps<SemanticContainerProps>) =>
    createElement(
      'div',
      {
        'data-a2ui-component-id': context.componentModel.id,
        ...(props.weight === undefined ? {} : { style: { flexGrow: props.weight } }),
      },
      createElement(
        Flex,
        {
          align: mapAlign(props.align),
          gap: 'middle',
          justify: mapJustify(props.justify),
          wrap: true,
        },
        childList(props.children, buildChild),
      ),
    ),
);

const List = createComponentImplementation(
  BasicList,
  ({ props, buildChild, context }: ReactA2uiComponentProps<SemanticContainerProps>) =>
    createElement(
      'section',
      {
        'data-a2ui-component-id': context.componentModel.id,
        role: 'list',
      },
      createElement(
        Flex,
        {
          align: mapAlign(props.align),
          gap: 'small',
          vertical: props.direction !== 'horizontal',
          wrap: props.direction === 'horizontal',
        },
        props.children.map((child, index) => {
          const id = typeof child === 'string' ? child : child.id;
          const basePath = typeof child === 'string' ? undefined : child.basePath;
          return createElement(
            'div',
            { key: `${id}-${basePath ?? 'current'}-${index}`, role: 'listitem' },
            buildChild(id, basePath),
          );
        }),
      ),
    ),
);

const Card = createComponentImplementation(
  BasicCard,
  ({ props, buildChild, context }: ReactA2uiComponentProps<SemanticCardProps>) =>
    createElement(
      'section',
      {
        'data-a2ui-component-id': context.componentModel.id,
        ...(props.weight === undefined ? {} : { style: { flexGrow: props.weight } }),
      },
      createElement(AntCard, null, buildChild(props.child)),
    ),
);

const Button = createComponentImplementation(
  ButtonApi,
  ({ props, buildChild, context }: ReactA2uiComponentProps<SemanticButtonProps>) => {
    const execution = useRendererActionExecution();
    const formValidation = useRendererFormValidation();
    const [initiatedHere, setInitiatedHere] = useState(false);
    const isSubmitting = execution?.phase === 'submitting';
    const isCurrentAction =
      isSubmitting && initiatedHere && execution.sourceComponentId === context.componentModel.id;
    useEffect(() => {
      if (!isSubmitting) setInitiatedHere(false);
    }, [isSubmitting]);
    return createElement(
      AntButton,
      {
        'aria-busy': isCurrentAction || undefined,
        'data-a2ui-component-id': context.componentModel.id,
        ...(isCurrentAction ? { 'data-action-execution': 'submitting' } : {}),
        disabled: props.isValid === false || (isSubmitting && !isCurrentAction),
        loading: isCurrentAction,
        onClick: () => {
          if (isSubmitting || props.isValid === false || props.action === undefined) return;
          if (props.formId !== undefined && formValidation?.validate(props.formId) === false)
            return;
          setInitiatedHere(true);
          try {
            props.action();
          } catch (error) {
            setInitiatedHere(false);
            throw error;
          }
        },
        // A vertical semantic container stretches content by default. Buttons remain intrinsic
        // controls unless a future semantic contract explicitly introduces a block-width intent.
        style: { alignSelf: 'flex-start' },
        type:
          props.variant === 'primary'
            ? 'primary'
            : props.variant === 'borderless'
              ? 'text'
              : 'default',
      },
      buildChild(props.child),
    );
  },
);

const TextField = createComponentImplementation(
  TextFieldApi,
  ({ props, context }: ReactA2uiComponentProps<SemanticTextFieldProps>) => {
    const committedValue =
      typeof props.value === 'string' || typeof props.value === 'number' ? String(props.value) : '';
    const field = useEditableDraftField({
      committedValue,
      context,
      sensitive: props.variant === 'obscured',
      setCommittedValue: props.setValue,
    });
    const [compositionValue, setCompositionValue] = useState<string>();
    const inputValue = compositionValue ?? field.value;
    const validationErrors = useFieldErrors(
      {
        fieldKey: props.fieldKey,
        format: props.format,
        formId: props.formId,
        kind: 'text',
        label: props.label,
        maxLength: props.maxLength,
        minLength: props.minLength,
        required: props.required,
        value: inputValue,
      },
      props.validationErrors,
    );
    const common = {
      'aria-label': props.label,
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        if (compositionValue !== undefined) setCompositionValue(event.target.value);
        else field.setValue(event.target.value);
      },
      onCompositionEnd: (event: CompositionEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const value = event.currentTarget.value;
        setCompositionValue(undefined);
        field.setValue(value);
      },
      onCompositionStart: (event: CompositionEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        setCompositionValue(event.currentTarget.value),
      ...(validationErrors.length ? { status: 'error' as const } : {}),
      value: inputValue,
    };
    return createElement(
      'div',
      { 'data-a2ui-component-id': context.componentModel.id },
      createElement(
        AntForm.Item,
        {
          layout: 'vertical',
          label: props.label,
          ...(validationErrors.length
            ? { help: validationErrors.join('；'), validateStatus: 'error' as const }
            : {}),
        },
        createElement(
          Fragment,
          null,
          props.variant === 'longText'
            ? createElement(Input.TextArea, common)
            : createElement(Input, {
                ...common,
                type:
                  props.variant === 'number'
                    ? 'number'
                    : props.variant === 'obscured'
                      ? 'password'
                      : 'text',
              }),
        ),
      ),
    );
  },
);

const CheckBox = createComponentImplementation(
  CheckBoxApi,
  ({ props, context }: ReactA2uiComponentProps<SemanticCheckBoxProps>) => {
    const field = useEditableDraftField({
      committedValue: Boolean(props.value),
      context,
      setCommittedValue: props.setValue,
    });
    const validationErrors = useFieldErrors(
      {
        fieldKey: props.fieldKey,
        formId: props.formId,
        kind: 'boolean',
        label: props.label,
        required: props.required,
        value: field.value,
      },
      props.validationErrors,
    );
    return createElement(
      'div',
      { 'data-a2ui-component-id': context.componentModel.id },
      createElement(
        AntForm.Item,
        validationErrors.length
          ? { help: validationErrors.join('；'), validateStatus: 'error' as const }
          : {},
        createElement(
          AntCheckbox,
          {
            checked: field.value,
            onChange: (event) => field.setValue(event.target.checked),
          },
          props.label,
        ),
      ),
    );
  },
);

const ChoicePicker = createComponentImplementation(
  ChoicePickerApi,
  ({ props, context }: ReactA2uiComponentProps<SemanticChoicePickerProps>) => {
    const committedValue = Array.isArray(props.value)
      ? props.value.filter((value): value is string => typeof value === 'string')
      : [];
    const field = useEditableDraftField({
      committedValue,
      context,
      setCommittedValue: props.setValue,
    });
    const values = field.value;
    const validationErrors = useFieldErrors(
      {
        fieldKey: props.fieldKey,
        formId: props.formId,
        kind: 'choice',
        label: props.label,
        maxSelections: props.maxSelections,
        minSelections: props.minSelections,
        required: props.required,
        value: values,
      },
      props.validationErrors,
    );
    return createElement(
      'div',
      { 'data-a2ui-component-id': context.componentModel.id },
      createElement(
        AntForm.Item,
        {
          label: props.label,
          layout: 'vertical',
          ...(validationErrors.length
            ? { help: validationErrors.join('；'), validateStatus: 'error' as const }
            : {}),
        },
        createElement(Select, {
          'aria-label': props.label,
          ...(props.variant === 'mutuallyExclusive' ? {} : { mode: 'multiple' as const }),
          onChange: (value: unknown) => {
            const selected = Array.isArray(value)
              ? value.filter((entry): entry is string => typeof entry === 'string')
              : typeof value === 'string'
                ? [value]
                : [];
            field.setValue(selected);
          },
          options: props.options.map((option) => ({
            label: String(option.label),
            value: option.value,
          })),
          style: { width: '100%' },
          ...(validationErrors.length ? { status: 'error' as const } : {}),
          ...(props.filterable === undefined ? {} : { showSearch: props.filterable }),
          ...(props.variant === 'mutuallyExclusive'
            ? values[0] === undefined
              ? {}
              : { value: values[0] }
            : { value: values }),
        }),
      ),
    );
  },
);

const DataTable = createComponentImplementation(DataTableApi, ({ props, context }) =>
  createElement(
    'section',
    { 'aria-label': props.ariaLabel, 'data-a2ui-component-id': context.componentModel.id },
    createElement(Table, {
      bordered: true,
      columns: props.columns.map((column) => ({
        dataIndex: column.key,
        key: column.key,
        title: column.label,
      })),
      dataSource: props.rows.map((row, index) => ({
        ...row,
        key: String(row[props.rowKey] ?? index),
      })),
      locale: { emptyText: props.emptyText ?? 'No data' },
      pagination: false,
      scroll: { x: 'max-content' },
      size: props.size === 'compact' ? 'small' : 'middle',
    }),
  ),
);

const Metric = createComponentImplementation(MetricApi, ({ props, context }) =>
  createElement(
    'div',
    {
      'data-a2ui-component-id': context.componentModel.id,
      style: { width: 'fit-content' },
    },
    createElement(Statistic, {
      ...(props.precision === undefined ? {} : { precision: props.precision }),
      ...(props.suffix === undefined ? {} : { suffix: props.suffix }),
      title: props.label,
      value: props.value,
    }),
  ),
);

const StatusBadge = createComponentImplementation(StatusBadgeApi, ({ props, context }) => {
  const color = {
    danger: 'error',
    info: 'processing',
    neutral: 'default',
    success: 'success',
    warning: 'warning',
  }[props.tone];
  return createElement(
    'span',
    { 'data-a2ui-component-id': context.componentModel.id },
    createElement(Tag, { color }, props.label),
  );
});

const Alert = createComponentImplementation(AlertApi, ({ props, context }) =>
  createElement(
    'section',
    { 'data-a2ui-component-id': context.componentModel.id },
    createElement(AntAlert, {
      ...(props.description === undefined ? {} : { description: String(props.description) }),
      showIcon: props.showIcon ?? true,
      title: String(props.message),
      type: props.tone,
    }),
  ),
);

const Descriptions = createComponentImplementation(DescriptionsApi, ({ props, context }) =>
  createElement(
    'section',
    {
      'aria-label': props.ariaLabel,
      'data-a2ui-component-id': context.componentModel.id,
    },
    createElement(AntDescriptions, {
      bordered: true,
      column: props.columns ?? 2,
      items: props.items.map((item, index) => ({
        children: semanticDisplayValue(item.value, 'Descriptions item value'),
        key: `${semanticDisplayValue(item.label, 'Descriptions item label')}-${index}`,
        label: semanticDisplayValue(item.label, 'Descriptions item label'),
      })),
      size: props.size === 'compact' ? 'small' : 'middle',
    }),
  ),
);

const Divider = createComponentImplementation(DividerApi, ({ props, context }) =>
  createElement(
    'div',
    { 'data-a2ui-component-id': context.componentModel.id },
    createElement(
      AntDivider,
      props.orientation === undefined ? {} : { titlePlacement: props.orientation },
      props.label === undefined ? undefined : String(props.label),
    ),
  ),
);

const EmptyState = createComponentImplementation(EmptyStateApi, ({ props, buildChild, context }) =>
  createElement(
    'section',
    { 'data-a2ui-component-id': context.componentModel.id },
    createElement(AntEmpty, {
      description: String(props.description ?? ''),
      ...(props.imageTone === 'simple' ? { image: AntEmpty.PRESENTED_IMAGE_SIMPLE } : {}),
    }),
    createElement(Flex, { justify: 'center' }, buildChild(props.child)),
  ),
);

const Grid = createComponentImplementation(
  GridApi,
  ({ props, buildChild, context }: ReactA2uiComponentProps<SemanticGridProps>) => {
    const gutter = { compact: 8, default: 16, relaxed: 24 }[props.gap ?? 'default'];
    const span = 24 / props.columns;
    return createElement(
      'section',
      { 'data-a2ui-component-id': context.componentModel.id },
      createElement(
        AntGridRow,
        { gutter: [gutter, gutter] },
        props.children.map((child, index) => {
          const id = typeof child === 'string' ? child : child.id;
          const basePath = typeof child === 'string' ? undefined : child.basePath;
          return createElement(
            AntCol,
            { key: `${id}-${basePath ?? 'current'}-${index}`, span },
            buildChild(id, basePath),
          );
        }),
      ),
    );
  },
);

const Image = createComponentImplementation(ImageApi, ({ props, context }) =>
  createElement(
    'figure',
    {
      'data-a2ui-component-id': context.componentModel.id,
      style: { aspectRatio: props.ratio?.replace(':', ' / ') ?? '4 / 3', margin: 0 },
    },
    createElement(AntImage, {
      alt: props.alt,
      fallback:
        'data:image/svg+xml;charset=utf-8,%3Csvg xmlns="http://www.w3.org/2000/svg" width="320" height="180"%3E%3Crect width="100%25" height="100%25" fill="%23f5f5f5"/%3E%3C/svg%3E',
      preview: false,
      src: props.assetRef,
      style: { height: '100%', objectFit: props.fit ?? 'cover', width: '100%' },
    }),
  ),
);

const Money = createComponentImplementation(MoneyApi, ({ props, context }) =>
  createElement(Statistic, {
    'data-a2ui-component-id': context.componentModel.id,
    precision: 2,
    prefix: props.currency,
    ...(props.label === undefined ? {} : { title: String(props.label) }),
    style: { width: 'fit-content' },
    value: props.amount / 100,
    ...(props.emphasis === 'strong' ? { styles: { content: { fontWeight: 700 } } } : {}),
  }),
);

const NumberStepper = createComponentImplementation(NumberStepperApi, ({ props, context }) => {
  const committedValue = typeof props.value === 'number' ? props.value : props.min;
  const authoredErrors = Array.isArray(props.validationErrors)
    ? props.validationErrors.filter((message): message is string => typeof message === 'string')
    : [];
  const field = useEditableDraftField({
    committedValue,
    context,
    setCommittedValue: props.setValue,
  });
  const validationErrors = useFieldErrors(
    {
      fieldKey: props.fieldKey,
      formId: props.formId,
      kind: 'number',
      label: props.label,
      max: props.max,
      min: props.min,
      required: props.required,
      value: field.value,
    },
    authoredErrors,
  );
  return createElement(
    'div',
    { 'data-a2ui-component-id': context.componentModel.id },
    createElement(
      AntForm.Item,
      {
        layout: 'vertical',
        label: props.label,
        ...(validationErrors.length
          ? { help: validationErrors.join('；'), validateStatus: 'error' as const }
          : {}),
      },
      createElement(InputNumber, {
        'aria-label': props.label,
        max: props.max,
        min: props.min,
        onChange: (value) => {
          if (typeof value === 'number') field.setValue(value);
        },
        ...(validationErrors.length ? { status: 'error' as const } : {}),
        step: props.step ?? 1,
        value: field.value,
        style: { width: '100%' },
      }),
    ),
  );
});

const Progress = createComponentImplementation(ProgressApi, ({ props, context }) =>
  createElement(
    'section',
    {
      'aria-label': props.label === undefined ? 'Progress' : String(props.label),
      'data-a2ui-component-id': context.componentModel.id,
    },
    props.label === undefined
      ? undefined
      : createElement(Typography.Text, null, String(props.label)),
    createElement(AntProgress, {
      percent: props.percent,
      status: props.status === 'error' ? 'exception' : (props.status ?? 'normal'),
    }),
  ),
);

const Result = createComponentImplementation(ResultApi, ({ props, buildChild, context }) =>
  createElement(AntResult, {
    'data-a2ui-component-id': context.componentModel.id,
    extra: buildChild(props.child),
    status: props.status,
    ...(props.subtitle === undefined ? {} : { subTitle: String(props.subtitle) }),
    title: String(props.title ?? ''),
  }),
);

export const meshGenerativeReactAntdComponents = Object.freeze({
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

/** Versioned React V2 fixture Catalog retained for renderer conformance and migration tests. */
export const MESH_GENERATIVE_REACT_ANTD_V2_PREVIEW_CATALOG_ID = `${MESH_GENERATIVE_G3_CATALOG_ID}:v2-preview`;

export const meshGenerativeReactAntdV2PreviewCatalog = new Catalog<ReactComponentImplementation>(
  MESH_GENERATIVE_REACT_ANTD_V2_PREVIEW_CATALOG_ID,
  [
    ...catalogAuthority.payload.componentOrder,
    ...catalogAuthority.payload.plannedComponentOrder,
  ].map((name) => {
    const implementation =
      meshGenerativeReactAntdComponents[name as keyof typeof meshGenerativeReactAntdComponents];
    if (implementation === undefined) throw new Error(`Missing React V2 renderer for ${name}`);
    return implementation;
  }),
);

export const meshGenerativeReactAntdCatalog = new Catalog<ReactComponentImplementation>(
  MESH_GENERATIVE_G3_CATALOG_ID,
  activeComponentOrder.map((name) => {
    const implementation =
      meshGenerativeReactAntdComponents[name as keyof typeof meshGenerativeReactAntdComponents];
    if (implementation === undefined) throw new Error(`Missing renderer for ${name}`);
    return implementation;
  }),
);

export interface GenerativeCatalogPromptEntry {
  readonly actionProps: readonly string[];
  readonly bindingProps: readonly string[];
  readonly capabilityId: string;
  readonly category: string;
  readonly childMode: 'list' | 'none' | 'single';
  readonly description: string;
  readonly propContract: JsonObject;
  readonly requiredProps: readonly string[];
  readonly semanticProps: readonly string[];
}

export const generativeCatalogSourceIdentity: ArtifactIdentity = {
  ref: catalogAuthority.ref,
  payloadDigest: catalogAuthority.payloadDigest,
};

export function buildGenerativeCatalogPrompt(): readonly GenerativeCatalogPromptEntry[] {
  return activeComponentDefinitions.map((definition) => ({
    actionProps: definition.actionProps,
    bindingProps: definition.bindingProps,
    capabilityId: definition.capabilityId,
    category: definition.category,
    childMode: definition.childMode as GenerativeCatalogPromptEntry['childMode'],
    description: definition.description,
    propContract: definition.promptPropContract,
    requiredProps: definition.requiredProps,
    semanticProps: definition.semanticProps,
  }));
}

/**
 * Returns the exact semantic capability projection that a model is allowed to
 * see.  Keeping this projection beside the runtime Catalog prevents the
 * Gateway from silently omitting a legal component or inventing renderer
 * props that the Validator cannot accept.
 */
export function buildGenerativeCatalogPromptProjection(): JsonObject {
  return {
    catalogId: MESH_GENERATIVE_G3_CATALOG_ID,
    capabilities: buildGenerativeCatalogPrompt().map(
      ({ capabilityId, category, childMode, description, propContract }) => ({
        capabilityId,
        category,
        childMode,
        description,
        propContract,
      }),
    ),
    references: {
      action: { syntax: { $action: 'actionDefinitionId' } },
      binding: { syntax: { $binding: 'bindingId' } },
    },
  };
}

export function buildGenerativeCatalogValidatorProfile(): ReadonlyMap<
  string,
  ReactComponentImplementation['schema']
> {
  return new Map(
    activeComponentOrder.map((name) => {
      const implementation = meshGenerativeReactAntdCatalog.components.get(name);
      if (implementation === undefined) throw new Error(`Missing validator schema for ${name}`);
      return [name, implementation.schema] as const;
    }),
  );
}

export async function validateGenerativeCatalogAuthority(): Promise<void> {
  const payload = catalogAuthority.payload as unknown as JsonObject;
  if (catalogAuthority.payload.catalogId !== MESH_GENERATIVE_G3_CATALOG_ID) {
    throw new Error('Catalog identity differs from its machine authoring source');
  }
  if ((await digestJson(payload)) !== catalogAuthority.payloadDigest) {
    throw new Error('Catalog authoring source digest differs');
  }
  const promptNames = buildGenerativeCatalogPrompt().map(({ capabilityId }) => capabilityId);
  const authoredNames = activeComponentDefinitions.map(({ capabilityId }) => capabilityId);
  const validatorNames = [...buildGenerativeCatalogValidatorProfile().keys()];
  const rendererNames = [...meshGenerativeReactAntdCatalog.components.keys()];
  if (
    JSON.stringify(authoredNames) !== JSON.stringify(activeComponentOrder) ||
    JSON.stringify(promptNames) !== JSON.stringify(activeComponentOrder) ||
    JSON.stringify(validatorNames) !== JSON.stringify(activeComponentOrder) ||
    JSON.stringify(rendererNames) !== JSON.stringify(activeComponentOrder)
  ) {
    throw new Error('Prompt Validator and Renderer Catalog projections differ');
  }
}
