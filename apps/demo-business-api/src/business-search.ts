import { parseJsonObject, type JsonObject, type JsonValue } from '@a2ui-mesh/contracts';

export type SearchEntity = 'customer' | 'user';
export type SearchFilterOperator = 'between' | 'contains' | 'eq' | 'gte' | 'lte' | 'on_date';

interface DemoRecord extends JsonObject {
  readonly createdAt: string;
  readonly status: string;
}

const customers: readonly DemoRecord[] = [
  {
    customerId: 'C-1001',
    name: '星河科技',
    status: 'enabled',
    createdAt: '2026-08-07',
    ownerName: '李明',
    email: 'contact@xinghe.example',
  },
  {
    customerId: 'C-1002',
    name: '远山零售',
    status: 'enabled',
    createdAt: '2026-08-08',
    ownerName: '周宁',
    email: 'hello@yuanshan.example',
  },
  {
    customerId: 'C-1003',
    name: '北辰物流',
    status: 'disabled',
    createdAt: '2026-08-10',
    ownerName: '李明',
    email: 'ops@beichen.example',
  },
  {
    customerId: 'C-1004',
    name: '青禾食品',
    status: 'enabled',
    createdAt: '2026-07-31',
    ownerName: '陈晨',
    email: 'service@qinghe.example',
  },
];

const users: readonly DemoRecord[] = Array.from({ length: 16 }, (_, index) => {
  const ordinal = index + 1;
  return {
    userId: `U-${String(ordinal).padStart(3, '0')}`,
    displayName: `演示用户${String(ordinal).padStart(2, '0')}`,
    status: ordinal % 3 === 0 ? 'disabled' : 'enabled',
    createdAt: `2026-08-${String(ordinal).padStart(2, '0')}`,
    email: `demo${String(ordinal).padStart(2, '0')}@example.com`,
    department: ordinal % 2 === 0 ? '研发部' : '客户成功部',
  };
});

const entityFields: Readonly<Record<SearchEntity, ReadonlySet<string>>> = {
  customer: new Set(['customerId', 'name', 'status', 'createdAt', 'ownerName', 'email']),
  user: new Set(['userId', 'displayName', 'status', 'createdAt', 'email', 'department']),
};

export const businessSearchToolJsonSchema: JsonObject = {
  type: 'object',
  additionalProperties: false,
  required: ['entity', 'filters', 'select', 'sort', 'page', 'limit', 'aggregations'],
  properties: {
    entity: { enum: ['customer', 'user'] },
    filters: {
      type: 'array',
      maxItems: 12,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['field', 'operator', 'value'],
        properties: {
          field: { type: 'string', minLength: 1 },
          operator: { enum: ['eq', 'contains', 'on_date', 'between', 'gte', 'lte'] },
          value: {},
        },
      },
    },
    select: { type: 'array', minItems: 1, maxItems: 12, items: { type: 'string' } },
    sort: {
      type: 'array',
      maxItems: 3,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['field', 'direction'],
        properties: {
          field: { type: 'string' },
          direction: { enum: ['asc', 'desc'] },
        },
      },
    },
    page: { type: 'integer', minimum: 1 },
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    aggregations: {
      type: 'array',
      maxItems: 8,
      items: {
        oneOf: [
          {
            type: 'object',
            additionalProperties: false,
            required: ['alias', 'operation'],
            properties: {
              alias: { type: 'string', minLength: 1 },
              operation: { const: 'count' },
            },
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['alias', 'operation', 'field'],
            properties: {
              alias: { type: 'string', minLength: 1 },
              operation: { const: 'group_count' },
              field: { type: 'string', minLength: 1 },
            },
          },
        ],
      },
    },
  },
};

function failure(code: string): never {
  throw new Error(code);
}

function exactObject(value: unknown, allowed: readonly string[], code: string): JsonObject {
  const object = parseJsonObject(value);
  if (Object.keys(object).some((key) => !allowed.includes(key))) return failure(code);
  return object;
}

function requiredString(value: JsonValue | undefined, code: string): string {
  if (typeof value !== 'string' || value.length === 0) return failure(code);
  return value;
}

function safeInteger(value: JsonValue | undefined, min: number, max: number, code: string): number {
  if (!Number.isSafeInteger(value) || typeof value !== 'number' || value < min || value > max) {
    return failure(code);
  }
  return value;
}

