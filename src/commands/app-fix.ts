import { writeFile } from 'node:fs/promises';
import { applyFix, compile, complete, fixesFor, type AppliedFix, type Fix } from '@fastyoke/lang';
import { ensureLang, formatReport, readSource } from '../lang/load.js';

export interface AppFixOpts {
  /** Decisions, as `<rule>@<subject>=<option number>` (1-based). */
  pick: string[];
  /** Rewrite the file in place instead of printing the result. */
  write: boolean;
  /** Emit `{ applied, remaining }` as JSON on stdout instead of the source. */
  json: boolean;
  cwd: string;
}

export interface AppFixResult {
  source: string;
  applied: AppliedFix[];
  remaining: Fix[];
  /** Set when `--write` rewrote the file. */
  wrote?: string;
}

/** `fsm/no-terminal@Order=2` → the rule, the subject id and the 0-based option. */
export function parsePick(pick: string): { rule: string; subject: string; option: number } {
  const m = /^([^@\s]+)@(.+)=(\d+)$/.exec(pick.trim());
  if (!m || Number(m[3]) < 1) throw new Error(`--pick ${pick}: expected <rule>@<subject>=<option number>, e.g. fsm/no-terminal@Order=1`);
  return { rule: m[1] ?? '', subject: m[2] ?? '', option: Number(m[3]) - 1 };
}

function describe(fix: Fix): string {
  const head = `  ${fix.rule}@${fix.subject?.id ?? ''} — ${fix.message}`;
  if (fix.options.length === 0) return `${head}\n      ${fix.hint ?? 'fix it by hand'}`;
  return [head, ...fix.options.map((o, i) => `      ${i + 1}. ${o.label}`)].join('\n');
}

/**
 * `fy app fix [file] [--pick <rule>@<subject>=<n>] [--write] [--json]` —
 * apply the ruleset's mechanical fixes to a `.yoke` source (app.yoke by
 * default). Every fix that needs no decision is applied; each `--pick`
 * applies option n of a fix that does; the rest are listed with their
 * options. Prints the source unless `--write` or `--json`.
 */
export async function runAppFix(opts: AppFixOpts, file = 'app.yoke'): Promise<AppFixResult> {
  const cwd = opts.cwd || process.cwd();
  const { path, source: original } = await readSource(file, cwd);
  await ensureLang();
  const compiled = compile(original);
  if (!compiled.ok) throw new Error(formatReport(compiled.report, file, original));

  let source = original;
  const picked: AppliedFix[] = [];
  for (const raw of opts.pick) {
    const { rule, subject, option } = parsePick(raw);
    const fix = fixesFor(source).find((f) => f.rule === rule && f.subject?.id === subject);
    if (!fix) throw new Error(`--pick ${raw}: no fix for ${rule} on ${subject}`);
    const result = applyFix(source, fix, option);
    if (!result.ok) throw new Error(`--pick ${raw}: ${result.diagnostics.map((d) => d.message).join('; ')}`);
    source = result.source;
    picked.push({ rule, subject: fix.subject, label: fix.options[option]?.label ?? '' });
  }

  const done = complete(source);
  if (!done.ok) throw new Error(done.diagnostics.map((d) => d.message).join('; '));
  const applied = [...picked, ...done.applied];
  const result: AppFixResult = { source: done.source, applied, remaining: done.remaining };

  if (opts.write && done.source !== original) {
    await writeFile(path, done.source, 'utf8');
    result.wrote = path;
  }
  if (opts.json) {
    process.stdout.write(
      `${JSON.stringify(
        {
          file,
          applied,
          remaining: done.remaining.map((f) => ({
            rule: f.rule,
            subject: f.subject,
            message: f.message,
            options: f.options.map((o) => o.label),
            hint: f.hint,
          })),
        },
        null,
        2,
      )}\n`,
    );
  } else if (!opts.write) {
    process.stdout.write(done.source);
  }

  const lines = applied.map((a) => `  ✓ ${a.label}`);
  process.stderr.write(
    applied.length > 0 ? `applied ${applied.length} fix${applied.length === 1 ? '' : 'es'}:\n${lines.join('\n')}\n` : 'nothing to apply\n',
  );
  if (done.remaining.length > 0) {
    process.stderr.write(
      `needs a decision (rerun with --pick <rule>@<subject>=<n>):\n${done.remaining.map(describe).join('\n')}\n`,
    );
  }
  return result;
}
