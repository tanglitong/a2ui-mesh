import { ElButton, ElSpace, ElText } from 'element-plus';
import { h, type Component, type VNodeChild } from 'vue';
import { Catalog, type ComponentApi, type ComponentContext } from '@a2ui/web_core/v0_9';
import { ButtonApi, ColumnApi, TextApi } from '@a2ui/web_core/v0_9/basic_catalog';

import type { VueEditableDraftRuntime } from './editable-draft.js';
import type { VueRendererFormValidationStore } from './form-validation.js';

export const MESH_VUE_ELEMENT_CATALOG_ID = 'urn:a2ui-mesh:catalog:vue-element:wire-a:1';

export interface VueElementRenderContext<TProps = Record<string, unknown>> {
  readonly props: TProps;
  readonly context: ComponentContext;
  readonly buildChild: (id: string, basePath?: string) => VNodeChild;
  readonly draftRuntime?: VueEditableDraftRuntime;
  readonly formValidation?: VueRendererFormValidationStore;
}

export interface VueElementComponentImplementation extends ComponentApi {
  render(input: VueElementRenderContext<unknown>): VNodeChild;
}

interface TextProps {
  readonly text: unknown;
  readonly variant?: string;
}

interface ColumnProps {
  readonly children: readonly (string | { id: string; basePath: string })[];
}

interface ButtonProps {
  readonly action?: () => void;
  readonly child: string;
  readonly isValid?: boolean;
  readonly variant?: string;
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

const Text = implementation<TextProps>(TextApi, ({ props, context }) => {
  const componentId = context.componentModel.id;
  const text = String(props.text);
  return props.variant === 'h3'
    ? h('h3', { 'data-a2ui-component-id': componentId }, text)
    : h(ElText as Component, { 'data-a2ui-component-id': componentId }, () => text);
});

const Column = implementation<ColumnProps>(ColumnApi, ({ props, buildChild, context }) =>
  h(
    'div',
    { 'data-a2ui-component-id': context.componentModel.id },
    h(ElSpace as Component, { direction: 'vertical', size: 'default' }, () =>
      props.children.map((child) =>
        typeof child === 'string' ? buildChild(child) : buildChild(child.id, child.basePath),
      ),
    ),
  ),
);

const Button = implementation<ButtonProps>(ButtonApi, ({ props, buildChild, context }) =>
  h(
    ElButton as Component,
    {
      'data-a2ui-component-id': context.componentModel.id,
      disabled: props.isValid === false,
      onClick: props.action,
      type: props.variant === 'primary' ? 'primary' : 'default',
    },
    () => buildChild(props.child),
  ),
);

export const vueElementComponents = Object.freeze({ Button, Column, Text });

export const meshVueElementCatalog = new Catalog<VueElementComponentImplementation>(
  MESH_VUE_ELEMENT_CATALOG_ID,
  [Button, Column, Text],
);
