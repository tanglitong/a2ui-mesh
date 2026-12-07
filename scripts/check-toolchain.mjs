import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const expected = JSON.parse(
  readFileSync(new URL('../toolchain.lock.json', import.meta.url), 'utf8'),
);
const packageManagerOnly = process.argv.includes('--package-manager');

if (packageManagerOnly) {
  const userAgent = process.env.npm_config_user_agent ?? '';
  if (!userAgent.startsWith(`pnpm/${expected.pnpm}`)) {
    console.error(
      `Root installs require pnpm ${expected.pnpm}; received ${userAgent || 'unknown'}`,
    );
    process.exit(1);
  }
}

function commandVersion(command, args = ['--version']) {
  return execFileSync(command, args, { encoding: 'utf8' }).trim();
}

function normalizeVersion(value) {
  const match = value.match(/\d+\.\d+\.\d+/u);
  return match?.[0] ?? value;
}

const actual = {
  node: normalizeVersion(process.version),
  pnpm: normalizeVersion(commandVersion('pnpm')),
};

if (!packageManagerOnly) {
  actual.beads = normalizeVersion(commandVersion('bd', ['version']));
  actual.dolt = normalizeVersion(commandVersion('dolt', ['version']));
}

const mismatches = Object.entries(actual).filter(([name, version]) => expected[name] !== version);

if (mismatches.length > 0) {
  for (const [name, version] of mismatches) {
    console.error(`Toolchain mismatch: ${name} expected ${expected[name]}, received ${version}`);
  }
  process.exit(1);
}

console.log(
  `Toolchain verified: ${Object.entries(actual)
    .map(([name, version]) => `${name}=${version}`)
    .join(', ')}`,
);
