/**
 * `fy` — FastYoke extension CLI.
 *
 * Subcommands:
 *   fy init [name]                        scaffold a new extension project
 *   fy dev                                 esbuild in watch mode
 *   fy build                               one-shot esbuild
 *   fy publish --tenant <url> --token <t>  multipart upload to a running instance
 *   fy app create [name]                   scaffold a full app extension
 *   fy app add-entity <Name>               add an entity to an existing app
 *   fy capabilities                        emit CLI capabilities as JSON
 */
import { Command } from 'commander';

import { runInit } from './commands/init.js';
import { runDev } from './commands/dev.js';
import { runBuild } from './commands/build.js';
import { runPublish } from './commands/publish.js';
import { runAppCreate, type AppCreateOpts } from './commands/app-create.js';
import { runAppAddEntity, type AppAddEntityOpts } from './commands/app-add-entity.js';
import { runCapabilities } from './commands/capabilities.js';

const CLI_VERSION = '0.2.0';

function main(): void {
  const program = new Command();
  program
    .name('fy')
    .description('FastYoke extension CLI')
    .version(CLI_VERSION);

  program
    .command('init [name]')
    .description('Scaffold a new FastYoke project')
    .option(
      '--template <kind>',
      'Project template: extension (default) or nextjs',
      'extension',
    )
    .action(async (name: string | undefined, opts: { template: string }) => {
      await runInit({ name, template: opts.template });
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

  // fy app — App extension scaffolding
  const appCmd = program
    .command('app')
    .description('Commands for scaffolding full FastYoke app extensions with entities, FSM workflows, and React UI');

  appCmd
    .command('create [name]')
    .description('Scaffold a new app extension with an entity, FSM workflow, and React pages')
    .option('--entity <Name>',       'Entity name in PascalCase (e.g. Shipment)')
    .option('--fields <pairs>',      'Comma-separated name:type pairs (types: string|number|boolean|date)')
    .option('--states <names>',      'Comma-separated FSM state names (include initial state)')
    .option('--initial <state>',     'Initial FSM state (required when --states is set)')
    .option('--transitions <list>',  'Comma-separated from:to:event triplets')
    .option('-y, --yes',             'Skip all confirmation prompts', false)
    .option('--json',                'Emit machine-readable JSON to stdout; human text goes to stderr', false)
    .action(async (name: string | undefined, opts: Omit<AppCreateOpts, 'cwd'>) => {
      await runAppCreate({ ...opts, cwd: process.cwd() }, name);
    });

  appCmd
    .command('add-entity <Name>')
    .description('Add a new entity with its own FSM workflow and React pages to an existing app project')
    .option('--fields <pairs>',      'Comma-separated name:type pairs')
    .option('--states <names>',      'Comma-separated FSM state names')
    .option('--initial <state>',     'Initial FSM state')
    .option('--transitions <list>',  'Comma-separated from:to:event triplets')
    .option('-y, --yes',             'Skip confirmation', false)
    .action(async (entityName: string, opts: Omit<AppAddEntityOpts, 'cwd'>) => {
      await runAppAddEntity({ ...opts, cwd: process.cwd() }, entityName);
    });

  // fy capabilities — emit JSON manifest for LLM discoverability
  program
    .command('capabilities')
    .description('Emit a JSON manifest of all CLI commands, flags, and feature schema path')
    .action(async () => {
      await runCapabilities();
    });

  program.parseAsync(process.argv).catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`fy: ${message}\n`);
    process.exit(1);
  });
}

main();
