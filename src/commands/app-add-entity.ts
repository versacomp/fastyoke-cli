import { mkdir, writeFile, readFile, access } from 'node:fs/promises';
import { resolve, join, dirname } from 'node:path';
import { FyAppSpecSchema, type FyField, type FyTransition } from '../spec-schema.js';
import { scaffoldAddEntity } from '../scaffold-engine.js';

export interface AppAddEntityOpts {
  fields?:      string;
  states?:      string;
  initial?:     string;
  transitions?: string;
  yes:          boolean;
  cwd:          string;
}

export async function runAppAddEntity(
  opts: AppAddEntityOpts,
  entityName: string,
): Promise<void> {
  const cwd = opts.cwd || process.cwd();
  const specPath = join(cwd, 'fy-app.json');

  // Must be run inside an existing app project
  if (!(await fileExists(specPath))) {
    throw new Error(
      'No fy-app.json found. Run this command from inside a project created with `fy app create`.',
    );
  }

  // Refuse if entity files already exist
  const entitySchemaPath = join(cwd, `src/entities/${entityName}.schema.ts`);
  if (await fileExists(entitySchemaPath)) {
    throw new Error(
      `Entity '${entityName}' already exists at src/entities/${entityName}.schema.ts`,
    );
  }

  // Load and parse existing spec
  const existingSpec = FyAppSpecSchema.parse(
    JSON.parse(await readFile(specPath, 'utf8')),
  );

  // Build new entity definition from flags
  const initial = opts.initial ?? '';
  if (!initial) throw new Error('--initial is required');
  const stateSet = new Set<string>([initial]);
  if (opts.states) opts.states.split(',').map(s => s.trim()).filter(Boolean).forEach(s => stateSet.add(s));
  const transitions: FyTransition[] = opts.transitions
    ? opts.transitions.split(',').map(t => {
        const parts = t.trim().split(':');
        const from  = parts[0]?.trim();
        const to    = parts[1]?.trim();
        if (!from || !to) throw new Error(`Invalid transition format "${t}" — expected from:to:event (all three parts required)`);
        const event = parts[2]?.trim();
        if (!event) throw new Error(`Invalid transition format "${t}" — expected from:to:event (all three parts required)`);
        return { from, to, event, guard: null };
      })
    : [];
  const fields: FyField[] = opts.fields
    ? opts.fields.split(',').map(p => {
        const [name, type] = p.trim().split(':');
        if (!name?.trim()) throw new Error(`Invalid field format "${p}" — expected name:type`);
        return { name: name.trim(), type: (type?.trim() ?? 'string') as FyField['type'] };
      })
    : [];

  const updatedSpec = FyAppSpecSchema.parse({
    ...existingSpec,
    entities: [
      ...existingSpec.entities,
      {
        name:   entityName,
        fields,
        fsm: { initial_state: initial, states: Array.from(stateSet), transitions },
      },
    ],
  });

  const files = scaffoldAddEntity(updatedSpec, entityName);
  const newCount     = 5;
  const updatedCount = Object.keys(files).length - newCount;

  if (!opts.yes) {
    process.stderr.write(`\nAbout to add entity '${entityName}' (${newCount} new files, ${updatedCount} updated).\n`);
    process.stderr.write(`Updated: fy-app.json, manifest.json, AGENTS.md, src/index.tsx, src/pages/Dashboard.tsx\n`);
    const { createInterface } = await import('node:readline/promises');
    const rl = createInterface({ input: process.stdin, output: process.stderr });
    const answer = await rl.question('Proceed? [y/N] ');
    rl.close();
    if (!answer.trim().toLowerCase().startsWith('y')) {
      process.stderr.write('Aborted.\n');
      return;
    }
  }

  for (const [relPath, contents] of Object.entries(files)) {
    const fullPath = resolve(cwd, relPath);
    await mkdir(dirname(fullPath), { recursive: true });
    await writeFile(fullPath, contents, 'utf8');
  }

  process.stderr.write(`\n✓ Added entity '${entityName}' (${newCount} new files, ${updatedCount} updated)\n\n`);
}

async function fileExists(path: string): Promise<boolean> {
  try { await access(path); return true; }
  catch { return false; }
}
