import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { CompiledDoc } from '@fastyoke/lang';
import { compileOrThrow, readSource } from '../lang/load.js';

export interface AppCompileOpts {
  /** Write the compiled JSON here instead of stdout. */
  out?: string;
  cwd: string;
}

export interface AppCompileResult {
  doc: CompiledDoc;
  /** Where the JSON went: a path, or `stdout`. */
  wrote: string;
}

/**
 * `fy app compile <file.yoke> [-o out.json]` — the compiled document (the
 * hub's YokeDoc JSON plus the language's additions), pretty-printed. A
 * source that does not compile throws with the compiler's report, one
 * `file:line:col: code: message` per error.
 */
export async function runAppCompile(opts: AppCompileOpts, file: string): Promise<AppCompileResult> {
  const cwd = opts.cwd || process.cwd();
  const { source } = await readSource(file, cwd);
  const doc = await compileOrThrow(source, file);
  const text = `${JSON.stringify(doc, null, 2)}\n`;
  if (opts.out) {
    const path = resolve(cwd, opts.out);
    await writeFile(path, text, 'utf8');
    process.stderr.write(`✓ compiled ${file} → ${opts.out}\n`);
    return { doc, wrote: path };
  }
  process.stdout.write(text);
  return { doc, wrote: 'stdout' };
}
