import { parseJsonObject, type JsonObject } from './json.js';
import {
  ContractValidationError,
  expectArray,
  expectLiteral,
  expectOpenRecord,
  expectRecord,
  expectString,
  expectStringArray,
  optionalString,
} from './validation.js';
import { FORM_ID_PATTERN_SOURCE } from './form-validation.js';

const formIdPattern = new RegExp(FORM_ID_PATTERN_SOURCE, 'u');

export const A2UI_WIRE_VERSION = 'v0.9' as const;

export interface BindingPath {
  path: string;
}

export interface EventBinding {
  name: string;
  context: Record<string, BindingPath>;
}

export interface CollectionChildList {
  componentId: string;
  path: string;
}

export interface ColumnComponent {
  id: string;
  component: 'Column';
  children: string[] | CollectionChildList;
  align?: 'center' | 'end' | 'start' | 'stretch';
  justify?: 'center' | 'end' | 'spaceAround' | 'spaceBetween' | 'spaceEvenly' | 'start';
  weight?: number;
}

export interface TextComponent {
  id: string;
  component: 'Text';
  text: BindingPath | string;
  variant?: 'body' | 'h3';
}

export interface ButtonComponent {
  id: string;
  component: 'Button';
  child: string;
  formId?: string;
  variant?: 'borderless' | 'primary';
  action?: { event: EventBinding };
}

export type WireComponent = ButtonComponent | ColumnComponent | TextComponent;

/**
 * Structurally valid Catalog extension component.
 *
 * The protocol parser only proves JSON safety and stable identity. The selected Catalog runtime
 * must validate the flattened semantic props and reject an unregistered component name.
 */
export interface ExtensionComponent extends JsonObject {
  component: string;
  id: string;
}

export type A2uiComponent = WireComponent | ExtensionComponent;

export interface CreateSurfaceMessage {
  version: typeof A2UI_WIRE_VERSION;
  createSurface: {
    surfaceId: string;
    catalogId: string;
    sendDataModel: false;
  };
}

export interface UpdateComponentsMessage {
  version: typeof A2UI_WIRE_VERSION;
  updateComponents: {
    surfaceId: string;
    components: A2uiComponent[];
  };
}

export interface UpdateDataModelMessage {
  version: typeof A2UI_WIRE_VERSION;
  updateDataModel: {
    surfaceId: string;
    path: '/';
    value: JsonObject;
  };
}

export type A2uiServerMessage =
  CreateSurfaceMessage | UpdateComponentsMessage | UpdateDataModelMessage;

function parseBindingPath(value: unknown, path: string): BindingPath {
  const record = expectRecord(value, path, ['path']);
  const bindingPath = expectString(record['path'], `${path}/path`);
  if (bindingPath.length === 0) {
    throw new ContractValidationError(`${path}/path`, 'binding path must not be empty');
  }
  return { path: bindingPath };
}

function parseChildList(value: unknown, path: string): string[] | CollectionChildList {
  if (Array.isArray(value)) return expectStringArray(value, path, true);
  const record = expectRecord(value, path, ['componentId', 'path']);
  return {
    componentId: expectString(record['componentId'], `${path}/componentId`),
    path: expectString(record['path'], `${path}/path`),
  };
}

function parseBindingContext(value: unknown, path: string): Record<string, BindingPath> {
  const record = expectOpenRecord(value, path);
  const context: Record<string, BindingPath> = {};
  for (const [key, entry] of Object.entries(record)) {
    context[key] = parseBindingPath(entry, `${path}/${key}`);
  }
  return context;
}

function parseEventBinding(value: unknown, path: string): EventBinding {
  const record = expectRecord(value, path, ['name', 'context']);
  return {
    name: expectString(record['name'], `${path}/name`),
    context: parseBindingContext(record['context'], `${path}/context`),
  };
}

