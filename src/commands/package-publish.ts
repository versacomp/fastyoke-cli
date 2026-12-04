import { lint } from '@fastyoke/lang';
import { hubFromEnv, type HubClient } from '../hub.js';
import { compileOrThrow, errorCount, formatFindings, readSource } from '../lang/load.js';

export interface PackagePublishOpts {
  /** Exact version, for example `1.2`. A range is refused. */
  version: string;
  /** Compile and lint, but post nothing. */
  dryRun: boolean;
  url?: string;
  token?: string;
  json: boolean;
  cwd: string;
  /** For tests: a client that stands in for the hub. */
  hub?: HubClient;
}

export interface PackagePublishResult {
  slug: string;
  version: string;
  errors: number;
  /** Set when the listing was posted. */
  posted: boolean;
}

/**
 * `fy package publish <file.yoke> --version 1.2`.
 *
 * Wraps listing publish: the source must compile and lint before anything
 * is posted. The hub stores that source as the listing and the interface
 * derived from it. The package's entities are not installed into the tenant.
 */
export async function runPackagePublish(
  opts: PackagePublishOpts,
  file: string,
): Promise<PackagePublishResult> {
  if (opts.version === '' || /[\^~*\s]/.test(opts.version) || opts.version.includes('||')) {
    throw new PackageRefused('package/version: a package version is exact, not a range');
  }
  const cwd = opts.cwd || process.cwd();
  const { source } = await readSource(file, cwd);
  const doc = await compileOrThrow(source, file);
  const linted = lint(source, 'tenant');
  if (!linted.ok) throw new Error(`${file} does not compile`);
  // A bare `app hvac-core` compiles to `fastyoke.hvac-core`. The ruleset
  // reports that derived catalogue id; it is the listing id, not a defect.
  const blocking = linted.findings.filter(
    (finding) => finding.severity === 'error' && finding.rule !== 'meta/slug-shape',
  );
  const errors = errorCount(blocking);
  if (blocking.length > 0 && !opts.json) {
    process.stderr.write(`${formatFindings(blocking, file, source)}\n`);
  }
  const slug = doc.meta.slug;
  const result: PackagePublishResult = { slug, version: opts.version, errors, posted: false };
  if (errors > 0) {
    const line = `✗ ${file}: ${errors} error${errors === 1 ? '' : 's'} under tenant; not published`;
    if (opts.json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    else process.stderr.write(`${line}\n`);
    throw new PackageRefused(line);
  }
  if (opts.dryRun) {
    const line = `✓ ${file} compiles as ${slug}@${opts.version}; dry run, nothing posted`;
    if (opts.json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    else process.stderr.write(`${line}\n`);
    return result;
  }
  const hub = opts.hub ?? hubFromEnv({ url: opts.url, token: opts.token });
  await hub.postPackage({ version: opts.version, source });
  result.posted = true;
  const line = `✓ published ${slug}@${opts.version}`;
  if (opts.json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  else process.stderr.write(`${line}\n`);
  return result;
}

/** The refusal a caller turns into exit 1. */
export class PackageRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PackageRefused';
  }
}
