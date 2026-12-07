import {
  digestJson,
  parseJsonObject,
  type ArtifactIdentity,
  type JsonObject,
} from '@a2ui-mesh/contracts';

export interface EvidenceBoundPublicSummary {
  readonly evidence: ArtifactIdentity;
  readonly publicText: string;
  readonly sourceUiDataPayloadDigest: string;
}

function resultTotal(uiData: JsonObject): number {
  const total = uiData['total'];
  if (!Number.isSafeInteger(total) || Number(total) < 0) {
    throw new Error('PUBLIC_SUMMARY_SOURCE_INVALID');
  }
  return Number(total);
}

function entityLabel(entity: unknown): string {
  if (entity === 'user') return '用户';
  if (entity === 'customer') return '客户';
  if (entity === 'menu_item') return '菜品';
  return '业务';
}

function foodSummary(uiData: JsonObject, total: number): string {
  const entity = uiData['entity'];
  if (entity === 'menu_item') return `菜单查询完成，共有 ${total} 道可选菜品。`;
  if (entity === 'menu_item_detail') {
    const item = uiData['item'];
    const name =
      item !== null &&
      typeof item === 'object' &&
      !Array.isArray(item) &&
      typeof item['name'] === 'string'
        ? item['name']
        : '菜品';
    return `已读取${name}的可选口味和份数。`;
  }
  if (entity === 'food_quote') {
    const quote =
      uiData['quote'] ?? (Array.isArray(uiData['rows']) ? uiData['rows'][0] : undefined);
    if (quote === null || typeof quote !== 'object' || Array.isArray(quote)) {
      throw new Error('PUBLIC_SUMMARY_SOURCE_INVALID');
    }
    const dishName = quote['dishName'];
    const totalMinor = quote['totalMinor'];
    const currency = quote['currency'];
    if (
      typeof dishName !== 'string' ||
      !Number.isSafeInteger(totalMinor) ||
      typeof currency !== 'string'
    ) {
      // Older authorized quote projections may intentionally omit display facts. A generic
      // evidence-bound statement is safe; copying a Provider-invented amount is not.
      return '权威报价已生成，请确认界面中的报价信息。';
    }
    return `已生成${dishName}的权威报价：${currency} ${(Number(totalMinor) / 100).toFixed(2)}。`;
  }
  return `业务读取完成，共返回 ${total} 条结果。`;
}

/**
 * Derives public prose from the exact authorized UI projection rather than Provider-authored text.
 * The payload commits to the full projection and normalized query without copying either into the
 * public message or the model projection.
 */
export async function createEvidenceBoundPublicSummary(input: {
  readonly normalizedInput: JsonObject;
  readonly toolId: string;
  readonly toolInvocation: ArtifactIdentity;
  readonly uiData: JsonObject;
}): Promise<EvidenceBoundPublicSummary> {
  const uiData = parseJsonObject(input.uiData);
  const total = resultTotal(uiData);
  const publicText =
    input.toolId === 'business.search'
      ? total === 0
        ? `查询完成，未找到符合条件的${entityLabel(uiData['entity'])}数据。`
        : `查询完成，共找到 ${total} 条${entityLabel(uiData['entity'])}数据。`
      : foodSummary(uiData, total);
  const sourceUiDataPayloadDigest = await digestJson(uiData);
  const payload = {
    normalizedInputPayloadDigest: await digestJson(input.normalizedInput),
    publicText,
    sourceUiDataPayloadDigest,
    summaryVersion: '1',
    toolId: input.toolId,
    toolInvocation: {
      payloadDigest: input.toolInvocation.payloadDigest,
      ref: input.toolInvocation.ref,
    },
    total,
  };
  const payloadDigest = await digestJson(payload);
  return {
    evidence: {
      payloadDigest,
      ref: `urn:a2ui-mesh:demo:public-summary:${input.toolId}:${payloadDigest}`,
    },
    publicText,
    sourceUiDataPayloadDigest,
  };
}
