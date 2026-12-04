/**
 * `fy init [name] [--template <kind>]` — scaffold a new project.
 *
 * `--template extension` (default): existing FastYoke extension scaffold.
 * `--template nextjs`:               standalone Next.js consumer app.
 * `--template vite-spa`:             standalone Vite + React + SDK SPA
 *                                    for Cloudflare Pages.
 *
 * With no name arg: writes into the CWD (must be empty or contain only
 * dotfiles). With a name arg: creates the subdirectory and writes into
 * it. Never overwrites existing files.
 */
import { mkdir, writeFile, access } from 'node:fs/promises';
import { resolve, basename, join, dirname } from 'node:path';

import {
  buildTemplateVars,
  packageJson,
  tsconfigJson,
  manifestJson,
  indexTsx,
  readme,
  gitignore,
} from '../templates.js';

import {
  buildNextjsTemplateVars,
  nextjsPackageJson,
  tsconfigJson as nextTsconfig,
  nextConfigMjs,
  tailwindConfigTs,
  postcssConfigMjs,
  envLocalExample,
  gitignore as nextGitignore,
  readme as nextReadme,
  layoutTsx,
  landingPageTsx,
  globalsCss,
  formsTokenPageTsx,
  formViewTsx,
  submissionResultTsx,
  fastyokeLibTs,
  formActionsTs,
} from '../templates-nextjs.js';

import {
  buildViteSpaTemplateVars,
  viteSpaPackageJson,
  tsconfigJson as viteSpaTsconfig,
  viteConfigTs,
  tailwindConfigTs as viteSpaTailwindConfig,
  postcssConfigJs,
  gitignore as viteSpaGitignore,
  envLocalExample as viteSpaEnvLocalExample,
  indexHtml as viteSpaIndexHtml,
  publicHeaders as viteSpaPublicHeaders,
  mainTsx,
  indexCss,
  authTs,
  authFetcherTs,
  useAuthTs,
  loginScreenTsx,
  appTsx,
  authedAppTsx,
  contactsPageTsx,
  filesPanelTsx,
  jobsViewerTsx,
  readme as viteSpaReadme,
} from '../templates-vite-spa.js';

const VALID_TEMPLATES = ['extension', 'nextjs', 'vite-spa'] as const;
type Template = (typeof VALID_TEMPLATES)[number];

interface RunInitOpts {
  name?: string;
  template: string;
  /** Optional override for tests; defaults to `process.cwd()`. */
  cwd?: string;
}

export async function runInit(opts: RunInitOpts): Promise<void> {
  if (!VALID_TEMPLATES.includes(opts.template as Template)) {
    throw new Error(
      `fy: unknown template '${opts.template}'. Valid templates: ${VALID_TEMPLATES.join(', ')}.`,
    );
  }
  const cwd = opts.cwd ?? process.cwd();
  const targetDir = opts.name ? resolve(cwd, opts.name) : cwd;
  const projectName = basename(targetDir);

  if (opts.name) {
    await mkdir(targetDir, { recursive: true });
  }

  let files: Record<string, string>;
  if (opts.template === 'nextjs') {
    files = buildNextjsFiles(projectName);
  } else if (opts.template === 'vite-spa') {
    files = buildViteSpaFiles(projectName);
  } else {
    files = buildExtensionFiles(projectName);
  }

  const collisions: string[] = [];
  for (const relPath of Object.keys(files)) {
    if (await exists(join(targetDir, relPath))) {
      collisions.push(relPath);
    }
  }
  if (collisions.length > 0) {
    throw new Error(`refusing to overwrite existing file(s): ${collisions.join(', ')}`);
  }

  for (const [relPath, contents] of Object.entries(files)) {
    const fullPath = join(targetDir, relPath);
    await mkdir(dirname(fullPath), { recursive: true });
    await writeFile(fullPath, contents, 'utf8');
  }

  printNextSteps(opts, targetDir);
}

