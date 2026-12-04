import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FyAppSpecSchema } from '@fastyoke/app-spec';
import { compile, init, lint } from '@fastyoke/lang';
import { runAppCreate } from '../commands/app-create.js';
import { fyAppFromCompiled } from '../lang/fy-app.js';

let tmp: string;

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'fy-app-create-test-'));
});

afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

async function listAll(dir: string, prefix = ''): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...(await listAll(join(dir, e.name), rel)));
    else out.push(rel);
  }
  return out.sort();
}

const HEADLESS_OPTS = {
  entity:      'Shipment',
  fields:      'tracking_number:string,weight:number',
  states:      'pending,in_transit,delivered',
  initial:     'pending',
  transitions: 'pending:in_transit:dispatch,in_transit:delivered:confirm',
  yes:         true,
  json:        false,
  cwd:         '',  // set per test
};

describe('runAppCreate — non-interactive path', () => {
  it('creates all 16 expected files', async () => {
    await runAppCreate({ ...HEADLESS_OPTS, cwd: tmp }, 'my-app');
    const files = await listAll(join(tmp, 'my-app'));
    expect(files).toHaveLength(17);
    expect(files).toContain('app.yoke');
    expect(files).toContain('fy-app.json');
    expect(files).toContain('AGENTS.md');
    expect(files).toContain('src/entities/Shipment.schema.ts');
    expect(files).toContain('src/pages/ShipmentList.tsx');
    expect(files).toContain('src/components/FsmStatePanel.tsx');
  });

  it('fy-app.json on disk matches spec', async () => {
    await runAppCreate({ ...HEADLESS_OPTS, cwd: tmp }, 'my-app');
    const raw = await readFile(join(tmp, 'my-app', 'fy-app.json'), 'utf8');
    const spec = JSON.parse(raw);
    expect(spec.fy_app_spec_version).toBe('1');
    expect(spec.name).toBe('my-app');
    expect(spec.entities[0].name).toBe('Shipment');
    expect(spec.entities[0].fsm.transitions).toHaveLength(2);
    expect(spec.entities[0].fsm.transitions[0]).toEqual({
      from: 'pending', to: 'in_transit', event: 'dispatch', guard: null,
    });
  });

  it('writes app.yoke as the source of truth and derives fy-app.json from it', async () => {
    await runAppCreate({ ...HEADLESS_OPTS, cwd: tmp }, 'my-app');
    const source = await readFile(join(tmp, 'my-app', 'app.yoke'), 'utf8');
    expect(source).toContain('app `my-app` "my-app"');
    expect(source).toContain('entity Shipment {');
    expect(source).toContain('tracking_number: text');
    expect(source).toContain('weight: number');
    expect(source).toContain('initial pending');
    expect(source).toContain('dispatch: pending -> in_transit');
    await init();
    const compiled = compile(source);
    expect(compiled.ok).toBe(true);
    if (!compiled.ok) return;
    expect(compiled.doc.meta.slug).toBe('my-app');
    const raw = JSON.parse(await readFile(join(tmp, 'my-app', 'fy-app.json'), 'utf8'));
    expect(raw.$comment).toMatch(/app\.yoke is the source of truth/);
    expect(raw.extension_id).toBe('example.my-app');
    expect(fyAppFromCompiled(compiled.doc, 'my-app')).toEqual(FyAppSpecSchema.parse(raw));
    expect(raw.entities[0].fsm.states).toEqual(['pending', 'in_transit', 'delivered']);
  });

  it('scaffolds a workflow that names its terminal states and a retry key', async () => {
    await runAppCreate({ ...HEADLESS_OPTS, cwd: tmp }, 'my-app');
    const source = await readFile(join(tmp, 'my-app', 'app.yoke'), 'utf8');
    expect(source).toContain('terminal delivered');
    expect(source).toContain('idempotency job, event, client_key');
    await init();
    const result = lint(source, 'cli');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const rules = result.findings.map((f) => f.rule);
    for (const rule of ['fsm/idempotency-omitted', 'fsm/no-terminal', 'fsm/dead-end-state']) {
      expect(rules).not.toContain(rule);
    }
  });

  it('refuses to overwrite existing project', async () => {
    await runAppCreate({ ...HEADLESS_OPTS, cwd: tmp }, 'my-app');
    await expect(
      runAppCreate({ ...HEADLESS_OPTS, cwd: tmp }, 'my-app'),
    ).rejects.toThrow(/refusing to overwrite/i);
  });

  it('writes into cwd when no name arg provided', async () => {
    await runAppCreate({ ...HEADLESS_OPTS, entity: 'Widget', cwd: tmp }, undefined);
    const files = await listAll(tmp);
    expect(files).toContain('fy-app.json');
  });

  it('--json mode emits valid JSON summary to stdout', async () => {
    const written: string[] = [];
    const orig = process.stdout.write.bind(process.stdout);
    process.stdout.write = (s: unknown) => { written.push(String(s)); return true; };
    try {
      await runAppCreate({ ...HEADLESS_OPTS, json: true, cwd: tmp }, 'json-app');
    } finally {
      process.stdout.write = orig;
    }
    const output = written.join('');
    const parsed = JSON.parse(output);
    expect(parsed.status).toBe('ok');
    expect(parsed.project).toBe('json-app');
    expect(Array.isArray(parsed.files_written)).toBe(true);
    expect(parsed.files_written).toHaveLength(17);
    expect(parsed.next_steps).toContain('npm install');
  });

  it('rejects invalid field type', async () => {
    await expect(
      runAppCreate({ ...HEADLESS_OPTS, fields: 'id:uuid', cwd: tmp }, 'bad-app'),
    ).rejects.toThrow();
  });

  it('rejects missing --initial when --states provided', async () => {
    await expect(
      runAppCreate({ ...HEADLESS_OPTS, initial: '', cwd: tmp }, 'bad-app'),
    ).rejects.toThrow(/initial state/i);
  });
});
