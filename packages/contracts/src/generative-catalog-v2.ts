import catalogAuthority from './generative-semantic-catalog-v2.json' with { type: 'json' };

/**
 * Machine authoring source shared by the model projection, validators and both
 * renderer adapters.  Business systems may select these semantic capabilities
 * but never receive renderer-native AntD or Element Plus props.
 */
export const generativeSemanticCatalogV2Authority = catalogAuthority;
