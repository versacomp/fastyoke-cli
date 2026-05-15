// Generates cli/capabilities.json from the TypeScript capabilities data.
// Run after `npm run build` via the postbuild npm hook.
import { writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(
  readFileSync(join(__dirname, '../package.json'), 'utf8'),
);

const capabilities = {
  cli_version: pkg.version,
  commands: [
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
  ],
  feature_schema_path: './fy-feature-schema.json',
};

const outPath = join(__dirname, '../capabilities.json');
writeFileSync(outPath, JSON.stringify(capabilities, null, 2) + '\n', 'utf8');
console.log(`wrote ${outPath}`);

// Copy fy-feature-schema.json to package root so it ships in the npm tarball
// alongside capabilities.json (feature_schema_path: './fy-feature-schema.json').
const schemaSrc  = join(__dirname, '../src/fy-feature-schema.json');
const schemaDest = join(__dirname, '../fy-feature-schema.json');
writeFileSync(schemaDest, readFileSync(schemaSrc, 'utf8'), 'utf8');
console.log(`wrote ${schemaDest}`);
