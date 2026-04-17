/**
 * `fy build` — one-shot bundle of an extension project.
 *
 * Reads `src/index.tsx` (or the `--entry` override), writes
 * `dist/bundle.mjs` (or the `--outfile` override), and prints bundle
 * size + time. Exits non-zero on build failure so CI catches it.
 */
import * as esbuild from 'esbuild';
import { stat } from 'node:fs/promises';

import { buildOptions } from '../esbuild-config.js';

export async function runBuild(opts: {
  entry?: string;
  outfile?: string;
}): Promise<void> {
  const entry = opts.entry ?? 'src/index.tsx';
  const outfile = opts.outfile ?? 'dist/bundle.mjs';

  const start = Date.now();
  await esbuild.build(buildOptions({ entry, outfile }));
  const elapsed = Date.now() - start;

  const size = (await stat(outfile)).size;
  process.stdout.write(
    `Built ${outfile} (${formatBytes(size)}) in ${elapsed}ms\n`,
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}
