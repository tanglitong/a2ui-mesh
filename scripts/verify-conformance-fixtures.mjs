import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { canonicalize } from 'json-canonicalize';
import {
  parseA2uiServerMessage,
  validateComponentGraph,
} from '../packages/contracts/dist/index.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixtureRoot = path.join(root, 'tests/fixtures/conformance');

async function readJson(relativePath) {
  return JSON.parse(await readFile(path.join(root, relativePath), 'utf8'));
}

function assert(condition, message) {
  if (!condition) throw new Error(`Conformance fixture verification failed: ${message}`);
}

function digest(value) {
  return createHash('sha256').update(canonicalize(value)).digest('hex');
}

const suite = await readJson('tests/fixtures/conformance/conformance-suite-v1.json');
const rendererFixtures = await readJson('tests/fixtures/conformance/renderer-checkpoints-v1.json');
assert(suite.payloadDigest === digest(suite.payload), 'suite payloadDigest mismatch');
assert(
  rendererFixtures.payloadDigest === digest(rendererFixtures.payload),
  'renderer fixture payloadDigest mismatch',
);
assert(
  suite.payload.rendererFixture.ref === rendererFixtures.ref &&
    suite.payload.rendererFixture.payloadDigest === rendererFixtures.payloadDigest,
  'suite does not bind the exact renderer fixture artifact',
);

const cases = suite.payload.cases;
const caseIds = cases.map(({ caseId }) => caseId);
assert(cases.length === 13, 'suite must remain bounded to exactly 13 cases');
assert(new Set(caseIds).size === caseIds.length, 'caseId values must be unique');
assert(
  JSON.stringify(caseIds) === JSON.stringify([...caseIds].sort()),
  'cases must be sorted by caseId',
);
assert(
  new Set(cases.map(({ caseId, purpose }) => `${caseId}:${purpose}`)).size === cases.length,
  'every case must have one uniquely identified purpose',
);
for (const fixtureCase of cases) {
  assert(
    JSON.stringify(fixtureCase.runtimes) === JSON.stringify(['react-antd', 'vue-element']),
    `${fixtureCase.caseId} must target the same React and Vue runtimes`,
  );
  assert(
    fixtureCase.expectedResult === (fixtureCase.kind === 'valid' ? 'pass' : 'fail_closed'),
    `${fixtureCase.caseId} result does not match its kind`,
  );
  assert(
    typeof fixtureCase.reasonCode === 'string' && fixtureCase.reasonCode.length > 0,
    `${fixtureCase.caseId} has no executable oracle reason`,
  );
}

const oracleCaseIds = suite.payload.oracleTests.flatMap(({ caseIds }) => caseIds).sort();
assert(
  JSON.stringify(oracleCaseIds) === JSON.stringify([...caseIds].sort()),
  'oracle tests must cover every case exactly once',
);
for (const oracle of suite.payload.oracleTests) {
  const testSource = await readFile(path.join(root, oracle.path), 'utf8');
  assert(
    testSource.includes('describe(') || testSource.includes('it('),
    `${oracle.path} is not executable`,
  );
}

for (const reused of suite.payload.reusedWireArtifacts) {
  const artifact = await readJson(reused.path);
  assert(
    artifact.ref === reused.ref && artifact.payloadDigest === reused.payloadDigest,
    `reused Wire artifact identity drifted: ${reused.path}`,
  );
  assert(artifact.payloadDigest === digest(artifact.payload), `${reused.path} digest mismatch`);
}

for (const checkpointFixture of rendererFixtures.payload.checkpoints) {
  const messages = checkpointFixture.operations.map((message, index) =>
    parseA2uiServerMessage(message, `${checkpointFixture.fixtureId}/operations/${index}`),
  );
  const create = messages.filter((message) => 'createSurface' in message);
  const components = messages.find((message) => 'updateComponents' in message);
  const data = messages.find((message) => 'updateDataModel' in message);
  assert(create.length === 1, `${checkpointFixture.fixtureId} must create one Surface`);
  assert(components !== undefined, `${checkpointFixture.fixtureId} has no component graph`);
  assert(data !== undefined, `${checkpointFixture.fixtureId} has no DataModel`);
  if (components === undefined || !('updateComponents' in components)) continue;
  validateComponentGraph(
    components.updateComponents.components,
    'root',
    new Set(['Button', 'Column', 'Text']),
  );
}

const localFixtureText = (
  await Promise.all(
    (await readdir(fixtureRoot))
      .filter((name) => name.endsWith('.json'))
      .map((name) => readFile(path.join(fixtureRoot, name), 'utf8')),
  )
)
  .join('\n')
  .toLowerCase();
for (const forbidden of [
  'food-order',
  'business-search',
  'customer-profile',
  'department',
  'payment',
  'dish',
  'customer',
  'user-search',
]) {
  assert(
    !localFixtureText.includes(forbidden),
    `business vocabulary leaked into fixtures: ${forbidden}`,
  );
}

for (const packageRoot of ['packages', 'apps']) {
  for (const name of await readdir(path.join(root, packageRoot))) {
    const manifestPath = path.join(root, packageRoot, name, 'package.json');
    let manifest;
    try {
      manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    } catch {
      continue;
    }
    assert(
      !JSON.stringify({ exports: manifest.exports, files: manifest.files }).includes(
        'tests/fixtures/conformance',
      ),
      `${packageRoot}/${name} publishes conformance fixtures`,
    );
  }
}

console.log(
  `Business-neutral conformance verified: ${cases.length} cases, ${rendererFixtures.payload.checkpoints.length} shared renderer checkpoints.`,
);
