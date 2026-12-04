import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { decompile } from '@fastyoke/lang';
import { ensureLang, readDoc } from '../lang/load.js';

export interface AppDecompileOpts {
  /** Write the source here instead of stdout. */
  out?: string;
  cwd: string;
}

export interface AppDecompileResult {
  source: string;
  wrote: string;
}

/**
 * `fy app decompile <file.json> [-o out.yoke]` — the canonical source of a
 * compiled document (a `.yoke.json`, or any YokeDoc the hub exports). A
 * document the language cannot express throws with the module's message.
 */
export async function runAppDecompile(opts: AppDecompileOpts, file: string): Promise<AppDecompileResult> {
  const cwd = opts.cwd || process.cwd();
  const { doc } = await readDoc(file, cwd);
  await ensureLang();
  const source = decompile(doc);
  if (opts.out) {
    const path = resolve(cwd, opts.out);
    await writeFile(path, source, 'utf8');
    process.stderr.write(`✓ decompiled ${file} → ${opts.out}\n`);
    return { source, wrote: path };
  }
  process.stdout.write(source);
  return { source, wrote: 'stdout' };
}
