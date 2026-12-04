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
 *   fy app pattern <id> [file]             apply a pattern to a .yoke source
 *   fy app patterns                        list the patterns
 *   fy app fix [file]                      apply the ruleset's mechanical fixes
 *   fy app new <template>                  build a starter app.yoke from a template
 *   fy app templates                       list the starter templates
 *   fy app scaffold --prompt <text>        ask a model for a .yoke; refuse a source that does not parse
 *   fy package publish <file> --version v compile, lint, and publish a package listing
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
import { runAppCompile } from './commands/app-compile.js';
import { runAppDecompile } from './commands/app-decompile.js';
import { runAppFmt } from './commands/app-fmt.js';
import { runAppLint } from './commands/app-lint.js';
import { runAppScaffold, ScaffoldRefused } from './commands/app-scaffold.js';
import { runAppPattern, runAppPatterns } from './commands/app-pattern.js';
import { runAppFix } from './commands/app-fix.js';
import { runAppNew, runAppTemplates } from './commands/app-new.js';
import { InstallRefused, runAppInstall } from './commands/app-install.js';
import { PackageRefused, runPackagePublish } from './commands/package-publish.js';
import { runAppExport } from './commands/app-export.js';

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
      'Project template: extension (default), nextjs, or vite-spa',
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

  // fy app <compile|decompile|fmt|lint|install|export> — the Yoke language
  // over @fastyoke/lang: the `.yoke` source is the source of truth.
  appCmd
    .command('compile <file>')
    .description('Compile a .yoke source to its JSON document (stdout, or -o)')
    .option('-o, --out <path>', 'Write the compiled JSON to this file')
    .action(async (file: string, opts: { out?: string }) => {
      await runAppCompile({ out: opts.out, cwd: process.cwd() }, file);
    });

  appCmd
    .command('decompile <file>')
    .description('Decompile a JSON document (.yoke.json, or a hub export) to canonical .yoke source')
    .option('-o, --out <path>', 'Write the source to this file')
    .action(async (file: string, opts: { out?: string }) => {
      await runAppDecompile({ out: opts.out, cwd: process.cwd() }, file);
    });

  appCmd
    .command('fmt <file>')
    .description('Format a .yoke source canonically (stdout by default)')
    .option('--check', 'Exit 1 when the file is not already formatted; write nothing', false)
    .option('--write', 'Rewrite the file in place', false)
    .action(async (file: string, opts: { check: boolean; write: boolean }) => {
      const result = await runAppFmt({ check: opts.check, write: opts.write, cwd: process.cwd() }, file);
      if (opts.check && !result.clean) process.exitCode = 1;
    });

  appCmd
    .command('pattern <id> [file]')
    .description('Apply a pattern to a .yoke source (app.yoke by default); prints the result unless --write')
    .option(
      '--set <key=value>',
      'A pattern parameter; repeat a key for a list',
      (value: string, prior: string[]) => [...prior, value],
      [] as string[],
    )
    .option('--write', 'Rewrite the file in place', false)
    .action(async (id: string, file: string | undefined, opts: { set: string[]; write: boolean }) => {
      await runAppPattern({ set: opts.set, write: opts.write, cwd: process.cwd() }, id, file);
    });

  appCmd
    .command('patterns')
    .description('List the patterns and their parameters')
    .option('--json', 'Emit the catalogue as JSON', false)
    .action(async (opts: { json: boolean }) => {
      await runAppPatterns({ json: opts.json });
    });

  appCmd
    .command('fix [file]')
    .description("Apply the ruleset's mechanical fixes to a .yoke source (app.yoke by default); list the ones that need a decision")
    .option(
      '--pick <rule@subject=n>',
      'Apply option n of a fix that needs a decision; repeatable',
      (value: string, prior: string[]) => [...prior, value],
      [] as string[],
    )
    .option('--write', 'Rewrite the file in place', false)
    .option('--json', 'Emit { applied, remaining } as JSON on stdout', false)
    .action(async (file: string | undefined, opts: { pick: string[]; write: boolean; json: boolean }) => {
      await runAppFix({ pick: opts.pick, write: opts.write, json: opts.json, cwd: process.cwd() }, file);
    });

  appCmd
    .command('new [template]')
    .description('Build a starter app.yoke from a template (fy app templates lists them) or a recipe file')
    .option('--recipe <file>', 'Build this recipe JSON instead of a built-in template')
    .option('--slug <slug>', "Override the template's app slug")
    .option('--title <title>', "Override the template's app title")
    .option('-o, --out <file>', 'The file to write (default: app.yoke)')
    .option('--print', 'Print the source instead of writing a file', false)
    .option('--force', 'Overwrite an existing file', false)
    .action(
      async (
        template: string | undefined,
        opts: { recipe?: string; slug?: string; title?: string; out?: string; print: boolean; force: boolean },
      ) => {
        await runAppNew({ ...opts, cwd: process.cwd() }, template);
      },
    );

  appCmd
    .command('templates')
    .description('List the starter templates')
    .option('--json', 'Emit the templates (recipes) as JSON', false)
    .action((opts: { json: boolean }) => {
      runAppTemplates({ json: opts.json });
    });

  appCmd
    .command('lint [file]')
    .description('Run the Yoke ruleset over a source (app.yoke by default); exit 1 on errors')
    .option('--profile <name>', 'Lint profile: cli (default), tenant, draft, or clinical')
    .option('--json', 'Emit the findings as JSON on stdout', false)
    .action(async (file: string | undefined, opts: { profile?: string; json: boolean }) => {
      const result = await runAppLint({ profile: opts.profile, json: opts.json, cwd: process.cwd() }, file);
      if (result.errors > 0) process.exitCode = 1;
    });

  appCmd
    .command('scaffold')
    .description('Ask a model command for a .yoke, lint it, and apply one round of suggestion edits. A source that does not parse is not written.')
    .requiredOption('--prompt <text>', 'What the app should do')
    .option('--out <file>', 'The file to write (default: app.yoke)')
    .option('--model-cmd <cmd>', 'Command that reads the prompt on stdin and writes a .yoke on stdout')
    .option('--force', 'Overwrite an existing file', false)
    .action(async (opts: { prompt: string; out?: string; modelCmd?: string; force: boolean }) => {
      try {
        await runAppScaffold({
          prompt: opts.prompt,
          out: opts.out,
          modelCmd: opts.modelCmd,
          force: opts.force,
          cwd: process.cwd(),
        });
      } catch (err) {
        if (err instanceof ScaffoldRefused) {
          process.stderr.write(`${err.message}\n`);
          process.exitCode = 1;
          return;
        }
        throw err;
      }
    });

  appCmd
    .command('install <file>')
    .description('Compile, bundle sidecar scripts, lint under tenant, and install the app on a FastYoke instance')
    .option('--dry-run', 'Compile, bundle and lint; post nothing', false)
    .option('--force', 'Install even when the ruleset reports errors', false)
    .option('--url <url>', 'Base URL of the FastYoke instance (or FASTYOKE_URL)')
    .option('--token <jwt>', 'Tenant admin JWT or API token (or FASTYOKE_TOKEN)')
    .option('--json', 'Emit the install summary as JSON on stdout', false)
    .action(async (file: string, opts: { dryRun: boolean; force: boolean; url?: string; token?: string; json: boolean }) => {
      try {
        await runAppInstall({ ...opts, cwd: process.cwd() }, file);
      } catch (err) {
        if (err instanceof InstallRefused) {
          process.exitCode = 1;
          return;
        }
        throw err;
      }
    });

  appCmd
    .command('export <slug>')
    .description('Export an installed app as .yoke source (the stored source, or a decompile)')
    .option('-o, --out <path>', 'Write the source to this file')
    .option('--url <url>', 'Base URL of the FastYoke instance (or FASTYOKE_URL)')
    .option('--token <jwt>', 'Tenant admin JWT or API token (or FASTYOKE_TOKEN)')
    .action(async (slug: string, opts: { out?: string; url?: string; token?: string }) => {
      await runAppExport({ ...opts, cwd: process.cwd() }, slug);
    });

  const packageCmd = program
    .command('package')
    .description('Versioned Yoke packages. A package is a dependency, not a source include.');

  packageCmd
    .command('publish <file>')
    .description('Compile and lint a package, then publish it as a listing. Refuses a package that does not compile and lint.')
    .requiredOption('--version <version>', 'Exact version, for example 1.2')
    .option('--dry-run', 'Compile and lint; post nothing', false)
    .option('--url <url>', 'Base URL of the FastYoke instance (or FASTYOKE_URL)')
    .option('--token <jwt>', 'Tenant admin JWT or API token (or FASTYOKE_TOKEN)')
    .option('--json', 'Emit the summary as JSON on stdout', false)
    .action(async (file: string, opts: { version: string; dryRun: boolean; url?: string; token?: string; json: boolean }) => {
      try {
        await runPackagePublish({ ...opts, cwd: process.cwd() }, file);
      } catch (err) {
        if (err instanceof PackageRefused) {
          process.exitCode = 1;
          return;
        }
        throw err;
      }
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
