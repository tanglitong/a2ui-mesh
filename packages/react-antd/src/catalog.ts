import { createElement, Fragment, type ReactNode } from 'react';
import { Button as AntButton, Flex, Typography } from 'antd';
import {
  Button as BasicButton,
  Column as BasicColumn,
  Text as BasicText,
  createComponentImplementation,
  type ReactA2uiComponentProps,
  type ReactComponentImplementation,
} from '@a2ui/react/v0_9';
import { Catalog } from '@a2ui/web_core/v0_9';

export const MESH_WIRE_A_CATALOG_ID = 'urn:a2ui-mesh:catalog:react-antd:wire-a:1';

interface WireTextProps {
  text: unknown;
  variant?: 'body' | 'h3';
}

interface WireColumnProps {
  children: readonly (string | { readonly basePath: string; readonly id: string })[];
}

interface WireButtonProps {
  child: string;
  variant?: 'primary';
  action?: () => void;
  isValid?: boolean;
}

function childList(
  children: readonly (string | { readonly basePath: string; readonly id: string })[],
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

const Text = createComponentImplementation(
  BasicText,
  ({ props, context }: ReactA2uiComponentProps<WireTextProps>) => {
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
  ({ props, buildChild, context }: ReactA2uiComponentProps<WireColumnProps>) =>
    createElement(
      'div',
      {
        'data-a2ui-component-id': context.componentModel.id,
      },
      createElement(
        Flex,
        {
          vertical: true,
          gap: 'middle',
        },
        childList(props.children, buildChild),
      ),
    ),
);

const Button = createComponentImplementation(
  BasicButton,
  ({ props, buildChild, context }: ReactA2uiComponentProps<WireButtonProps>) =>
    createElement(
      AntButton,
      {
        'data-a2ui-component-id': context.componentModel.id,
        disabled: props.isValid === false,
        onClick: props.action,
        style: { alignSelf: 'flex-start' },
        type: props.variant === 'primary' ? 'primary' : 'default',
      },
      buildChild(props.child),
    ),
);

export const meshReactAntdCatalog = new Catalog<ReactComponentImplementation>(
  MESH_WIRE_A_CATALOG_ID,
  [Button, Column, Text],
);

export const meshReactAntdComponents = Object.freeze({ Button, Column, Text });
