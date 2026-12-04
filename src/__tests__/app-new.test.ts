import { describe, it, expect, beforeEach, afterEach, beforeAll } from 'vitest';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compile, init } from '@fastyoke/lang';
import { runAppNew, runAppTemplates } from '../commands/app-new.js';

let tmp: string;
let stdout: string[];
const origOut = process.stdout.write.bind(process.stdout);
const origErr = process.stderr.write.bind(process.stderr);

beforeAll(async () => {
  await init();
});

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'fy-app-new-'));
  stdout = [];
  process.stdout.write = ((s: unknown) => (stdout.push(String(s)), true)) as typeof process.stdout.write;
  process.stderr.write = (() => true) as typeof process.stderr.write;
});

afterEach(async () => {
  process.stdout.write = origOut;
  process.stderr.write = origErr;
  await rm(tmp, { recursive: true, force: true });
});

const base = { print: false, force: false } as const;

describe('fy app new', () => {
  it('writes app.yoke from a template, and it compiles', async () => {
    const result = await runAppNew({ ...base, cwd: tmp }, 'helpdesk');
    expect(result.wrote).toBe(join(tmp, 'app.yoke'));
    const source = await readFile(join(tmp, 'app.yoke'), 'utf8');
    expect(source).toBe(result.source);
    expect(compile(source).ok).toBe(true);
  });

  it('takes a slug and a title, and prints with --print', async () => {
    await runAppNew({ ...base, print: true, slug: 'desk', title: 'Desk', cwd: tmp }, 'approvals');
    expect(stdout.join('').startsWith('app `desk` "Desk" {')).toBe(true);
  });

  it('refuses to overwrite without --force', async () => {
    await writeFile(join(tmp, 'app.yoke'), 'keep me');
    await expect(runAppNew({ ...base, cwd: tmp }, 'helpdesk')).rejects.toThrow(/--force/);
    expect(await readFile(join(tmp, 'app.yoke'), 'utf8')).toBe('keep me');
    await runAppNew({ ...base, force: true, cwd: tmp }, 'helpdesk');
    expect(await readFile(join(tmp, 'app.yoke'), 'utf8')).toMatch(/^app `helpdesk`/);
  });

  it('builds a recipe file', async () => {
    await writeFile(
      join(tmp, 'library.json'),
      JSON.stringify({
        id: 'library',
        title: 'Library',
        summary: 'Books and loans.',
        app: { slug: 'library', title: 'Library', tagline: 'Who has which book.', category: 'Education', icon: 'book' },
        steps: [
          { pattern: 'record-crud', params: { noun: 'book', fields: ['title: text required'] } },
          { pattern: 'lifecycle', params: { entity: 'Book', states: ['Available', 'OnLoan', 'Lost'] } },
        ],
      }),
    );
    const result = await runAppNew({ ...base, recipe: 'library.json', out: 'library.yoke', cwd: tmp });
    expect(result.source).toContain('entity Book "Book" plural "Books" {');
    expect(compile(await readFile(join(tmp, 'library.yoke'), 'utf8')).ok).toBe(true);
  });

  it('names the templates when the one asked for does not exist', async () => {
    await expect(runAppNew({ ...base, cwd: tmp }, 'nope')).rejects.toThrow(/helpdesk/);
    await expect(runAppNew({ ...base, cwd: tmp })).rejects.toThrow(/name a template/);
  });

  it('reports the failing step of a bad recipe', async () => {
    await writeFile(
      join(tmp, 'bad.json'),
      JSON.stringify({
        id: 'bad',
        title: 'Bad',
        summary: 'Fails.',
        app: { slug: 'bad', title: 'Bad', tagline: 't', category: 'c', icon: 'box' },
        steps: [{ pattern: 'lifecycle', params: { entity: 'Nope', states: ['A', 'B'] } }],
      }),
    );
    await expect(runAppNew({ ...base, recipe: 'bad.json', cwd: tmp })).rejects.toThrow(/step 1: template\/not-found/);
  });
});

describe('fy app templates', () => {
  it('lists the templates', () => {
    const recipes = runAppTemplates({ json: false });
    for (const r of recipes) expect(stdout.join('')).toContain(r.id);
  });
});
