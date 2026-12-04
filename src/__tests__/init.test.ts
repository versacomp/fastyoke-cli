import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm, readFile, readdir, writeFile, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInit } from '../commands/init.js';

let tmp: string;

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'fy-init-test-'));
});

afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

async function listAll(dir: string, prefix = ''): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${e.name}` : e.name;
    if (e.isDirectory()) {
      out.push(...(await listAll(join(dir, e.name), rel)));
    } else {
      out.push(rel);
    }
  }
  return out.sort();
}

describe('runInit', () => {
  it('default_template_is_extension', async () => {
    const target = join(tmp, 'my-ext');
    await runInit({ name: 'my-ext', template: 'extension', cwd: tmp });
    const files = await listAll(target);
    expect(files).toContain('manifest.json');
    expect(files).toContain('src/index.tsx');
  });

  it('nextjs_branch_writes_expected_file_set', async () => {
    const target = join(tmp, 'my-app');
    await runInit({ name: 'my-app', template: 'nextjs', cwd: tmp });
    const files = await listAll(target);
    const expected = [
      '.env.local.example',
      '.gitignore',
      'README.md',
      'next.config.mjs',
      'package.json',
      'postcss.config.mjs',
      'src/app/forms/[token]/FormView.tsx',
      'src/app/forms/[token]/SubmissionResult.tsx',
      'src/app/forms/[token]/page.tsx',
      'src/app/globals.css',
      'src/app/layout.tsx',
      'src/app/page.tsx',
      'src/lib/fastyoke.ts',
      'src/lib/form-actions.ts',
      'tailwind.config.ts',
      'tsconfig.json',
    ];
    expect(files).toEqual(expected);
    const pkg = JSON.parse(await readFile(join(target, 'package.json'), 'utf8'));
    expect(pkg.name).toBe('my-app');
  });

  it('unknown_template_rejects', async () => {
    await expect(
      runInit({ name: 'x', template: 'angular', cwd: tmp }),
    ).rejects.toThrow(/unknown template/i);
  });

  it('nextjs_target_dir_non_empty_rejects', async () => {
    const target = join(tmp, 'occupied');
    await runInit({ name: 'occupied', template: 'nextjs', cwd: tmp });
    // Second invocation must refuse rather than clobber.
    await expect(
      runInit({ name: 'occupied', template: 'nextjs', cwd: tmp }),
    ).rejects.toThrow(/refusing to overwrite/i);
  });
});

describe('runInit --template vite-spa', () => {
  it('writes_the_expected_file_tree', async () => {
    const tmp = await mkdtemp(join(tmpdir(), 'fy-vite-spa-init-'));
    try {
      await runInit({ name: 'app', template: 'vite-spa', cwd: tmp });
      const project = join(tmp, 'app');
      const expected = [
        'package.json',
        'tsconfig.json',
        'vite.config.ts',
        'tailwind.config.ts',
        'postcss.config.js',
        '.gitignore',
        '.env.local.example',
        'index.html',
        'README.md',
        'public/_headers',
        'src/main.tsx',
        'src/index.css',
        'src/App.tsx',
        'src/AuthedApp.tsx',
        'src/LoginScreen.tsx',
        'src/auth.ts',
        'src/useAuth.ts',
        'src/authFetcher.ts',
        'src/features/ContactsPage.tsx',
        'src/features/FilesPanel.tsx',
        'src/features/JobsViewer.tsx',
      ];
      for (const rel of expected) {
        await access(join(project, rel));
      }
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it('rejects_unknown_template_string', async () => {
    await expect(
      runInit({ name: 'app', template: 'nope' as unknown as 'extension' }),
    ).rejects.toThrow(/unknown template/);
  });
});