function date(value: JsonValue | undefined, code: string): string {
  const parsed = requiredString(value, code);
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(parsed) || Number.isNaN(Date.parse(`${parsed}T00:00:00Z`))) {
    return failure(code);
  }
  return parsed;
}

export interface ValidatedBusinessSearchQuery {
  readonly aggregations: readonly {
    readonly alias: string;
    readonly field?: string;
    readonly operation: 'count' | 'group_count';
  }[];
  readonly entity: SearchEntity;
  readonly filters: readonly {
    readonly field: string;
    readonly operator: SearchFilterOperator;
    readonly value: JsonValue;
  }[];
  readonly limit: number;
  readonly page: number;
  readonly select: readonly string[];
  readonly sort: readonly { readonly direction: 'asc' | 'desc'; readonly field: string }[];
}

export function validateBusinessSearchQuery(value: unknown): ValidatedBusinessSearchQuery {
  const query = exactObject(
    value,
    ['entity', 'filters', 'select', 'sort', 'page', 'limit', 'aggregations'],
    'SEARCH_QUERY_ADDITIONAL_PROPERTY',
  );
  const entity = query['entity'];
  if (entity !== 'customer' && entity !== 'user') return failure('SEARCH_ENTITY_INVALID');
  const fields = entityFields[entity];
  const rawSelect = query['select'];
  if (!Array.isArray(rawSelect) || rawSelect.length === 0 || rawSelect.length > 12) {
    return failure('SEARCH_SELECT_INVALID');
  }
  const select = rawSelect.map((field) => requiredString(field, 'SEARCH_SELECT_INVALID'));
  if (new Set(select).size !== select.length || select.some((field) => !fields.has(field))) {
    return failure('SEARCH_FIELD_NOT_ALLOWED');
  }
  const rawFilters = query['filters'];
  if (!Array.isArray(rawFilters) || rawFilters.length > 12) return failure('SEARCH_FILTER_INVALID');
  const filters = rawFilters.map((entry) => {
    const filter = exactObject(
      entry,
      ['field', 'operator', 'value'],
      'SEARCH_FILTER_ADDITIONAL_PROPERTY',
    );
    const field = requiredString(filter['field'], 'SEARCH_FILTER_INVALID');
    if (!fields.has(field)) return failure('SEARCH_FIELD_NOT_ALLOWED');
    const operator = filter['operator'];
    if (
      typeof operator !== 'string' ||
      !['eq', 'contains', 'on_date', 'between', 'gte', 'lte'].includes(operator)
    ) {
      return failure('SEARCH_OPERATOR_INVALID');
    }
    let normalized: JsonValue;
    if (operator === 'between') {
      const range = exactObject(filter['value'], ['from', 'to'], 'SEARCH_RANGE_INVALID');
      const from = date(range['from'], 'SEARCH_RANGE_INVALID');
      const to = date(range['to'], 'SEARCH_RANGE_INVALID');
      if (from > to) return failure('SEARCH_RANGE_INVALID');
      normalized = { from, to };
    } else if (operator === 'on_date') {
      normalized = date(filter['value'], 'SEARCH_DATE_INVALID');
    } else if (
      typeof filter['value'] !== 'string' &&
      typeof filter['value'] !== 'number' &&
      typeof filter['value'] !== 'boolean'
    ) {
      return failure('SEARCH_FILTER_VALUE_INVALID');
    } else {
      normalized = filter['value'];
    }
    return { field, operator: operator as SearchFilterOperator, value: normalized };
  });
  const rawSort = query['sort'];
  if (!Array.isArray(rawSort) || rawSort.length > 3) return failure('SEARCH_SORT_INVALID');
  const sort = rawSort.map(
    (entry): { readonly direction: 'asc' | 'desc'; readonly field: string } => {
      const item = exactObject(entry, ['field', 'direction'], 'SEARCH_SORT_INVALID');
      const field = requiredString(item['field'], 'SEARCH_SORT_INVALID');
      if (!fields.has(field)) return failure('SEARCH_FIELD_NOT_ALLOWED');
      const direction = item['direction'];
      if (direction !== 'asc' && direction !== 'desc') return failure('SEARCH_SORT_INVALID');
      return { field, direction };
    },
  );
  const rawAggregations = query['aggregations'];
  if (!Array.isArray(rawAggregations) || rawAggregations.length > 8) {
    return failure('SEARCH_AGGREGATION_INVALID');
  }
  const aggregations = rawAggregations.map(
    (
      entry,
    ): {
      readonly alias: string;
      readonly field?: string;
      readonly operation: 'count' | 'group_count';
    } => {
      const aggregate = exactObject(
        entry,
        ['alias', 'operation', 'field'],
        'SEARCH_AGGREGATION_INVALID',
      );
      const alias = requiredString(aggregate['alias'], 'SEARCH_AGGREGATION_INVALID');
      const operation = aggregate['operation'];
      if (operation !== 'count' && operation !== 'group_count') {
        return failure('SEARCH_AGGREGATION_INVALID');
      }
      const field =
        aggregate['field'] === undefined
          ? undefined
          : requiredString(aggregate['field'], 'SEARCH_AGGREGATION_INVALID');
      if (operation === 'group_count' && (field === undefined || !fields.has(field))) {
        return failure('SEARCH_AGGREGATION_FIELD_INVALID');
      }
      if (operation === 'count' && field !== undefined) {
        return failure('SEARCH_AGGREGATION_FIELD_INVALID');
      }
      return {
        alias,
        operation,
        ...(field === undefined ? {} : { field }),
      };
    },
  );
  if (new Set(aggregations.map(({ alias }) => alias)).size !== aggregations.length) {
    return failure('SEARCH_AGGREGATION_ALIAS_DUPLICATE');
  }
  return {
    aggregations,
    entity,
    filters,
    limit: safeInteger(query['limit'], 1, 100, 'SEARCH_LIMIT_INVALID'),
    page: safeInteger(query['page'], 1, 10_000, 'SEARCH_PAGE_INVALID'),
    select,
    sort,
  };
}

