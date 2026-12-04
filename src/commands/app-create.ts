import { mkdir, writeFile, access } from 'node:fs/promises';
import { resolve, basename, join, dirname } from 'node:path';
import { FyAppSpecSchema, type FyAppSpec, type FyField, type FyTransition } from '@fastyoke/app-spec';
import { scaffoldApp } from '../scaffold-engine.js';
import { deriveExtensionId, fyAppFromCompiled, fyAppJsonText } from '../lang/fy-app.js';
import { compileOrThrow } from '../lang/load.js';

export interface AppCreateOpts {
  entity?:      string;
  fields?:      string;
  states?:      string;
  initial?:     string;
  transitions?: string;
  yes:          boolean;
  json:         boolean;
  cwd:          string;
}

export async function runAppCreate(opts: AppCreateOpts, name: string | undefined): Promise<void> {
  const cwd = opts.cwd || process.cwd();
  const targetDir = name ? resolve(cwd, name) : cwd;
  const projectName = basename(targetDir);

  if (name) await mkdir(targetDir, { recursive: true });

  // Collect spec data — flags or interactive prompts
  const specData = await collectSpec(opts, projectName, targetDir);

  // Validate spec
  const spec = FyAppSpecSchema.parse(specData);

  // Check for file collisions
  const files = scaffoldApp(spec);
  await assertNoCollisions(targetDir, Object.keys(files));

  // `app.yoke` is the source of truth: prove it compiles, and derive
  // `fy-app.json` from the compiled document rather than from the spec, so
  // the two files cannot drift from each other.
  const source = files['app.yoke'];
  if (source === undefined) throw new Error('scaffold produced no app.yoke');
  const doc = await compileOrThrow(source, 'app.yoke');
  files['fy-app.json'] = fyAppJsonText(fyAppFromCompiled(doc, spec.name));

  // Write files
  for (const [relPath, contents] of Object.entries(files)) {
    const fullPath = join(targetDir, relPath);
    await mkdir(dirname(fullPath), { recursive: true });
    await writeFile(fullPath, contents, 'utf8');
  }

  // Output
  if (opts.json) {
    process.stdout.write(
      JSON.stringify({
        status:        'ok',
        project:       projectName,
        dir:           targetDir,
        entities:      spec.entities.map(e => e.name),
        files_written: Object.keys(files),
        next_steps:    [
          ...(name ? [`cd ${name}`] : []),
          'npm install',
          'fy dev',
        ],
      }) + '\n',
    );
  } else {
    process.stderr.write(`\n✓ Created ${Object.keys(files).length} files in ${targetDir}\n\n`);
    process.stderr.write(`Next steps:\n`);
    if (name) process.stderr.write(`  cd ${name}\n`);
    process.stderr.write(`  npm install\n`);
    process.stderr.write(`  fy dev\n\n`);
  }
}

// ── Spec collection ─────────────────────────────────────────────────────────