export function parseWireComponent(value: unknown, path = '$'): A2uiComponent {
  const open = expectOpenRecord(value, path);
  const base = expectRecord(open, path, Object.keys(open), ['id', 'component']);
  const id = expectString(base['id'], `${path}/id`);
  const component = expectString(base['component'], `${path}/component`);
  if (component === 'Column') {
    const record = expectRecord(
      value,
      path,
      ['id', 'component', 'children', 'align', 'justify', 'weight'],
      ['id', 'component', 'children'],
    );
    const align = optionalString(record, 'align', path);
    if (
      align !== undefined &&
      align !== 'center' &&
      align !== 'end' &&
      align !== 'start' &&
      align !== 'stretch'
    ) {
      throw new ContractValidationError(`${path}/align`, 'unsupported Column alignment');
    }
    const justify = optionalString(record, 'justify', path);
    if (
      justify !== undefined &&
      justify !== 'center' &&
      justify !== 'end' &&
      justify !== 'spaceAround' &&
      justify !== 'spaceBetween' &&
      justify !== 'spaceEvenly' &&
      justify !== 'start'
    ) {
      throw new ContractValidationError(`${path}/justify`, 'unsupported Column justification');
    }
    const parsed: ColumnComponent = {
      id,
      component,
      children: parseChildList(record['children'], `${path}/children`),
    };
    const weight = record['weight'];
    if (weight !== undefined && (typeof weight !== 'number' || !Number.isFinite(weight))) {
      throw new ContractValidationError(`${path}/weight`, 'unsupported Column weight');
    }
    return {
      ...parsed,
      ...(align === undefined ? {} : { align }),
      ...(justify === undefined ? {} : { justify }),
      ...(weight === undefined ? {} : { weight }),
    };
  }
  if (component === 'Text') {
    const record = expectRecord(
      value,
      path,
      ['id', 'component', 'text', 'variant'],
      ['id', 'component', 'text'],
    );
    const variant = optionalString(record, 'variant', path);
    if (variant !== undefined && variant !== 'body' && variant !== 'h3') {
      throw new ContractValidationError(`${path}/variant`, 'unsupported Text variant');
    }
    const text =
      typeof record['text'] === 'string'
        ? expectString(record['text'], `${path}/text`)
        : parseBindingPath(record['text'], `${path}/text`);
    return variant === undefined ? { id, component, text } : { id, component, text, variant };
  }
  if (component === 'Button') {
    const record = expectRecord(
      value,
      path,
      ['id', 'component', 'child', 'formId', 'variant', 'action'],
      ['id', 'component', 'child'],
    );
    const variant = optionalString(record, 'variant', path);
    const formId = optionalString(record, 'formId', path);
    if (formId !== undefined && !formIdPattern.test(formId)) {
      throw new ContractValidationError(`${path}/formId`, 'unsupported form identity');
    }
    if (variant !== undefined && variant !== 'borderless' && variant !== 'primary') {
      throw new ContractValidationError(`${path}/variant`, 'unsupported Button variant');
    }
    const parsed: ButtonComponent = {
      id,
      component,
      child: expectString(record['child'], `${path}/child`),
      ...(formId === undefined ? {} : { formId }),
    };
    if (record['action'] !== undefined) {
      const action = expectRecord(record['action'], `${path}/action`, ['event']);
      parsed.action = { event: parseEventBinding(action['event'], `${path}/action/event`) };
    }
    return variant === undefined ? parsed : { ...parsed, variant };
  }
  const extension = parseJsonObject(value, path);
  return { ...extension, component, id };
}

