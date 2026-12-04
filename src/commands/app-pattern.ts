import { writeFile } from 'node:fs/promises';
import { applyPattern, listPatterns, type PatternDiagnostic, type PatternInfo } from '@fastyoke/lang';
import { ensureLang, readSource } from '../lang/load.js';

export interface AppPatternOpts {
  /** `key=value` pairs; a key given twice becomes a list. */
  set: string[];
  /** Rewrite the file in place instead of printing the result. */
  write: boolean;
  cwd: string;
}

export interface AppPatternResult {
  source: string;
  /** Set when `--write` rewrote the file. */
  wrote?: string;
}

/**
 * `--set key=value` pairs as pattern parameters. A key given more than once
 * is a list (`--set fields='a: text' --set fields='b: number'`); a single
 * value is passed as written, and the pattern splits it (states and events
 * on `,`, field lines on `;`).
 */
export function parseSets(pairs: readonly string[]): Record<string, string | string[]> {
  const params: Record<string, string | string[]> = {};
  for (const pair of pairs) {
    const at = pair.indexOf('=');
    if (at <= 0) throw new Error(`--set ${pair}: expected key=value`);
    const key = pair.slice(0, at).trim();
    const value = pair.slice(at + 1);
    const prior = params[key];
    params[key] = prior === undefined ? value : [...(Array.isArray(prior) ? prior : [prior]), value];
  }
  return params;
}

function formatDiagnostics(diagnostics: readonly PatternDiagnostic[], id: string): string {
  const lines = diagnostics.map((d) => `  ${d.code}${d.param ? ` (${d.param})` : ''}: ${d.message}`);
  return `pattern ${id} was not applied:\n${lines.join('\n')}`;
}

/**
 * `fy app pattern <id> [file] --set key=value … [--write]` — apply a pattern
 * to a `.yoke` source (app.yoke by default). Prints the result by default;
 * `--write` rewrites the file. The pattern lands whole and compiling, or the
 * command throws with the `template/*` diagnostics and changes nothing.
 */
export async function runAppPattern(opts: AppPatternOpts, id: string, file = 'app.yoke'): Promise<AppPatternResult> {
  const cwd = opts.cwd || process.cwd();
  const { path, source } = await readSource(file, cwd);
  await ensureLang();
  const result = applyPattern(source, id, parseSets(opts.set));
  if (!result.ok) throw new Error(formatDiagnostics(result.diagnostics, id));
  if (opts.write) {
    await writeFile(path, result.source, 'utf8');
    process.stderr.write(`✓ applied ${id} to ${file} (${result.steps.length} edits)\n`);
    return { source: result.source, wrote: path };
  }
  process.stdout.write(result.source);
  return { source: result.source };
}

function describeParam(p: PatternInfo['params'][number]): string {
  const flags = [p.kind, p.required ? 'required' : undefined].filter(Boolean).join(', ');
  const fallback =
    p.default === undefined ? '' : ` [default: ${Array.isArray(p.default) ? p.default.join('; ') : String(p.default)}]`;
  return `    ${p.name} (${flags}) ${p.label}${p.help ? ` — ${p.help}` : ''}${fallback}`;
}

/** `fy app patterns [--json]` — the pattern catalogue and each pattern's parameters. */
export async function runAppPatterns(opts: { json: boolean }): Promise<PatternInfo[]> {
  await ensureLang();
  const patterns = listPatterns();
  if (opts.json) {
    process.stdout.write(`${JSON.stringify(patterns, null, 2)}\n`);
    return patterns;
  }
  const text = patterns
    .map((p) => [`${p.id} — ${p.title}`, `  ${p.summary}`, ...p.params.map(describeParam)].join('\n'))
    .join('\n\n');
  process.stdout.write(`${text}\n`);
  return patterns;
}
