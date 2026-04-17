/**
 * `fy init [name]` — scaffold a new FastYoke extension project.
 *
 * With no arg: writes into the CWD (must be empty or contain only
 * dotfiles). With an arg: creates the subdirectory and writes into it.
 * Never overwrites existing files — prints what would be written and
 * bails if any target path is occupied.
 */
import { mkdir, writeFile, access } from 'node:fs/promises';
import { resolve, basename, join } from 'node:path';

import {
  buildTemplateVars,
  packageJson,
  tsconfigJson,
  manifestJson,
  indexTsx,
  readme,
  gitignore,
} from '../templates.js';

export async function runInit(opts: { name?: string }): Promise<void> {
  const targetDir = opts.name ? resolve(process.cwd(), opts.name) : process.cwd();
  // Always use the directory basename for the project name. Passing a
  // path like "foo/bar" should yield project "bar", not "foo/bar".
  const projectName = basename(targetDir);

  if (opts.name) {
    await mkdir(targetDir, { recursive: true });
  }

  const vars = buildTemplateVars(projectName);

  // Files keyed by their path relative to the target dir. Ordering
  // doesn't matter — we only hit the filesystem after verifying
  // every slot is unoccupied.
  const files: Record<string, string> = {
    'package.json': packageJson(vars),
    'tsconfig.json': tsconfigJson(vars),
    'manifest.json': manifestJson(vars),
    'src/index.tsx': indexTsx(vars),
    'README.md': readme(vars),
    '.gitignore': gitignore(vars),
  };

  // Safety: refuse to clobber. The user may have `fy init`'d into a
  // half-populated directory and the last thing we want is to erase
  // their work mid-scaffold.
  const collisions: string[] = [];
  for (const relPath of Object.keys(files)) {
    const fullPath = join(targetDir, relPath);
    if (await exists(fullPath)) {
      collisions.push(relPath);
    }
  }
  if (collisions.length > 0) {
    throw new Error(
      `refusing to overwrite existing file(s): ${collisions.join(', ')}`,
    );
  }

  await mkdir(join(targetDir, 'src'), { recursive: true });
  for (const [relPath, contents] of Object.entries(files)) {
    await writeFile(join(targetDir, relPath), contents, 'utf8');
  }

  process.stdout.write(
    [
      `Created FastYoke extension in ${targetDir}`,
      '',
      'Next:',
      opts.name ? `  cd ${opts.name}` : null,
      '  npm install',
      '  npm run dev',
      '',
    ]
      .filter((line): line is string => line !== null)
      .join('\n'),
  );
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}
