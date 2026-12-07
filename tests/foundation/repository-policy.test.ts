import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

async function read(relativePath: string): Promise<string> {
  return readFile(new URL(`../../${relativePath}`, import.meta.url), 'utf8');
}

describe('engineering foundation', () => {
  it('pins the repository identity and package manager', async () => {
    const packageJson = JSON.parse(await read('package.json')) as {
      name: string;
      packageManager: string;
      private: boolean;
    };

    expect(packageJson).toMatchObject({
      name: 'a2ui-mesh',
      packageManager: 'pnpm@11.21.0',
      private: true,
    });
  });

  it('keeps the UX prototype outside the production workspace', async () => {
    const workspace = await read('pnpm-workspace.yaml');

    expect(workspace).not.toContain('prototypes/');
    expect(workspace).toContain('packages/*');
    expect(workspace).toContain('apps/*');
  });

  it('excludes generated and secret-bearing files from Git', async () => {
    const gitignore = await read('.gitignore');

    for (const entry of ['node_modules/', 'dist/', 'coverage/', '.env', '.DS_Store']) {
      expect(gitignore).toContain(entry);
    }
  });
});