export function parseA2uiServerMessage(value: unknown, path = '$'): A2uiServerMessage {
  const record = expectRecord(
    value,
    path,
    ['version', 'createSurface', 'updateComponents', 'updateDataModel'],
    ['version'],
  );
  expectLiteral(record['version'], A2UI_WIRE_VERSION, `${path}/version`);
  const operationKeys = ['createSurface', 'updateComponents', 'updateDataModel'].filter((key) =>
    Object.hasOwn(record, key),
  );
  if (operationKeys.length !== 1) {
    throw new ContractValidationError(path, 'exactly one A2UI operation is required');
  }
  if (Object.hasOwn(record, 'createSurface')) {
    const operation = expectRecord(record['createSurface'], `${path}/createSurface`, [
      'surfaceId',
      'catalogId',
      'sendDataModel',
    ]);
    return {
      version: A2UI_WIRE_VERSION,
      createSurface: {
        surfaceId: expectString(operation['surfaceId'], `${path}/createSurface/surfaceId`),
        catalogId: expectString(operation['catalogId'], `${path}/createSurface/catalogId`),
        sendDataModel: expectLiteral(
          operation['sendDataModel'],
          false,
          `${path}/createSurface/sendDataModel`,
        ),
      },
    };
  }
  if (Object.hasOwn(record, 'updateComponents')) {
    const operation = expectRecord(record['updateComponents'], `${path}/updateComponents`, [
      'surfaceId',
      'components',
    ]);
    return {
      version: A2UI_WIRE_VERSION,
      updateComponents: {
        surfaceId: expectString(operation['surfaceId'], `${path}/updateComponents/surfaceId`),
        components: expectArray(operation['components'], `${path}/updateComponents/components`).map(
          (component, index) =>
            parseWireComponent(component, `${path}/updateComponents/components/${index}`),
        ),
      },
    };
  }
  const operation = expectRecord(record['updateDataModel'], `${path}/updateDataModel`, [
    'surfaceId',
    'path',
    'value',
  ]);
  return {
    version: A2UI_WIRE_VERSION,
    updateDataModel: {
      surfaceId: expectString(operation['surfaceId'], `${path}/updateDataModel/surfaceId`),
      path: expectLiteral(operation['path'], '/', `${path}/updateDataModel/path`),
      value: parseJsonObject(operation['value'], `${path}/updateDataModel/value`),
    },
  };
}

export function parseA2uiOperations(value: unknown, path = '$'): A2uiServerMessage[] {
  return expectArray(value, path).map((message, index) =>
    parseA2uiServerMessage(message, `${path}/${index}`),
  );
}

export function validateComponentGraph(
  components: readonly A2uiComponent[],
  rootComponentId: string,
  allowedComponentTypes: ReadonlySet<string>,
): void {
  const byId = new Map<string, A2uiComponent>();
  for (const component of components) {
    if (byId.has(component.id)) {
      throw new ContractValidationError('$/components', `duplicate component id ${component.id}`);
    }
    if (!allowedComponentTypes.has(component.component)) {
      throw new ContractValidationError(
        `$/components/${component.id}/component`,
        `component ${component.component} is not in the Catalog`,
      );
    }
    byId.set(component.id, component);
  }
  if (!byId.has(rootComponentId)) {
    throw new ContractValidationError('$/rootComponentId', 'root component does not exist');
  }
  const reachable = new Set<string>();
  const pending = [rootComponentId];
  while (pending.length > 0) {
    const currentId = pending.pop();
    if (currentId === undefined || reachable.has(currentId)) continue;
    const component = byId.get(currentId);
    if (component === undefined) {
      throw new ContractValidationError(
        '$/components',
        `dangling component reference ${currentId}`,
      );
    }
    reachable.add(currentId);
    if (
      (component.component === 'Column' ||
        component.component === 'Grid' ||
        component.component === 'List' ||
        component.component === 'Row') &&
      'children' in component
    ) {
      if (Array.isArray(component.children)) {
        for (const child of component.children) {
          if (typeof child !== 'string') {
            throw new ContractValidationError(
              '$/components',
              `${component.component} child id must be a string`,
            );
          }
          pending.push(child);
        }
      } else if (
        component.children !== null &&
        typeof component.children === 'object' &&
        !Array.isArray(component.children) &&
        typeof component.children.componentId === 'string'
      ) {
        pending.push(component.children.componentId);
      }
    }
    if (
      (component.component === 'Button' ||
        component.component === 'Card' ||
        component.component === 'EmptyState' ||
        component.component === 'Result') &&
      'child' in component &&
      typeof component.child === 'string'
    ) {
      pending.push(component.child);
    }
  }
  if (reachable.size !== byId.size) {
    throw new ContractValidationError('$/components', 'component graph contains unreachable nodes');
  }
}
