import { parseArtifactIdentity, type ArtifactIdentity } from './artifact.js';
import {
  ContractValidationError,
  expectArray,
  expectLiteral,
  expectRecord,
  expectString,
  expectStringArray,
} from './validation.js';

export interface CatalogComponentDefinition {
  component: string;
  schemaDefinition: string;
  requiredProps: string[];
  semanticProps: string[];
  rendererTarget: string;
  propMapping: string[];
}

export interface CatalogDefinition {
  catalogVersion: '1';
  catalogId: string;
  sourceSchema: ArtifactIdentity;
  componentOrder: string[];
  components: CatalogComponentDefinition[];
  security: {
    networkAccess: false;
    browserStorage: false;
    localFunctionCalls: false;
    actionExecution: 'standard_event_only';
  };
}

function parseComponentDefinition(value: unknown, path: string): CatalogComponentDefinition {
  const record = expectRecord(value, path, [
    'component',
    'schemaDefinition',
    'requiredProps',
    'semanticProps',
    'rendererTarget',
    'propMapping',
  ]);
  const requiredProps = expectStringArray(record['requiredProps'], `${path}/requiredProps`);
  const semanticProps = expectStringArray(record['semanticProps'], `${path}/semanticProps`);
  for (const required of requiredProps) {
    if (!semanticProps.includes(required)) {
      throw new ContractValidationError(
        `${path}/semanticProps`,
        `required prop ${required} is not semantic`,
      );
    }
  }
  return {
    component: expectString(record['component'], `${path}/component`),
    schemaDefinition: expectString(record['schemaDefinition'], `${path}/schemaDefinition`),
    requiredProps,
    semanticProps,
    rendererTarget: expectString(record['rendererTarget'], `${path}/rendererTarget`),
    propMapping: expectStringArray(record['propMapping'], `${path}/propMapping`),
  };
}

export function parseCatalogDefinition(value: unknown, path = '$'): CatalogDefinition {
  const record = expectRecord(value, path, [
    'catalogVersion',
    'catalogId',
    'sourceSchema',
    'componentOrder',
    'components',
    'security',
  ]);
  const componentOrder = expectStringArray(record['componentOrder'], `${path}/componentOrder`);
  const components = expectArray(record['components'], `${path}/components`).map(
    (component, index) => parseComponentDefinition(component, `${path}/components/${index}`),
  );
  if (
    JSON.stringify(componentOrder) !== JSON.stringify(components.map(({ component }) => component))
  ) {
    throw new ContractValidationError(path, 'component order does not match definitions');
  }
  const security = expectRecord(record['security'], `${path}/security`, [
    'networkAccess',
    'browserStorage',
    'localFunctionCalls',
    'actionExecution',
  ]);
  return {
    catalogVersion: expectLiteral(record['catalogVersion'], '1', `${path}/catalogVersion`),
    catalogId: expectString(record['catalogId'], `${path}/catalogId`),
    sourceSchema: parseArtifactIdentity(record['sourceSchema'], `${path}/sourceSchema`),
    componentOrder,
    components,
    security: {
      networkAccess: expectLiteral(
        security['networkAccess'],
        false,
        `${path}/security/networkAccess`,
      ),
      browserStorage: expectLiteral(
        security['browserStorage'],
        false,
        `${path}/security/browserStorage`,
      ),
      localFunctionCalls: expectLiteral(
        security['localFunctionCalls'],
        false,
        `${path}/security/localFunctionCalls`,
      ),
      actionExecution: expectLiteral(
        security['actionExecution'],
        'standard_event_only',
        `${path}/security/actionExecution`,
      ),
    },
  };
}
