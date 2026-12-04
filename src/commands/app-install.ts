import { lintDoc, type Finding } from '@fastyoke/lang';
import { hubFromEnv, type HubClient } from '../hub.js';
import { inlineSidecars } from '../lang/bundle.js';
import { compileOrThrow, errorCount, formatFindings, readSource } from '../lang/load.js';

export interface AppInstallOpts {
  /** Compile, bundle and lint, but post nothing. */
  dryRun: boolean;
  /** Install even when the ruleset reports errors. */
  force: boolean;
  url?: string;
  token?: string;
  /** Emit the summary as JSON on stdout. */
  json: boolean;
  cwd: string;
  /** For tests: a client that stands in for the hub. */
  hub?: HubClient;
  fetchImpl?: typeof fetch;
}

export interface AppInstallResult {
  slug: string;
  /** `create` (POST), `update` (PUT), or `none` on a dry run or a refusal. */
  action: 'create' | 'update' | 'none';
  findings: Finding[];
  errors: number;
  /** Sidecar paths whose source travelled with the document. */
  inlined: string[];
  /** The hub's install summary, when it was posted. */
  summary?: unknown;
}

/**
 * `fy app install <file.yoke> [--dry-run] [--force]` — compile the source,
 * inline its sidecar scripts, lint the document under `tenant`, and send
 * `{ …doc, source }` to the hub: `POST /tenant-yokes` for a new slug, `PUT
 * /tenant-yokes/:slug` when the tenant already has it. Errors in the
 * findings stop the install unless `--force`; warnings are shown and let
 * it through. `--dry-run` does everything but the request and needs no
 * hub.
 */
export async function runAppInstall(opts: AppInstallOpts, file: string): Promise<AppInstallResult> {
  const cwd = opts.cwd || process.cwd();
  const { path, source } = await readSource(file, cwd);
  const compiled = await compileOrThrow(source, file);
  const { doc, inlined, unsupported } = await inlineSidecars(compiled, path);
  const lint = lintDoc(doc, 'tenant');
  // A file in an SPA directory that is not a .ts/.tsx source is never
  // inlined (the hub would refuse it by name); it is an error here, before
  // anything is posted.
  let errors = errorCount(lint.findings) + unsupported.length;
  const slug = doc.meta.slug;

  if (lint.findings.length > 0 && !opts.json) {
    process.stderr.write(`${formatFindings(lint.findings, file, source)}\n`);
  }
  for (const path of unsupported) {
    if (!opts.json) {
      process.stderr.write(`${file}: error page/spa-unsupported-file: ${path} is not bundled; only .ts and .tsx sources are\n`);
    }
  }
  errors = Math.max(errors, 0);

  const result: AppInstallResult = { slug, action: 'none', findings: lint.findings, errors, inlined };
  if (errors > 0 && !opts.force) {
    finish(opts, result, `✗ ${file}: ${errors} error${errors === 1 ? '' : 's'} under tenant; not installed (pass --force to install anyway)`);
    throw new InstallRefused(result);
  }
  if (opts.dryRun) {
    finish(opts, result, `✓ ${file} compiles as ${slug}` + (inlined.length ? ` (${inlined.length} sidecar${inlined.length === 1 ? '' : 's'} inlined)` : '') + '; dry run, nothing posted');
    return result;
  }

  const hub = opts.hub ?? hubFromEnv({ url: opts.url, token: opts.token, fetchImpl: opts.fetchImpl });
  const payload = { ...doc, source };
  const existing = await hub.getTenantYoke(slug);
  if (existing) {
    result.summary = await hub.putTenantYoke(slug, payload);
    result.action = 'update';
    finish(opts, result, `✓ updated ${slug}`);
  } else {
    result.summary = await hub.postTenantYoke(payload);
    result.action = 'create';
    finish(opts, result, `✓ installed ${slug}`);
  }
  return result;
}

/** The refusal a caller turns into exit 1: the result is on it. */
export class InstallRefused extends Error {
  readonly result: AppInstallResult;
  constructor(result: AppInstallResult) {
    super(`${result.slug}: ${result.errors} ruleset error${result.errors === 1 ? '' : 's'}; not installed`);
    this.name = 'InstallRefused';
    this.result = result;
  }
}

function finish(opts: AppInstallOpts, result: AppInstallResult, line: string): void {
  if (opts.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    process.stderr.write(`${line}\n`);
  }
}
