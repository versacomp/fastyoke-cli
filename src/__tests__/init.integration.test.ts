import { describe, it } from 'vitest';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { runInit } from '../commands/init.js';

const exec = promisify(execFile);

// Resolve npm/npx from the same node installation running vitest, so
// the integration test isn't affected by stale system binaries in PATH.
const nodeDir = dirname(process.execPath);
const npmBin = join(nodeDir, 'npm');
const npxBin = join(nodeDir, 'npx');

// Absolute path to the local @fastyoke/sdk source tree (already built).
// @fastyoke/sdk is not yet published to npm; the integration test points the
// generated package.json at the local build via a file: reference so that
// `npm install` doesn't need a registry hit for the SDK.
//
// Path: __tests__ → src → cli → worktree-root (3 levels up) → frontend/sdk
const thisFile = fileURLToPath(import.meta.url);
const localSdkPath = resolve(
  dirname(thisFile),
  '../../../frontend/sdk',
);

describe('fy init --template nextjs (integration)', () => {
  it.skipIf(process.env.SKIP_INTEGRATION === '1')(
    'scaffold_compiles_under_tsc',
    async () => {
      const tmp = await mkdtemp(join(tmpdir(), 'fy-nextjs-it-'));
      try {
        await runInit({ name: 'app', template: 'nextjs', cwd: tmp });
        const project = join(tmp, 'app');

        // Patch the generated package.json to use the local SDK build
        // instead of the registry entry (SDK is not yet published to npm).
        const pkgPath = join(project, 'package.json');
        const pkg = JSON.parse(await readFile(pkgPath, 'utf8')) as {
          dependencies: Record<string, string>;
        };
        pkg.dependencies['@fastyoke/sdk'] = `file:${localSdkPath}`;
        await writeFile(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');

        // Network install. ~30–60 s.
        await exec(npmBin, ['install', '--no-audit', '--no-fund'], {
          cwd: project,
          // 3-minute ceiling so a hanging registry doesn't wedge CI.
          timeout: 180_000,
        });

        try {
          await exec(npxBin, ['tsc', '--noEmit'], {
            cwd: project,
            timeout: 60_000,
          });
        } catch (e: unknown) {
          const err = e as { stdout?: string; stderr?: string; message?: string };
          throw new Error(
            `tsc --noEmit failed:\nstdout: ${err.stdout ?? ''}\nstderr: ${err.stderr ?? ''}\n${err.message ?? ''}`,
          );
        }
      } finally {
        await rm(tmp, { recursive: true, force: true });
      }
    },
    240_000,
  );
});
