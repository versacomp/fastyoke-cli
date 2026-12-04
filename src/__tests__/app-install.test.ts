import { describe, it, expect, beforeEach, afterEach, beforeAll } from 'vitest';
import { mkdtemp, rm, writeFile, mkdir, readFile, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { compile, init } from '@fastyoke/lang';
import { HubClient, hubFromEnv } from '../hub.js';
import { InstallRefused, runAppInstall } from '../commands/app-install.js';
import { runAppExport } from '../commands/app-export.js';

const CORPUS = resolve(process.cwd(), 'test/corpus');

let tmp: string;
const origOut = process.stdout.write.bind(process.stdout);
const origErr = process.stderr.write.bind(process.stderr);

beforeAll(async () => {
  await init();
});

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'fy-app-install-'));
  process.stdout.write = (() => true) as typeof process.stdout.write;
  process.stderr.write = (() => true) as typeof process.stderr.write;
});

afterEach(async () => {
  process.stdout.write = origOut;
  process.stderr.write = origErr;
  await rm(tmp, { recursive: true, force: true });
});

interface Call {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

/** A hub that remembers the slugs it holds and every request it saw. */
function fakeHub(installed: Record<string, { yoke_doc: unknown; source: string | null }> = {}) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const headers = Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>));
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    calls.push({ method, url, headers, body });
    const m = /\/tenant-yokes(?:\/([^/?]+))?$/.exec(url);
    const slug = m?.[1] ? decodeURIComponent(m[1]) : undefined;
    const reply = (status: number, payload: unknown) =>
      new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json' } });
    if (method === 'GET' && slug) {
      const found = installed[slug];
      return found ? reply(200, { yoke_doc: found.yoke_doc, source: found.source, warnings: [] }) : reply(404, { error: 'not found' });
    }
    if (method === 'POST') {
      const doc = body as { meta: { slug: string }; source?: string };
      installed[doc.meta.slug] = { yoke_doc: doc, source: doc.source ?? null };
      return reply(201, { apps_inserted: 1, revision: 1, findings: [] });
    }
    if (method === 'PUT' && slug) {
      const doc = body as { source?: string };
      installed[slug] = { yoke_doc: doc, source: doc.source ?? null };
      return reply(200, { apps_inserted: 0, revision: 2, findings: [] });
    }
    return reply(500, { error: 'unexpected' });
  }) as typeof fetch;
  const hub = new HubClient({ url: 'https://hub.test/', token: 'tok', fetchImpl });
  return { hub, calls, installed };
}

const APP = `app \`tasks\` "Tasks" {
  tagline "A task list."
  category "Test"
  icon box
}

script score compute using db read from "scripts/score.js"

entity Task {
  title: text required

  workflow {
    initial Backlog
    states Backlog, Done
    terminal Done

    finish: Backlog -> Done
  }
}
`;

