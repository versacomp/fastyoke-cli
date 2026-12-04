import { mkdir, writeFile, readFile, access } from 'node:fs/promises';
import { resolve, join, dirname } from 'node:path';
import { FyAppSpecSchema, type FyField, type FyTransition } from '@fastyoke/app-spec';
import { edit, type EditOp } from '@fastyoke/lang';
import { scaffoldAddEntity } from '../scaffold-engine.js';
import { fyAppFromCompiled, fyAppJsonText, scaffoldTerminalStates, SCAFFOLD_RETRY_KEY, yokeFieldType } from '../lang/fy-app.js';
import { compileOrThrow, ensureLang } from '../lang/load.js';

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
  const yokePath = join(cwd, 'app.yoke');

  // Must be run inside an existing app project: `app.yoke` (the source of
  // truth) or, for a project scaffolded before it existed, `fy-app.json`.
  const hasYoke = await fileExists(yokePath);
  if (!hasYoke && !(await fileExists(specPath))) {
    throw new Error(
      'No app.yoke or fy-app.json found. Run this command from inside a project created with `fy app create`.',
    );
  }

  // Refuse if entity files already exist
  const entitySchemaPath = join(cwd, `src/entities/${entityName}.schema.ts`);
  if (await fileExists(entitySchemaPath)) {
    throw new Error(
      `Entity '${entityName}' already exists at src/entities/${entityName}.schema.ts`,
    );
  }

  // Load the existing spec: from `app.yoke` when the project has one (the
  // JSON is derived from it), else from `fy-app.json`.
  const existingSpec = hasYoke
    ? fyAppFromCompiled(await compileOrThrow(await readFile(yokePath, 'utf8'), 'app.yoke'), await projectName(specPath))
    : FyAppSpecSchema.parse(JSON.parse(await readFile(specPath, 'utf8')));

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
  // With an `app.yoke`, the entity is added to the source through the
  // language's edit operations — the operator's comments and layout stay —
  // and `fy-app.json` is re-derived from what the edited source compiles to.
  if (hasYoke) {
    await ensureLang();
    let source = await readFile(yokePath, 'utf8');
    const ops: EditOp[] = [
      { op: 'add_entity', name: entityName },
      ...fields.map((f): EditOp => ({ op: 'add_field', entity: entityName, line: `${f.name}: ${yokeFieldType(f.type)}` })),
      { op: 'add_workflow', entity: entityName, initial },
      ...Array.from(stateSet).filter(s => s !== initial).map((s): EditOp => ({ op: 'add_state', board: entityName, name: s })),
      ...transitions.map((t): EditOp => ({ op: 'add_transition', board: entityName, event: t.event, from: [t.from], to: t.to })),
      ...scaffoldTerminalStates({ states: Array.from(stateSet), transitions })
        .map((state): EditOp => ({ op: 'set_terminal', board: entityName, state, terminal: true })),
      { op: 'set_idempotency', board: entityName, parts: [...SCAFFOLD_RETRY_KEY] },
    ];
    for (const op of ops) {
      const result = edit(source, op);
      if (!result.ok) throw new Error(`app.yoke: ${op.op} failed: ${result.error.message}`);
      source = result.source;
    }
    const doc = await compileOrThrow(source, 'app.yoke');
    files['app.yoke'] = source;
    files['fy-app.json'] = fyAppJsonText(fyAppFromCompiled(doc, existingSpec.name));
  }
  const newCount     = 5;
  const updatedCount = Object.keys(files).length - newCount;

  if (!opts.yes) {
    process.stderr.write(`\nAbout to add entity '${entityName}' (${newCount} new files, ${updatedCount} updated).\n`);
    process.stderr.write(`Updated: app.yoke, fy-app.json, manifest.json, AGENTS.md, src/index.tsx, src/pages/Dashboard.tsx\n`);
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

/** The `name` the existing `fy-app.json` carries, when there is one. */
async function projectName(specPath: string): Promise<string | undefined> {
  try {
    const parsed = JSON.parse(await readFile(specPath, 'utf8')) as { name?: unknown };
    return typeof parsed.name === 'string' ? parsed.name : undefined;
  } catch {
    return undefined;
  }
}