async function collectSpec(
  opts: AppCreateOpts,
  projectName: string,
  _targetDir: string,
): Promise<FyAppSpec> {
  // Guard: if --states is provided, --initial must also be provided (non-empty)
  if (opts.states && !opts.initial) {
    throw new Error('--initial (initial state) is required when --states is provided');
  }

  const isHeadless =
    opts.entity && opts.states && opts.initial;

  if (isHeadless) {
    return buildSpecFromFlags(opts, projectName);
  }

  // Interactive wizard — dynamic import so readline/promises is only loaded when needed
  // (readline/promises requires Node ≥ 18; headless tests run on older versions)
  const { createInterface } = await import('node:readline/promises');
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  try {
    const ask = (q: string) => rl.question(q);

    const entityName = opts.entity ?? (await ask('? Entity name (PascalCase): ')).trim();
    if (!entityName) throw new Error('Entity name is required');

    // Fields loop
    const fields: FyField[] = [];
    if (opts.fields) {
      fields.push(...parseFields(opts.fields));
    } else {
      process.stderr.write('? Add fields (name:type, press Enter to finish):\n');
      while (true) {
        const raw = (await ask('  field: ')).trim();
        if (!raw) break;
        fields.push(...parseFields(raw));
      }
    }

    const initial = opts.initial ?? (await ask('? Initial FSM state: ')).trim();
    if (!initial) throw new Error('Initial state is required when using interactive mode');

    // States loop
    const stateSet = new Set<string>([initial]);
    if (opts.states) {
      parseList(opts.states).forEach(s => stateSet.add(s));
    } else {
      process.stderr.write('? Add more states (press Enter to finish):\n');
      while (true) {
        const raw = (await ask('  state: ')).trim();
        if (!raw) break;
        stateSet.add(raw);
      }
    }

    // Transitions loop
    const transitions: FyTransition[] = [];
    if (opts.transitions !== undefined && opts.transitions !== '') {
      transitions.push(...parseTransitions(opts.transitions));
    } else {
      process.stderr.write('? Add transitions (from:to:event, press Enter to finish):\n');
      while (true) {
        const raw = (await ask('  transition: ')).trim();
        if (!raw) break;
        transitions.push(...parseTransitions(raw));
      }
    }

    const extensionId = deriveExtensionId(projectName);
    const spec: FyAppSpec = {
      fy_app_spec_version: '1',
      name:                projectName,
      extension_id:        extensionId,
      entities: [{
        name:   entityName,
        fields,
        fsm: {
          initial_state: initial,
          states:        Array.from(stateSet),
          transitions,
        },
      }],
    };

    // Confirmation
    if (!opts.yes) {
      const summary = `${entityName} · ${stateSet.size} states · ${transitions.length} transitions`;
      const answer = (await ask(`? Scaffold this app? (${summary}) [Y/n]: `)).trim();
      if (answer.toLowerCase() === 'n') throw new Error('Aborted by user');
    }

    return spec;
  } finally {
    rl.close();
  }
}

function buildSpecFromFlags(opts: AppCreateOpts, projectName: string): FyAppSpec {
  const entityName = opts.entity!;
  const fields     = opts.fields ? parseFields(opts.fields) : [];
  const initial    = opts.initial!;

  if (!initial) throw new Error('--initial is required when --states is set');

  const stateSet = new Set<string>([initial]);
  if (opts.states) parseList(opts.states).forEach(s => stateSet.add(s));

  const transitions = opts.transitions ? parseTransitions(opts.transitions) : [];

  return FyAppSpecSchema.parse({
    fy_app_spec_version: '1',
    name:                projectName,
    extension_id:        deriveExtensionId(projectName),
    entities: [{
      name:   entityName,
      fields,
      fsm: {
        initial_state: initial,
        states:        Array.from(stateSet),
        transitions,
      },
    }],
  });
}

// ── Parsers ─────────────────────────────────────────────────────────────────

function parseFields(raw: string): FyField[] {
  return parseList(raw).map(pair => {
    const parts = pair.split(':');
    const name = parts[0]!.trim();
    const type = parts[1]?.trim() ?? 'string';
    return { name, type } as FyField;
  });
}

function parseTransitions(raw: string): FyTransition[] {
  return parseList(raw).map(triplet => {
    const parts = triplet.split(':');
    const from  = parts[0]?.trim();
    const to    = parts[1]?.trim();
    if (!from || !to) {
      throw new Error(`Invalid transition format "${triplet}" — expected from:to:event`);
    }
    const event = parts[2]?.trim();
    if (!event) {
      throw new Error(`Invalid transition format "${triplet}" — expected from:to:event (all three parts required)`);
    }
    return { from, to, event, guard: null };
  });
}

function parseList(raw: string): string[] {
  return raw.split(',').map(s => s.trim()).filter(Boolean);
}

// ── Helpers ─────────────────────────────────────────────────────────────────

async function assertNoCollisions(dir: string, paths: string[]): Promise<void> {
  const existing: string[] = [];
  for (const p of paths) {
    if (await fileExists(join(dir, p))) existing.push(p);
  }
  if (existing.length > 0) {
    throw new Error(`refusing to overwrite existing file(s): ${existing.join(', ')}`);
  }
}

async function fileExists(path: string): Promise<boolean> {
  try { await access(path); return true; }
  catch { return false; }
}
