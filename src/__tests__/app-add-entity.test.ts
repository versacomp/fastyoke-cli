import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm, readFile, readdir, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { init, lint } from '@fastyoke/lang';
import { runAppCreate } from '../commands/app-create.js';
import { runAppAddEntity } from '../commands/app-add-entity.js';

let tmp: string;
let projectDir: string;

const BASE_OPTS = {
  entity: 'Widget', fields: 'color:string', states: 'draft,active',
  initial: 'draft', transitions: 'draft:active:activate', yes: true, json: false, cwd: '',
};

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'fy-add-entity-test-'));
  projectDir = join(tmp, 'my-app');
  await runAppCreate({ ...BASE_OPTS, cwd: tmp }, 'my-app');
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

describe('runAppAddEntity', () => {
  it('adds 5 new entity files and updates 5 shared files', async () => {
    const beforeFiles = await listAll(projectDir);
    await runAppAddEntity(
      { fields: 'name:string,license:string', states: 'available,on_route', initial: 'available',
        transitions: 'available:on_route:assign', yes: true, cwd: projectDir },
      'Driver',
    );
    const afterFiles = await listAll(projectDir);
    const added = afterFiles.filter(f => !beforeFiles.includes(f));
    expect(added).toContain('src/entities/Driver.schema.ts');
    expect(added).toContain('src/entities/useDrivers.ts');
    expect(added).toContain('src/pages/DriverList.tsx');
    expect(added).toContain('src/pages/DriverDetail.tsx');
    expect(added).toContain('src/pages/DriverForm.tsx');
    expect(added).toHaveLength(5);
  });

  it('updates fy-app.json with new entity', async () => {
    await runAppAddEntity(
      { fields: 'name:string', states: 'available,on_route', initial: 'available',
        transitions: 'available:on_route:assign', yes: true, cwd: projectDir },
      'Driver',
    );
    const spec = JSON.parse(await readFile(join(projectDir, 'fy-app.json'), 'utf8'));
    expect(spec.entities).toHaveLength(2);
    expect(spec.entities[1]!.name).toBe('Driver');
  });

  it('adds the entity to app.yoke through the edit operations and re-derives fy-app.json', async () => {
    await runAppAddEntity(
      { fields: 'name:string,license:string', states: 'available,on_route', initial: 'available',
        transitions: 'available:on_route:assign', yes: true, cwd: projectDir },
      'Driver',
    );
    const source = await readFile(join(projectDir, 'app.yoke'), 'utf8');
    expect(source).toContain('entity Widget');
    expect(source).toContain('entity Driver');
    expect(source).toContain('name: text');
    expect(source).toContain('license: text');
    expect(source).toContain('initial available');
    expect(source).toMatch(/assign:\s*available -> on_route/);
    const spec = JSON.parse(await readFile(join(projectDir, 'fy-app.json'), 'utf8'));
    expect(spec.entities.map((e: { name: string }) => e.name)).toEqual(['Widget', 'Driver']);
    expect(spec.entities[1].fields).toEqual([{ name: 'name', type: 'string' }, { name: 'license', type: 'string' }]);
    expect(spec.entities[1].fsm).toEqual({
      initial_state: 'available',
      states: ['available', 'on_route'],
      transitions: [{ from: 'available', to: 'on_route', event: 'assign', guard: null }],
    });
  });

  it('gives the added workflow its terminal states and a retry key', async () => {
    await runAppAddEntity(
      { fields: 'name:string', states: 'available,on_route,retired', initial: 'available',
        transitions: 'available:on_route:assign,on_route:available:release,available:retired:retire',
        yes: true, cwd: projectDir },
      'Driver',
    );
    const source = await readFile(join(projectDir, 'app.yoke'), 'utf8');
    const driver = source.slice(source.indexOf('entity Driver'));
    expect(driver).toMatch(/terminal\s+retired/);
    expect(driver).toMatch(/idempotency\s+job, event, client_key/);
    await init();
    const result = lint(source, 'cli');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const onDriver = result.findings.filter((f) => f.subject?.id === 'Driver').map((f) => f.rule);
    for (const rule of ['fsm/idempotency-omitted', 'fsm/no-terminal', 'fsm/dead-end-state']) {
      expect(onDriver).not.toContain(rule);
    }
  });

  it('updates AGENTS.md to include new entity', async () => {
    await runAppAddEntity(
      { fields: 'name:string', states: 'available,on_route', initial: 'available',
        transitions: 'available:on_route:assign', yes: true, cwd: projectDir },
      'Driver',
    );
    const agents = await readFile(join(projectDir, 'AGENTS.md'), 'utf8');
    expect(agents).toContain('Driver');
    expect(agents).toContain('Widget');
  });

  it('refuses to run outside an app project (no fy-app.json)', async () => {
    const emptyDir = join(tmp, 'empty');
    await mkdir(emptyDir, { recursive: true });
    await expect(
      runAppAddEntity(
        { fields: 'name:string', states: 'a,b', initial: 'a',
          transitions: 'a:b:go', yes: true, cwd: emptyDir },
        'Driver',
      ),
    ).rejects.toThrow(/fy-app\.json/i);
  });

  it('rejects a transition string missing the event part', async () => {
    await expect(
      runAppAddEntity(
        { fields: 'name:string', states: 'a,b', initial: 'a',
          transitions: 'a:b',
          yes: true, cwd: projectDir },
        'Driver',
      ),
    ).rejects.toThrow(/expected from:to:event/i);
  });

  it('refuses to overwrite existing entity files', async () => {
    // Add Driver once
    await runAppAddEntity(
      { fields: 'name:string', states: 'available,on_route', initial: 'available',
        transitions: 'available:on_route:assign', yes: true, cwd: projectDir },
      'Driver',
    );
    // Adding Driver again should fail
    await expect(
      runAppAddEntity(
        { fields: 'name:string', states: 'available,on_route', initial: 'available',
          transitions: 'available:on_route:assign', yes: true, cwd: projectDir },
        'Driver',
      ),
    ).rejects.toThrow(/already exists/i);
  });
});