function compare(left: JsonValue | undefined, right: JsonValue | undefined): number {
  return scalarString(left).localeCompare(scalarString(right), 'zh-CN');
}

function scalarString(value: JsonValue | undefined): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return `${value}`;
  return failure('SEARCH_RUNTIME_VALUE_INVALID');
}

function matches(record: DemoRecord, query: ValidatedBusinessSearchQuery): boolean {
  return query.filters.every(({ field, operator, value }) => {
    const actual = record[field];
    if (operator === 'eq') return actual === value;
    if (operator === 'contains') {
      return scalarString(actual)
        .toLocaleLowerCase()
        .includes(scalarString(value).toLocaleLowerCase());
    }
    if (operator === 'on_date') return scalarString(actual) === value;
    if (operator === 'gte') return compare(actual, value) >= 0;
    if (operator === 'lte') return compare(actual, value) <= 0;
    const range = parseJsonObject(value);
    return compare(actual, range['from']) >= 0 && compare(actual, range['to']) <= 0;
  });
}

export interface BusinessSearchResponse extends JsonObject {
  readonly aggregations: JsonObject;
  readonly entity: SearchEntity;
  readonly limit: number;
  readonly page: number;
  readonly rows: JsonObject[];
  readonly total: number;
}

/** Aggregations intentionally run on every filtered row before pagination. */
export function executeBusinessSearch(query: ValidatedBusinessSearchQuery): BusinessSearchResponse {
  const source = query.entity === 'customer' ? customers : users;
  const filtered = source.filter((record) => matches(record, query));
  const sorted = [...filtered].sort((left, right) => {
    for (const order of query.sort) {
      const result = compare(left[order.field], right[order.field]);
      if (result !== 0) return order.direction === 'asc' ? result : -result;
    }
    return 0;
  });
  const offset = (query.page - 1) * query.limit;
  const rows = sorted
    .slice(offset, offset + query.limit)
    .map((record) =>
      Object.fromEntries(query.select.map((field) => [field, record[field] ?? null])),
    );
  const aggregations: JsonObject = {};
  for (const aggregate of query.aggregations) {
    if (aggregate.operation === 'count') {
      aggregations[aggregate.alias] = filtered.length;
      continue;
    }
    const groups: JsonObject = {};
    for (const record of filtered) {
      const key = scalarString(record[aggregate.field ?? '']) || 'unknown';
      groups[key] = typeof groups[key] === 'number' ? groups[key] + 1 : 1;
    }
    aggregations[aggregate.alias] = groups;
  }
  return {
    aggregations,
    entity: query.entity,
    limit: query.limit,
    page: query.page,
    rows,
    total: filtered.length,
  };
}
