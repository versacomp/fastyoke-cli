import { writeFile } from 'node:fs/promises';
import { fmt } from '@fastyoke/lang';
import { ensureLang, formatReport, readSource } from '../lang/load.js';

export interface AppFmtOpts {
  /** Exit non-zero when the file is not already formatted; write nothing. */
  check: boolean;
  /** Rewrite the file in place. */
  write: boolean;
  cwd: string;
}

export interface AppFmtResult {
  /** Whether the file was already formatted. */
  clean: boolean;
  formatted: string;
  /** Set when `--write` rewrote the file. */
  wrote?: string;
}

/**
 * `fy app fmt <file.yoke> [--check|--write]` — the canonical formatting.
 * Prints the formatted source by default; `--write` rewrites the file;
 * `--check` prints nothing and reports whether the file already matches
 * (the caller exits 1 when it does not). A source that does not parse
 * throws with the report.
 */
export async function runAppFmt(opts: AppFmtOpts, file: string): Promise<AppFmtResult> {
  const cwd = opts.cwd || process.cwd();
  const { path, source } = await readSource(file, cwd);
  await ensureLang();
  const result = fmt(source);
  if (!result.ok) throw new Error(formatReport(result.report, file, source));
  const clean = result.source === source;
  if (opts.check) {
    process.stderr.write(clean ? `✓ ${file} is formatted\n` : `✗ ${file} is not formatted\n`);
    return { clean, formatted: result.source };
  }
  if (opts.write) {
    if (!clean) await writeFile(path, result.source, 'utf8');
    process.stderr.write(clean ? `✓ ${file} unchanged\n` : `✓ formatted ${file}\n`);
    return { clean, formatted: result.source, wrote: path };
  }
  process.stdout.write(result.source);
  return { clean, formatted: result.source };
}
