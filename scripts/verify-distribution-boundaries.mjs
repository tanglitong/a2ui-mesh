import { execFileSync } from 'node:child_process';
import { access, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const demoPackageName = '@a2ui-mesh/react-demo';
const forbiddenBusinessPattern =
  /apps\/react-demo|@a2ui-mesh\/react-demo|food[-_]order|business[-_]search|customer[-_]profile|customer|department/i;

function assert(condition, message) {
  if (!condition) throw new Error(`distribution boundary failed: ${message}`);
}

async function exists(relativePath) {
  try {
    await access(path.join(root, relativePath));
    return true;
  } catch {
    return false;
  }
}

async function readJson(relativePath) {
  return JSON.parse(await readFile(path.join(root, relativePath), 'utf8'));
}

async function filesBelow(relativeRoot) {
  const absoluteRoot = path.join(root, relativeRoot);
  const entries = await readdir(absoluteRoot, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const relativePath = path.join(relativeRoot, entry.name);
    if (entry.isDirectory()) files.push(...(await filesBelow(relativePath)));
    else if (entry.isFile()) files.push(relativePath);
  }
  return files.sort();
}

async function distributionRoots() {
  const roots = ['apps/mesh-gateway'];
  for (const entry of await readdir(path.join(root, 'packages'), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const relativePath = `packages/${entry.name}`;
    if (await exists(`${relativePath}/package.json`)) roots.push(relativePath);
  }
  return roots.sort();
}

function dependencyNames(manifest) {
  return Object.keys({
    ...(manifest.dependencies ?? {}),
    ...(manifest.optionalDependencies ?? {}),
    ...(manifest.peerDependencies ?? {}),
  });
}

function dryRunPack(relativeRoot) {
  const output = execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
    cwd: path.join(root, relativeRoot),
    encoding: 'utf8',
  });
  const result = JSON.parse(output)[0];
  assert(result !== undefined, `${relativeRoot} produced no npm pack result`);
  return result.files.map(({ path: filePath }) => filePath).sort();
}

const workspace = await readFile(path.join(root, 'pnpm-workspace.yaml'), 'utf8');
assert(!workspace.includes('scenario-packs'), 'scenario-packs remains a workspace source');
assert(!(await exists('scenario-packs')), 'retired scenario-packs directory still exists');

for (const retiredRoot of [
  'apps/reference-reuse-project-b',
  'apps/reference-vue-element',
  'prototypes/food-order-ux-v1',
]) {
  assert(!(await exists(retiredRoot)), `${retiredRoot} survived neutral conformance migration`);
}

const demoManifest = await readJson('apps/react-demo/package.json');
assert(demoManifest.private === true, 'React demo is not private');
assert(demoManifest.exports === undefined, 'React demo exposes a package export');
assert(demoManifest.files === undefined, 'React demo declares publishable files');
assert(demoManifest.publishConfig === undefined, 'React demo declares publish configuration');

const demoApp = await readFile(path.join(root, 'apps/react-demo/src/app/App.tsx'), 'utf8');
assert(
  demoApp.includes('<DynamicConversationSurface') && !demoApp.includes('ConversationExperience'),
  'React demo must mount the single Dynamic V2 conversation surface',
);
for (const demoBackend of ['apps/demo-gateway', 'apps/demo-business-api']) {
  assert(await exists(demoBackend), `${demoBackend} is required by the private three-service Demo`);
}

