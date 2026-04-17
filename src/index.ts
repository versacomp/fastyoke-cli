/**
 * `fy` — FastYoke extension CLI (Phase 18).
 *
 * Subcommands:
 *   fy init [name]                        scaffold a new extension project
 *   fy dev                                 esbuild in watch mode
 *   fy build                               one-shot esbuild
 *   fy publish --tenant <url> --token <t>  multipart upload to a running instance
 */
import { Command } from 'commander';

import { runInit } from './commands/init.js';
import { runDev } from './commands/dev.js';
import { runBuild } from './commands/build.js';
import { runPublish } from './commands/publish.js';

// Version gets stamped by the build pipeline. Hardcoded here for the
// bootstrap commit; later we can wire this to the package.json.
const CLI_VERSION = '0.1.0';

function main(): void {
  const program = new Command();
  program
    .name('fy')
    .description('FastYoke extension CLI')
    .version(CLI_VERSION);

  program
    .command('init [name]')
    .description('Scaffold a new FastYoke extension project')
    .action(async (name: string | undefined) => {
      await runInit({ name });
    });

  program
    .command('dev')
    .description('Build the extension in watch mode')
    .option('--entry <path>', 'override the entry file (default: src/index.tsx)')
    .option('--outfile <path>', 'override the output path (default: dist/bundle.mjs)')
    .action(async (opts: { entry?: string; outfile?: string }) => {
      await runDev(opts);
    });

  program
    .command('build')
    .description('Build the extension once to dist/bundle.mjs')
    .option('--entry <path>', 'override the entry file (default: src/index.tsx)')
    .option('--outfile <path>', 'override the output path (default: dist/bundle.mjs)')
    .action(async (opts: { entry?: string; outfile?: string }) => {
      await runBuild(opts);
    });

  program
    .command('publish')
    .description('Upload the built extension to a running FastYoke instance')
    .requiredOption('--tenant <url>', 'base URL of the FastYoke instance')
    .requiredOption('--token <jwt>', 'tenant admin JWT (tenant_id read from claims)')
    .option('--manifest <path>', 'path to manifest.json', './manifest.json')
    .option('--bundle <path>', 'path to the built bundle', './dist/bundle.mjs')
    .action(
      async (opts: {
        tenant: string;
        token: string;
        manifest: string;
        bundle: string;
      }) => {
        await runPublish(opts);
      },
    );

  program.parseAsync(process.argv).catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`fy: ${message}\n`);
    process.exit(1);
  });
}

main();