function buildExtensionFiles(projectName: string): Record<string, string> {
  const vars = buildTemplateVars(projectName);
  return {
    'package.json': packageJson(vars),
    'tsconfig.json': tsconfigJson(vars),
    'manifest.json': manifestJson(vars),
    'src/index.tsx': indexTsx(vars),
    'README.md': readme(vars),
    '.gitignore': gitignore(vars),
  };
}

function buildNextjsFiles(projectName: string): Record<string, string> {
  const vars = buildNextjsTemplateVars(projectName);
  return {
    'package.json': nextjsPackageJson(vars),
    'tsconfig.json': nextTsconfig(),
    'next.config.mjs': nextConfigMjs(),
    'tailwind.config.ts': tailwindConfigTs(),
    'postcss.config.mjs': postcssConfigMjs(),
    '.env.local.example': envLocalExample(),
    '.gitignore': nextGitignore(),
    'README.md': nextReadme(vars),
    'src/app/layout.tsx': layoutTsx(),
    'src/app/page.tsx': landingPageTsx(),
    'src/app/globals.css': globalsCss(),
    'src/app/forms/[token]/page.tsx': formsTokenPageTsx(),
    'src/app/forms/[token]/FormView.tsx': formViewTsx(),
    'src/app/forms/[token]/SubmissionResult.tsx': submissionResultTsx(),
    'src/lib/fastyoke.ts': fastyokeLibTs(),
    'src/lib/form-actions.ts': formActionsTs(),
  };
}

function buildViteSpaFiles(projectName: string): Record<string, string> {
  const vars = buildViteSpaTemplateVars(projectName);
  return {
    'package.json': viteSpaPackageJson(vars),
    'tsconfig.json': viteSpaTsconfig(),
    'vite.config.ts': viteConfigTs(),
    'tailwind.config.ts': viteSpaTailwindConfig(),
    'postcss.config.js': postcssConfigJs(),
    '.gitignore': viteSpaGitignore(),
    '.env.local.example': viteSpaEnvLocalExample(),
    'index.html': viteSpaIndexHtml(vars),
    'README.md': viteSpaReadme(vars),
    'public/_headers': viteSpaPublicHeaders(),
    'src/main.tsx': mainTsx(),
    'src/index.css': indexCss(),
    'src/App.tsx': appTsx(),
    'src/AuthedApp.tsx': authedAppTsx(),
    'src/LoginScreen.tsx': loginScreenTsx(),
    'src/auth.ts': authTs(),
    'src/useAuth.ts': useAuthTs(),
    'src/authFetcher.ts': authFetcherTs(),
    'src/features/ContactsPage.tsx': contactsPageTsx(),
    'src/features/FilesPanel.tsx': filesPanelTsx(),
    'src/features/JobsViewer.tsx': jobsViewerTsx(),
  };
}

function printNextSteps(opts: RunInitOpts, targetDir: string): void {
  let lines: (string | null)[];
  if (opts.template === 'nextjs') {
    lines = [
      `Created FastYoke Next.js app in ${targetDir}`,
      '',
      'Next:',
      opts.name ? `  cd ${opts.name}` : null,
      '  cp .env.local.example .env.local  # then edit FASTYOKE_TENANT_URL',
      '  npm install',
      '  npm run dev',
      '',
    ];
  } else if (opts.template === 'vite-spa') {
    lines = [
      `Created FastYoke Vite SPA in ${targetDir}`,
      '',
      'Next:',
      opts.name ? `  cd ${opts.name}` : null,
      '  cp .env.local.example .env.local  # then edit VITE_FASTYOKE_API_URL',
      '  npm install',
      '  npm run dev',
      '',
    ];
  } else {
    lines = [
      `Created FastYoke extension in ${targetDir}`,
      '',
      'Next:',
      opts.name ? `  cd ${opts.name}` : null,
      '  npm install',
      '  npm run dev',
      '',
    ];
  }
  process.stdout.write(lines.filter((l): l is string => l !== null).join('\n'));
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}
