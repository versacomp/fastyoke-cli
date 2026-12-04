import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(
  readFileSync(join(__dirname, '../package.json'), 'utf8'),
) as { version: string };

export const CAPABILITIES = {
  cli_version: pkg.version,
  commands: [
    {
      name: 'init',
      description: 'Scaffold a new FastYoke project (extension, Next.js, or Vite SPA template).',
      example: 'fy init my-project --template extension',
      flags: [
        {
          name: '--template',
          type: 'string',
          description: 'Project template: extension (default), nextjs, or vite-spa',
        },
      ],
    },
    {
      name: 'dev',
      description: 'Build the extension in watch mode.',
      example: 'fy dev',
      flags: [
        { name: '--entry', type: 'string', description: 'Override the entry file (default: src/index.tsx)' },
        { name: '--outfile', type: 'string', description: 'Override the output path (default: dist/bundle.mjs)' },
      ],
    },
    {
      name: 'build',
      description: 'Build the extension once to dist/bundle.mjs.',
      example: 'fy build',
      flags: [
        { name: '--entry', type: 'string', description: 'Override the entry file (default: src/index.tsx)' },
        { name: '--outfile', type: 'string', description: 'Override the output path (default: dist/bundle.mjs)' },
      ],
    },
    {
      name: 'publish',
      description: 'Upload the built extension to a running FastYoke instance.',
      example: 'fy publish --tenant https://tenant.example.com --token <jwt>',
      flags: [
        { name: '--tenant', type: 'string', description: 'Base URL of the FastYoke instance (required)' },
        { name: '--token', type: 'string', description: 'Tenant admin JWT (tenant_id read from claims) (required)' },
        { name: '--manifest', type: 'string', description: 'Path to manifest.json (default: ./manifest.json)' },
        { name: '--bundle', type: 'string', description: 'Path to the built bundle (default: ./dist/bundle.mjs)' },
      ],
    },
    {
      name: 'app create',
      description:
        'Scaffold a full FastYoke app extension with entities, FSM workflow, and React UI in one command. ' +
        'Interactive by default; every prompt has a --flag equivalent for headless/AI-agent use.',
      example:
        'fy app create my-app --entity Order --fields "ref:string,amount:number" ' +
        '--states "pending,fulfilled,cancelled" --initial pending ' +
        '--transitions "pending:fulfilled:fulfill,pending:cancelled:cancel" --yes --json',
      flags: [
        { name: '--entity',      type: 'string',  description: 'Entity name in PascalCase' },
        { name: '--fields',      type: 'string',  description: 'Comma-separated name:type pairs (types: string|number|boolean|date)' },
        { name: '--states',      type: 'string',  description: 'Comma-separated FSM state names (include initial state)' },
        { name: '--initial',     type: 'string',  description: 'Initial FSM state (required when --states is set)' },
        { name: '--transitions', type: 'string',  description: 'Comma-separated from:to:event triplets' },
        { name: '--yes',         type: 'boolean', description: 'Skip all confirmation prompts' },
        { name: '--json',        type: 'boolean', description: 'Emit machine-readable JSON summary to stdout; human text goes to stderr' },
      ],
    },
    {
      name: 'app add-entity',
      description:
        'Add a new entity with its own FSM workflow and React pages to an existing app project. ' +
        'Reads fy-app.json to understand current structure; never overwrites existing entity files.',
      example:
        'fy app add-entity Driver --fields "name:string,license:string" ' +
        '--states "available,on_route,off_duty" --initial available ' +
        '--transitions "available:on_route:assign,on_route:available:complete" --yes',
      flags: [
        { name: '--fields',      type: 'string',  description: 'Comma-separated name:type pairs' },
        { name: '--states',      type: 'string',  description: 'Comma-separated FSM state names' },
        { name: '--initial',     type: 'string',  description: 'Initial FSM state' },
        { name: '--transitions', type: 'string',  description: 'Comma-separated from:to:event triplets' },
        { name: '--yes',         type: 'boolean', description: 'Skip confirmation' },
      ],
    },
    {
      name: 'app compile',
      description: 'Compile a .yoke source (the Yoke language) to its JSON document, on stdout or into a file.',
      example: 'fy app compile app.yoke -o app.yoke.json',
      flags: [
        { name: '--out', type: 'string', description: 'Write the compiled JSON to this file instead of stdout' },
      ],
    },
    {
      name: 'app decompile',
      description: 'Decompile a JSON document (.yoke.json, or an app exported from a FastYoke instance) to canonical .yoke source.',
      example: 'fy app decompile app.yoke.json -o app.yoke',
      flags: [
        { name: '--out', type: 'string', description: 'Write the source to this file instead of stdout' },
      ],
    },
    {
      name: 'app fmt',
      description: 'Format a .yoke source canonically: print it, rewrite it in place with --write, or check it with --check.',
      example: 'fy app fmt app.yoke --write',
      flags: [
        { name: '--check', type: 'boolean', description: 'Exit 1 when the file is not already formatted; write nothing' },
        { name: '--write', type: 'boolean', description: 'Rewrite the file in place' },
      ],
    },
    {
      name: 'app pattern',
      description: 'Apply a pattern (fy app patterns lists them) to a .yoke source through the language\'s formatting-preserving edits; the result compiles or nothing changes.',
      example: "fy app pattern lifecycle app.yoke --set entity=Ticket --set states=New,Open,Resolved --write",
      flags: [
        { name: '--set', type: 'string', description: 'A parameter as key=value; repeat a key for a list' },
        { name: '--write', type: 'boolean', description: 'Rewrite the file in place instead of printing the result' },
      ],
    },
    {
      name: 'app patterns',
      description: 'List the patterns and their parameters.',
      example: 'fy app patterns --json',
      flags: [{ name: '--json', type: 'boolean', description: 'Emit the catalogue as JSON' }],
    },
    {
      name: 'app fix',
      description: "Apply the ruleset's mechanical fixes to a .yoke source (app.yoke by default): every fix that needs no decision is applied, --pick applies an option of one that does, and the rest are listed with their options.",
      example: 'fy app fix app.yoke --pick fsm/no-terminal@Order=1 --write',
      flags: [
        { name: '--pick', type: 'string', description: 'Apply option n of a fix that needs a decision, as <rule>@<subject>=<n>; repeatable' },
        { name: '--write', type: 'boolean', description: 'Rewrite the file in place instead of printing the result' },
        { name: '--json', type: 'boolean', description: 'Emit { file, applied, remaining } as JSON on stdout' },
      ],
    },
    {
      name: 'app new',
      description: 'Build a starter app.yoke from a template (helpdesk, approvals, crm-lite, asset-maintenance) or a recipe JSON: each pattern step applied in order, then the automatic lint fixes.',
      example: 'fy app new helpdesk --slug support-desk --title "Support desk"',
      flags: [
        { name: '--recipe', type: 'string', description: 'Build this recipe JSON instead of a built-in template' },
        { name: '--slug', type: 'string', description: "Override the template's app slug" },
        { name: '--title', type: 'string', description: "Override the template's app title" },
        { name: '--out', type: 'string', description: 'The file to write (default: app.yoke)' },
        { name: '--print', type: 'boolean', description: 'Print the source instead of writing a file' },
        { name: '--force', type: 'boolean', description: 'Overwrite an existing file' },
      ],
    },
    {
      name: 'app templates',
      description: 'List the starter templates.',
      example: 'fy app templates --json',
      flags: [{ name: '--json', type: 'boolean', description: 'Emit the templates (recipes) as JSON' }],
    },
    {
      name: 'app scaffold',
      description: 'Ask a model command for a .yoke, lint it, and apply one round of suggestion edits. A source that does not parse is not written. The CLI does not embed a model.',
      example: 'fy app scaffold --prompt "a job that closes" --model-cmd "my-model"',
      flags: [
        { name: '--prompt', type: 'string', description: 'What the app should do' },
        { name: '--out', type: 'string', description: 'The file to write (default: app.yoke)' },
        { name: '--model-cmd', type: 'string', description: 'Command that reads the prompt on stdin and writes a .yoke on stdout' },
        { name: '--force', type: 'boolean', description: 'Overwrite an existing file' },
      ],
    },
    {
      name: 'app lint',
      description: 'Run the Yoke ruleset over a source (app.yoke by default) and print the findings; exits 1 when any is an error.',
      example: 'fy app lint app.yoke --profile tenant --json',
      flags: [
        { name: '--profile', type: 'string', description: 'Lint profile: cli (default), tenant, draft, or clinical' },
        { name: '--json', type: 'boolean', description: 'Emit { file, profile, findings, errors } as JSON on stdout' },
      ],
    },
    {
      name: 'app install',
      description: 'Compile a .yoke source, inline its sidecar scripts, lint it under the tenant profile, and install it on a FastYoke instance (POST for a new slug, PUT for an installed one).',
      example: 'fy app install app.yoke --url https://app.fastyoke.io --token $FASTYOKE_TOKEN',
      flags: [
        { name: '--dry-run', type: 'boolean', description: 'Compile, bundle and lint; post nothing' },
        { name: '--force', type: 'boolean', description: 'Install even when the ruleset reports errors' },
        { name: '--url', type: 'string', description: 'Base URL of the FastYoke instance (or FASTYOKE_URL)' },
        { name: '--token', type: 'string', description: 'Tenant admin JWT or API token (or FASTYOKE_TOKEN)' },
        { name: '--json', type: 'boolean', description: 'Emit the install summary as JSON on stdout' },
      ],
    },
    {
      name: 'app export',
      description: 'Export an installed app as .yoke source: the source it was installed from, or a decompile of its document.',
      example: 'fy app export fastyoke.crm -o crm.yoke --url https://app.fastyoke.io --token $FASTYOKE_TOKEN',
      flags: [
        { name: '--out', type: 'string', description: 'Write the source to this file instead of stdout' },
        { name: '--url', type: 'string', description: 'Base URL of the FastYoke instance (or FASTYOKE_URL)' },
        { name: '--token', type: 'string', description: 'Tenant admin JWT or API token (or FASTYOKE_TOKEN)' },
      ],
    },
    {
      name: 'package publish',
      description: 'Compile and lint a .yoke package, then publish it as a listing at an exact version. Refuses a package that does not compile and lint. The package source stays the listing; it is not installed as entities.',
      example: 'fy package publish hvac-core.yoke --version 1.2 --url https://app.fastyoke.io --token $FASTYOKE_TOKEN',
      flags: [
        { name: '--version', type: 'string', description: 'Exact version, for example 1.2' },
        { name: '--dry-run', type: 'boolean', description: 'Compile and lint; post nothing' },
        { name: '--url', type: 'string', description: 'Base URL of the FastYoke instance (or FASTYOKE_URL)' },
        { name: '--token', type: 'string', description: 'Tenant admin JWT or API token (or FASTYOKE_TOKEN)' },
        { name: '--json', type: 'boolean', description: 'Emit the summary as JSON on stdout' },
      ],
    },
    {
      name: 'capabilities',
      description: 'Emit a JSON manifest of all CLI commands, flags, and feature schema path.',
      example: 'fy capabilities',
      flags: [],
    },
  ],
  feature_schema_path: './fy-feature-schema.json',
} as const;