const roots = await distributionRoots();
const manifests = new Map();
const packageRoots = new Map();
for (const relativeRoot of roots) {
  const manifest = await readJson(`${relativeRoot}/package.json`);
  manifests.set(relativeRoot, manifest);
  packageRoots.set(manifest.name, relativeRoot);
  assert(
    manifest.private === true,
    `${relativeRoot} must remain private before release activation`,
  );
  assert(
    JSON.stringify(manifest.files) ===
      JSON.stringify(['dist', '!dist/**/*.test.*', '!dist/.tsbuildinfo']),
    `${relativeRoot} does not restrict its future tarball to clean dist output`,
  );
  assert(
    !dependencyNames(manifest).includes(demoPackageName),
    `${relativeRoot} depends on the private React demo`,
  );

  const packedFiles = dryRunPack(relativeRoot);
  assert(
    packedFiles.some((filePath) => filePath.startsWith('dist/')),
    `${relativeRoot} has no dist`,
  );
  for (const filePath of packedFiles) {
    assert(!filePath.includes('.test.'), `${relativeRoot} packs test output ${filePath}`);
    assert(
      !filePath.endsWith('.tsbuildinfo'),
      `${relativeRoot} packs TypeScript cache ${filePath}`,
    );
    assert(!filePath.startsWith('src/'), `${relativeRoot} packs source ${filePath}`);
    assert(
      !forbiddenBusinessPattern.test(filePath),
      `${relativeRoot} packs business path ${filePath}`,
    );
    if (!filePath.startsWith('dist/')) continue;
    const content = await readFile(path.join(root, relativeRoot, filePath), 'utf8');
    assert(
      !forbiddenBusinessPattern.test(content),
      `${relativeRoot} packs demo-owned business content in ${filePath}`,
    );
  }

  for (const sourceFile of await filesBelow(`${relativeRoot}/src`)) {
    if (/\.test\.[cm]?[jt]sx?$/.test(sourceFile)) continue;
    const content = await readFile(path.join(root, sourceFile), 'utf8');
    assert(
      !forbiddenBusinessPattern.test(content),
      `${sourceFile} contains demo-owned business implementation`,
    );
  }
}

for (const relativeRoot of roots) {
  for (const sourceFile of await filesBelow(`${relativeRoot}/src`)) {
    if (/\.test\.[cm]?[jt]sx?$/.test(sourceFile)) continue;
    if (sourceFile === 'packages/contracts/src/fixtures.ts') continue;
    const content = await readFile(path.join(root, sourceFile), 'utf8');
    assert(
      !/parseFixedRecipeFixturePayload|FixedRecipeFixturePayload/.test(content),
      `${sourceFile} imports the deprecated fixed-page authoring name`,
    );
  }
}

function localDependencyClosure(rootPackage) {
  const closure = new Set([rootPackage]);
  const pending = [rootPackage];
  while (pending.length > 0) {
    const current = pending.pop();
    const manifest = manifests.get(current);
    assert(manifest !== undefined, `missing manifest for ${current}`);
    for (const dependencyName of dependencyNames(manifest)) {
      const dependencyRoot = packageRoots.get(dependencyName);
      if (dependencyRoot === undefined || closure.has(dependencyRoot)) continue;
      closure.add(dependencyRoot);
      pending.push(dependencyRoot);
    }
  }
  return closure;
}

const meshGatewayClosure = localDependencyClosure('apps/mesh-gateway');
assert(
  JSON.stringify([...meshGatewayClosure].sort()) ===
    JSON.stringify([
      'apps/mesh-gateway',
      'packages/contracts',
      'packages/conversation-runtime',
      'packages/generative-ui-core',
      'packages/platform-gateway',
      'packages/scenario-runtime',
    ]),
  `Mesh Gateway image context changed: ${[...meshGatewayClosure].sort().join(', ')}`,
);

const meshDockerfile = await readFile(path.join(root, 'deploy/mesh-gateway/Dockerfile'), 'utf8');
for (const requiredText of [
  'node:24.18.0-alpine',
  'pnpm@11.21.0',
  'apps/mesh-gateway',
  '@a2ui-mesh/mesh-gateway',
]) {
  assert(meshDockerfile.includes(requiredText), `Mesh Gateway Dockerfile misses ${requiredText}`);
}
for (const forbiddenText of [
  'apps/demo-gateway',
  'apps/demo-business-api',
  'packages/react-antd',
]) {
  assert(
    !meshDockerfile.includes(forbiddenText),
    `Mesh Gateway Dockerfile contains forbidden source ${forbiddenText}`,
  );
}

console.log('Distribution boundary verified.');
console.log(`- npm dry-run tarballs: ${roots.length}`);
console.log(`- Mesh Gateway image context: ${[...meshGatewayClosure].sort().join(', ')}`);
console.log('- private React demo exports: 0');
console.log('- private Demo entries: 2 active business routes with scenario-local conversations');
console.log('- deprecated fixed Recipe names in distributed runtime sources: 0');
