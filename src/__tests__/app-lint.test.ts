import { describe, it, expect, beforeEach, afterEach, beforeAll } from 'vitest';
import { mkdtemp, rm, writeFile, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { init } from '@fastyoke/lang';
import { runAppLint } from '../commands/app-lint.js';

const CORPUS = resolve(process.cwd(), 'test/corpus');

let tmp: string;
let stdout: string[];
let stderr: string[];
const origOut = process.stdout.write.bind(process.stdout);
const origErr = process.stderr.write.bind(process.stderr);

beforeAll(async () => {
  await init();
});

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'fy-app-lint-'));
  stdout = [];
  stderr = [];
  process.stdout.write = ((s: unknown) => {
    stdout.push(String(s));
    return true;
  }) as typeof process.stdout.write;
  process.stderr.write = ((s: unknown) => {
    stderr.push(String(s));
    return true;
  }) as typeof process.stderr.write;
});

afterEach(async () => {
  process.stdout.write = origOut;
  process.stderr.write = origErr;
  await rm(tmp, { recursive: true, force: true });
});

/** A source with no findings: a bare kebab slug (backticked, so it is the slug verbatim), a terminal state, every state reachable, a named retry key. */
const CLEAN = `app \`tasks\` "Tasks" {
  tagline "A task list."
  category "Test"
  icon box
}

entity Task {
  title: text required

  workflow {
    initial Backlog
    states Backlog, Done
    terminal Done
    idempotency job, event, client_key

    finish: Backlog -> Done
  }
}
`;

describe('fy app lint', () => {
  it('reports nothing for a clean source and defaults to app.yoke', async () => {
    await writeFile(join(tmp, 'app.yoke'), CLEAN, 'utf8');
    const result = await runAppLint({ json: false, cwd: tmp });
    expect(result.file).toBe('app.yoke');
    expect(result.profile).toBe('cli');
    expect(result.findings).toEqual([]);
    expect(result.errors).toBe(0);
    expect(stderr.join('')).toMatch(/no findings under cli/);
  });

  it('reports the findings of a source with problems, errors counted', async () => {
    // A dead-end state that is not terminal, and an unreachable one.
    const source = CLEAN.replace('states Backlog, Done', 'states Backlog, Done, Limbo, Lost');
    await writeFile(join(tmp, 'app.yoke'), source, 'utf8');
    const result = await runAppLint({ json: false, cwd: tmp, profile: 'tenant' });
    expect(result.findings.length).toBeGreaterThan(0);
    const rules = result.findings.map((f) => f.rule);
    expect(rules.some((r) => r.startsWith('fsm/'))).toBe(true);
    expect(result.errors).toBe(result.findings.filter((f) => f.severity === 'error').length);
    const text = stderr.join('');
    for (const f of result.findings) expect(text).toContain(f.rule);
  });

  it('emits JSON on stdout with --json', async () => {
    await copyFile(join(CORPUS, 'every-guard-form.yoke'), join(tmp, 'g.yoke'));
    const result = await runAppLint({ json: true, cwd: tmp, profile: 'tenant' }, 'g.yoke');
    const parsed = JSON.parse(stdout.join(''));
    expect(parsed.file).toBe('g.yoke');
    expect(parsed.profile).toBe('tenant');
    expect(parsed.findings).toEqual(result.findings);
    expect(parsed.errors).toBe(result.errors);
  });

  it('prints a suggestion an agent can apply, and --json includes the ops', async () => {
    const source = `app \`tasks\` "Tasks" {
  tagline "A task list."
  category "Test"
  icon box
}

entity Job {
  title: text

  workflow {
    initial Open
    states Open
    close: Open -> Closed
  }
}
`;
    await writeFile(join(tmp, 'app.yoke'), source, 'utf8');
    const human = await runAppLint({ json: false, cwd: tmp, profile: 'tenant' });
    expect(human.errors).toBeGreaterThan(0);
    const unknown = human.findings.find((f) => f.rule === 'fsm/unknown-state');
    expect(unknown?.suggestion?.ops).toEqual([{ op: 'add_state', board: 'Job', name: 'Closed' }]);
    expect(stderr.join('')).toContain('because:');

    stdout.length = 0;
    const json = await runAppLint({ json: true, cwd: tmp, profile: 'tenant' });
    const parsed = JSON.parse(stdout.join('')) as { findings: typeof json.findings };
    expect(parsed.findings).toEqual(json.findings);
    expect(parsed.findings.find((f) => f.rule === 'fsm/unknown-state')?.suggestion?.ops).toEqual([
      { op: 'add_state', board: 'Job', name: 'Closed' },
    ]);
  });

  it('throws the compiler report for a source that does not compile', async () => {
    await writeFile(join(tmp, 'app.yoke'), 'app x "X" {\n', 'utf8');
    await expect(runAppLint({ json: false, cwd: tmp })).rejects.toThrow(/does not compile/);
  });

  it('refuses an unknown profile', async () => {
    await writeFile(join(tmp, 'app.yoke'), CLEAN, 'utf8');
    await expect(runAppLint({ json: false, cwd: tmp, profile: 'internal' })).rejects.toThrow(/unknown lint profile/);
  });
});
