/**
 * `fy dev` — watch-mode bundler.
 *
 * Registers esbuild's watch mode. Exits when the user hits Ctrl+C
 * (SIGINT) — we catch it explicitly and dispose the context so the
 * esbuild worker doesn't orphan a file watcher on Windows.
 */
import * as esbuild from 'esbuild';

import { buildOptions } from '../esbuild-config.js';

export async function runDev(opts: {
  entry?: string;
  outfile?: string;
}): Promise<void> {
  const entry = opts.entry ?? 'src/index.tsx';
  const outfile = opts.outfile ?? 'dist/bundle.mjs';

  const context = await esbuild.context(buildOptions({ entry, outfile }));
  await context.watch();

  process.stdout.write(`Watching ${entry} → ${outfile}\nPress Ctrl+C to stop.\n`);

  // Graceful shutdown. Without dispose() the watcher can leak a
  // worker on exit; on Windows that results in a zombie process.
  const shutdown = async (): Promise<void> => {
    try {
      await context.dispose();
    } finally {
      process.exit(0);
    }
  };
  process.on('SIGINT', () => {
    void shutdown();
  });
  process.on('SIGTERM', () => {
    void shutdown();
  });

  // Keep the event loop alive indefinitely. esbuild's watch handle
  // already does this, but a stray microtask can still resolve the
  // top-level promise — return a never-settling promise to be safe.
  await new Promise<never>(() => {
    // never resolves; exit path is SIGINT above
  });
}
