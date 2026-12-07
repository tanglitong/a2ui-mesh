import { parseJsonObject, type JsonObject } from '@a2ui-mesh/contracts';

const menuPreferenceTags = ['beef', 'high_protein', 'light', 'vegetarian'] as const;
type MenuPreferenceTag = (typeof menuPreferenceTags)[number];

/**
 * Model-facing READ input. Natural language is converted into this bounded business query rather
 * than being forwarded to the deterministic API as a fragile substring.
 */
export const menuListToolJsonSchema: JsonObject = {
  type: 'object',
  additionalProperties: false,
  properties: {
    servings: {
      description: 'Desired supported portion count; omit when the user did not specify it.',
      type: 'integer',
      minimum: 1,
      maximum: 4,
    },
    spicy: {
      description: 'Set true only when the user wants a dish that supports a spicy choice.',
      type: 'boolean',
    },
    tags: {
      description: 'Optional normalized menu preferences; never copy the original user sentence.',
      type: 'array',
      uniqueItems: true,
      maxItems: menuPreferenceTags.length,
      items: { enum: [...menuPreferenceTags] },
    },
  },
};

export interface MenuItem extends JsonObject {
  readonly dishId: string;
  readonly name: string;
  readonly description: string;
  readonly priceMinor: number;
  readonly spicyLevels: string[];
  readonly portions: number[];
  readonly tags: string[];
}

const menu: MenuItem[] = [
  {
    description: '鸡丁、花生与干辣椒，咸鲜微甜。',
    dishId: 'dish-kung-pao',
    name: '宫保鸡丁',
    portions: [1, 2, 3],
    priceMinor: 3200,
    spicyLevels: ['不辣', '微辣', '中辣', '特辣'],
    tags: ['川味', '下饭', '可调辣度'],
  },
  {
    description: '牛肉、青椒与黑胡椒快炒。',
    dishId: 'dish-pepper-beef',
    name: '黑椒牛柳',
    portions: [1, 2, 3],
    priceMinor: 4200,
    spicyLevels: ['不辣', '微辣'],
    tags: ['牛肉', '高蛋白'],
  },
  {
    description: '番茄汤底、时蔬与嫩豆腐。',
    dishId: 'dish-tomato-tofu',
    name: '番茄豆腐煲',
    portions: [1, 2, 3, 4],
    priceMinor: 2800,
    spicyLevels: ['不辣'],
    tags: ['素食', '清淡'],
  },
];

function itemFor(dishId: unknown): MenuItem {
  if (typeof dishId !== 'string') throw new Error('FOOD_DISH_ID_REQUIRED');
  const item = menu.find((candidate) => candidate.dishId === dishId);
  if (item === undefined) throw new Error('FOOD_DISH_NOT_FOUND');
  return item;
}

export function validateFoodReadInput(toolId: string, input: unknown): JsonObject {
  const value = parseJsonObject(input);
  if (toolId === 'menu.list') {
    const allowed = ['servings', 'spicy', 'tags'];
    if (Object.keys(value).some((key) => !allowed.includes(key))) {
      throw new Error('FOOD_MENU_INPUT_INVALID');
    }
    if (
      (value['servings'] !== undefined &&
        (!Number.isInteger(value['servings']) ||
          Number(value['servings']) < 1 ||
          Number(value['servings']) > 4)) ||
      (value['spicy'] !== undefined && typeof value['spicy'] !== 'boolean') ||
      (value['tags'] !== undefined &&
        (!Array.isArray(value['tags']) ||
          new Set(value['tags']).size !== value['tags'].length ||
          value['tags'].some(
            (tag) =>
              typeof tag !== 'string' || !menuPreferenceTags.includes(tag as MenuPreferenceTag),
          )))
    ) {
      throw new Error('FOOD_MENU_INPUT_INVALID');
    }
    return value;
  }
  if (toolId === 'menu.detail') {
    if (Object.keys(value).length !== 1 || typeof value['dishId'] !== 'string') {
      throw new Error('FOOD_DETAIL_INPUT_INVALID');
    }
    return value;
  }
  if (toolId === 'quote.calculate') {
    const keys = ['dishId', 'quantity', 'spicyLevel'];
    if (
      Object.keys(value).some((key) => !keys.includes(key)) ||
      keys.some((key) => value[key] === undefined) ||
      typeof value['dishId'] !== 'string' ||
      typeof value['spicyLevel'] !== 'string' ||
      !Number.isInteger(value['quantity'])
    ) {
      throw new Error('FOOD_QUOTE_INPUT_INVALID');
    }
    return value;
  }
  throw new Error('FOOD_TOOL_UNKNOWN');
}

/** Deterministic traditional REST-domain behavior used behind the Demo Gateway READ tools. */
export function executeFoodRead(toolId: string, input: JsonObject): JsonObject {
  if (toolId === 'menu.list') {
    const servings =
      typeof input['servings'] === 'number' ? Math.trunc(input['servings']) : undefined;
    const spicy = input['spicy'] === true;
    const tags = Array.isArray(input['tags']) ? (input['tags'] as MenuPreferenceTag[]) : [];
    const rows = menu.filter(
      (item) =>
        (servings === undefined || item.portions.includes(servings)) &&
        (!spicy || item.spicyLevels.some((level) => level !== '不辣')) &&
        tags.every((tag) =>
          tag === 'vegetarian'
            ? item.tags.includes('素食')
            : tag === 'beef'
              ? item.tags.includes('牛肉')
              : tag === 'high_protein'
                ? item.tags.includes('高蛋白')
                : item.tags.includes('清淡'),
        ),
    );
    return { entity: 'menu_item', rows, total: rows.length };
  }
  const item = itemFor(input['dishId']);
  if (toolId === 'menu.detail') return { entity: 'menu_item_detail', rows: [item], total: 1 };
  if (toolId === 'quote.calculate') {
    const quantity = Number(input['quantity']);
    const spicyLevel = input['spicyLevel'];
    if (typeof spicyLevel !== 'string') throw new Error('FOOD_CUSTOMIZATION_INVALID');
    if (!item.portions.includes(quantity) || !item.spicyLevels.includes(spicyLevel)) {
      throw new Error('FOOD_CUSTOMIZATION_INVALID');
    }
    return {
      entity: 'food_quote',
      rows: [
        {
          dishId: item.dishId,
          dishName: item.name,
          quantity,
          spicyLevel,
          totalMinor: item.priceMinor * quantity,
          currency: 'CNY',
          quoteRef: `quote:${item.dishId}:${quantity}:${spicyLevel}`,
        },
      ],
      total: 1,
    };
  }
  throw new Error('FOOD_TOOL_UNKNOWN');
}