describe('fy app install', () => {
  it('compiles, inlines the sidecar, lints and POSTs a new slug with the source', async () => {
    await writeFile(join(tmp, 'app.yoke'), APP, 'utf8');
    await mkdir(join(tmp, 'scripts'), { recursive: true });
    await writeFile(join(tmp, 'scripts', 'score.js'), 'export function compute(ctx) { return db.from("Task").rows().length; }\n', 'utf8');
    const { hub, calls } = fakeHub();
    const result = await runAppInstall({ dryRun: false, force: false, json: false, cwd: tmp, hub }, 'app.yoke');
    expect(result.action).toBe('create');
    expect(result.slug).toBe('tasks');
    expect(result.inlined).toEqual(['scripts/score.js']);
    expect(result.errors).toBe(0);
    expect(calls.map((c) => c.method)).toEqual(['GET', 'POST']);
    const posted = calls[1]!.body as { source: string; scripts: Array<{ name: string; source?: string }>; meta: { slug: string } };
    expect(posted.source).toBe(APP);
    expect(posted.meta.slug).toBe('tasks');
    expect(posted.scripts[0]!.source).toContain('db.from("Task")');
    expect(calls[1]!.headers.authorization).toBe('Bearer tok');
    expect(calls[1]!.url).toBe('https://hub.test/api/v1/tenant/marketplace/tenant-yokes');
  });

  it('PUTs when the tenant already has the slug', async () => {
    await writeFile(join(tmp, 'app.yoke'), APP.replace('script score compute using db read from "scripts/score.js"\n', ''), 'utf8');
    const { hub, calls } = fakeHub({ tasks: { yoke_doc: {}, source: null } });
    const result = await runAppInstall({ dryRun: false, force: false, json: false, cwd: tmp, hub }, 'app.yoke');
    expect(result.action).toBe('update');
    expect(calls.map((c) => c.method)).toEqual(['GET', 'PUT']);
    expect(calls[1]!.url).toBe('https://hub.test/api/v1/tenant/marketplace/tenant-yokes/tasks');
  });

  it('posts nothing on a dry run and needs no hub', async () => {
    await writeFile(join(tmp, 'app.yoke'), APP.replace('script score compute using db read from "scripts/score.js"\n', ''), 'utf8');
    const result = await runAppInstall({ dryRun: true, force: false, json: false, cwd: tmp }, 'app.yoke');
    expect(result.action).toBe('none');
    expect(result.slug).toBe('tasks');
  });

  it('refuses a document with ruleset errors unless --force', async () => {
    // A transition to a state the workflow never declares is an error.
    const broken = APP.replace('script score compute using db read from "scripts/score.js"\n', '').replace('finish: Backlog -> Done', 'finish: Backlog -> Done\n    lose: Backlog -> Backlog when title == 1 && 1');
    // If that does not compile, fall back to a dead-end state that is not terminal — an error under tenant.
    const source = compile(broken).ok ? broken : APP.replace('script score compute using db read from "scripts/score.js"\n', '').replace('states Backlog, Done', 'states Backlog, Done, Limbo');
    await writeFile(join(tmp, 'app.yoke'), source, 'utf8');
    const { hub, calls } = fakeHub();
    await expect(runAppInstall({ dryRun: false, force: false, json: false, cwd: tmp, hub }, 'app.yoke')).rejects.toBeInstanceOf(InstallRefused);
    expect(calls).toHaveLength(0);
    const forced = await runAppInstall({ dryRun: false, force: true, json: false, cwd: tmp, hub }, 'app.yoke');
    expect(forced.action).toBe('create');
    expect(forced.errors).toBeGreaterThan(0);
  });

  it('names a sidecar it cannot read', async () => {
    await writeFile(join(tmp, 'app.yoke'), APP, 'utf8');
    await expect(runAppInstall({ dryRun: true, force: false, json: false, cwd: tmp }, 'app.yoke')).rejects.toThrow(/scripts\/score\.js, which cannot be read/);
  });

  it('surfaces the hub refusal message', async () => {
    await writeFile(join(tmp, 'app.yoke'), APP.replace('script score compute using db read from "scripts/score.js"\n', ''), 'utf8');
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ error: 'ruleset', findings: [{ rule: 'x', message: 'the hub said no' }] }), {
        status: 422,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch;
    const hub = new HubClient({ url: 'https://hub.test', token: 'tok', fetchImpl });
    await expect(runAppInstall({ dryRun: false, force: false, json: false, cwd: tmp, hub }, 'app.yoke')).rejects.toThrow(/the hub said no/);
  });
});

describe('fy app export', () => {
  it('writes the stored source when the hub has it', async () => {
    const { hub } = fakeHub({ tasks: { yoke_doc: {}, source: APP } });
    const result = await runAppExport({ out: 'tasks.yoke', cwd: tmp, hub }, 'tasks');
    expect(result.origin).toBe('stored');
    expect(await readFile(join(tmp, 'tasks.yoke'), 'utf8')).toBe(APP);
  });

  it('decompiles the document when no source is stored', async () => {
    const doc = JSON.parse(await readFile(join(CORPUS, 'minimal.yoke.json'), 'utf8')) as { meta: { slug: string } };
    const { hub } = fakeHub({ [doc.meta.slug]: { yoke_doc: doc, source: null } });
    const result = await runAppExport({ cwd: tmp, hub }, doc.meta.slug);
    expect(result.origin).toBe('decompiled');
    // The decompiled source is canonical, not the hand-written corpus text; it compiles back to the document.
    const again = compile(result.source);
    expect(again.ok).toBe(true);
    if (again.ok) expect(again.doc).toEqual(doc);
  });

  it('names an unknown slug', async () => {
    const { hub } = fakeHub();
    await expect(runAppExport({ cwd: tmp, hub }, 'nope')).rejects.toThrow(/no app 'nope'/);
  });
});

describe('the hub client', () => {
  it('reads the URL and token from the environment', () => {
    expect(() => hubFromEnv({}, {})).toThrow(/FASTYOKE_URL/);
    expect(() => hubFromEnv({ url: 'https://h' }, {})).toThrow(/FASTYOKE_TOKEN/);
    expect(hubFromEnv({}, { FASTYOKE_URL: 'https://h', FASTYOKE_TOKEN: 't' })).toBeInstanceOf(HubClient);
  });

  it('copies a corpus source through install and export unchanged', async () => {
    await copyFile(join(CORPUS, 'minimal.yoke'), join(tmp, 'minimal.yoke'));
    const { hub } = fakeHub();
    await runAppInstall({ dryRun: false, force: true, json: false, cwd: tmp, hub }, 'minimal.yoke');
    const result = await runAppExport({ cwd: tmp, hub }, 'fastyoke.minimal');
    expect(result.origin).toBe('stored');
    expect(result.source).toBe(await readFile(join(CORPUS, 'minimal.yoke'), 'utf8'));
  });
});
