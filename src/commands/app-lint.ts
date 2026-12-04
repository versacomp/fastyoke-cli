import { lint, type Finding, type LintProfile } from '@fastyoke/lang';
import { ensureLang, errorCount, formatFindings, formatReport, readSource } from '../lang/load.js';

export const LINT_PROFILES: readonly LintProfile[] = ['cli', 'tenant', 'draft', 'clinical'] as const;

export interface AppLintOpts {
  /** `cli` (the default), `tenant`, `draft`, or `clinical`. */
  profile?: string;
  /** Emit the findings as JSON on stdout. */
  json: boolean;
  cwd: string;
}

export interface AppLintResult {
  file: string;
  profile: LintProfile;
  findings: Finding[];
  errors: number;
}

/**
 * `fy app lint [file.yoke] [--profile cli|tenant|draft|clinical] [--json]` — the
 * ruleset's findings over a source (`app.yoke` by default). Human text goes
 * to stderr, one line per finding with its fix beneath; `--json` puts
 * `{ file, profile, findings, errors }` on stdout. A source that does not
 * compile throws with the compiler's report. The caller exits 1 when any
 * finding is an error.
 */
export async function runAppLint(opts: AppLintOpts, file = 'app.yoke'): Promise<AppLintResult> {
  const cwd = opts.cwd || process.cwd();
  const profile = (opts.profile ?? 'cli') as LintProfile;
  if (!LINT_PROFILES.includes(profile)) {
    throw new Error(`unknown lint profile '${profile}'; use one of ${LINT_PROFILES.join(', ')}`);
  }
  const { source } = await readSource(file, cwd);
  await ensureLang();
  const result = lint(source, profile);
  if (!result.ok) throw new Error(formatReport(result.report, file, source));
  const errors = errorCount(result.findings);
  const out: AppLintResult = { file, profile, findings: result.findings, errors };
  if (opts.json) {
    process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
  } else if (result.findings.length === 0) {
    process.stderr.write(`✓ ${file}: no findings under ${profile}\n`);
  } else {
    process.stderr.write(`${formatFindings(result.findings, file, source)}\n`);
    process.stderr.write(
      `${result.findings.length} finding${result.findings.length === 1 ? '' : 's'} under ${profile}` +
        (errors > 0 ? ` (${errors} error${errors === 1 ? '' : 's'})` : '') +
        '\n',
    );
  }
  return out;
}
