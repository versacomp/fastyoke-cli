// The CLI's seam over `@fastyoke/lang`: one lazy `init()`, source and
// document readers, and the text the commands print for a compiler report
// or a ruleset's findings. Every `fy app` command that touches a `.yoke`
// goes through here so the module is instantiated once per process.

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  compile,
  init,
  ready,
  type CompiledDoc,
  type Finding,
  type Report,
} from '@fastyoke/lang';

/** Instantiate the language module once; later calls are free. */
export async function ensureLang(): Promise<void> {
  if (!ready()) await init();
}

/** A `.yoke` source read from disk, resolved against `cwd`. */
export async function readSource(file: string, cwd: string): Promise<{ path: string; source: string }> {
  const path = resolve(cwd, file);
  let source: string;
  try {
    source = await readFile(path, 'utf8');
  } catch (err) {
    throw new Error(`cannot read ${file}: ${err instanceof Error ? err.message : String(err)}`);
  }
  return { path, source };
}

/** A compiled document (`.yoke.json`, or any YokeDoc JSON) read from disk. */
export async function readDoc(file: string, cwd: string): Promise<{ path: string; doc: unknown }> {
  const path = resolve(cwd, file);
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (err) {
    throw new Error(`cannot read ${file}: ${err instanceof Error ? err.message : String(err)}`);
  }
  try {
    return { path, doc: JSON.parse(text) as unknown };
  } catch (err) {
    throw new Error(`${file} is not JSON: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/** Compile a source, or throw with the compiler's report as the message. */
export async function compileOrThrow(source: string, file: string): Promise<CompiledDoc> {
  await ensureLang();
  const result = compile(source);
  if (!result.ok) throw new Error(formatReport(result.report, file, source));
  return result.doc;
}

/** The line and column (1-based) of a UTF-8 byte offset in `source`. */
export function lineColumn(source: string, byteOffset: number): { line: number; column: number } {
  const bytes = Buffer.from(source, 'utf8');
  const prefix = bytes.subarray(0, Math.min(byteOffset, bytes.length)).toString('utf8');
  const lines = prefix.split('\n');
  const line = lines.length;
  const column = (lines[lines.length - 1]?.length ?? 0) + 1;
  return { line, column };
}

/** A compiler report as `file:line:col: code: message` lines. */
export function formatReport(report: Report, file: string, source: string): string {
  const lines = report.errors.map((d) => {
    const { line, column } = lineColumn(source, d.span.start);
    return `${file}:${line}:${column}: ${d.code}: ${d.message}`;
  });
  return `${file} does not compile (${report.errors.length} error${report.errors.length === 1 ? '' : 's'}):\n${lines.join('\n')}`;
}

/** Findings as `severity rule path: message` lines, the fix indented under each. */
export function formatFindings(findings: Finding[], file: string, source?: string): string {
  return findings
    .map((f) => {
      const where =
        source !== undefined && f.span
          ? (() => {
              const { line, column } = lineColumn(source, f.span.start);
              return `${file}:${line}:${column}`;
            })()
          : `${file}${f.path ? ` ${f.path}` : ''}`;
      const head = `${f.severity.padEnd(7)} ${f.rule} ${where}: ${f.message}`;
      const lines = [head];
      if (f.fix) lines.push(`        fix: ${f.fix}`);
      if (f.suggestion?.because) lines.push(`        because: ${f.suggestion.because}`);
      return lines.join('\n');
    })
    .join('\n');
}

/** How many findings are errors. */
export function errorCount(findings: Finding[]): number {
  return findings.filter((f) => f.severity === 'error').length;
}
