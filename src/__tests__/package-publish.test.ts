import { describe, it, expect, beforeEach, afterEach, beforeAll } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { init } from '@fastyoke/lang';
import { HubClient } from '../hub.js';
import { PackageRefused, runPackagePublish } from '../commands/package-publish.js';

let tmp: string;
const origOut = process.stdout.write.bind(process.stdout);
const origErr = process.stderr.write.bind(process.stderr);

beforeAll(async () => {
  await init();
});

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'fy-package-publish-'));
  process.stdout.write = (() => true) as typeof process.stdout.write;
  process.stderr.write = (() => true) as typeof process.stderr.write;
});

afterEach(async () => {
  process.stdout.write = origOut;
  process.stderr.write = origErr;
  await rm(tmp, { recursive: true, force: true });
});

const CLEAN = `app hvac-core "HVAC core" {
  tagline "Jobs."
  category "Test"
  icon wrench
}

entity Job {
  title: text

  workflow {
    initial Open
    states Open, Closed
    terminal Closed

    close: Open -> Closed
  }
}
`;

function fakeHub() {
  const calls: { url: string; body: { version?: string; source?: string } }[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as { version?: string; source?: string }) : {};
    calls.push({ url: String(input), body });
    return new Response(JSON.stringify({ slug: 'fastyoke.hvac-core', version: body.version }), {
      status: 201,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
  const hub = new HubClient({ url: 'https://hub.test/', token: 'tok', fetchImpl });
  return { hub, calls };
}

describe('fy package publish', () => {
  it('posts the source after a clean compile and lint', async () => {
    await writeFile(join(tmp, 'core.yoke'), CLEAN, 'utf8');
    const { hub, calls } = fakeHub();
    const result = await runPackagePublish(
      { version: '1.2', dryRun: false, json: false, cwd: tmp, hub },
      'core.yoke',
    );
    expect(result.posted).toBe(true);
    expect(result.slug).toBe('fastyoke.hvac-core');
    expect(result.version).toBe('1.2');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('https://hub.test/api/v1/tenant/marketplace/packages');
    expect(calls[0]?.body.version).toBe('1.2');
    expect(calls[0]?.body.source).toBe(CLEAN);
    expect(calls[0]?.body.source).not.toContain('entity Visit');
  });

  it('refuses a package that does not compile and posts nothing', async () => {
    await writeFile(join(tmp, 'core.yoke'), 'this is not yoke\n', 'utf8');
    const { hub, calls } = fakeHub();
    await expect(
      runPackagePublish({ version: '1.2', dryRun: false, json: false, cwd: tmp, hub }, 'core.yoke'),
    ).rejects.toThrow(/does not compile/);
    expect(calls).toHaveLength(0);
  });

  it('refuses a package that does not lint and posts nothing', async () => {
    const source = CLEAN.replace('states Open, Closed', 'states Open, Closed, Limbo, Lost');
    await writeFile(join(tmp, 'core.yoke'), source, 'utf8');
    const { hub, calls } = fakeHub();
    await expect(
      runPackagePublish({ version: '1.2', dryRun: false, json: false, cwd: tmp, hub }, 'core.yoke'),
    ).rejects.toBeInstanceOf(PackageRefused);
    expect(calls).toHaveLength(0);
  });

  it('refuses a version range before reading the hub', async () => {
    const { hub, calls } = fakeHub();
    await expect(
      runPackagePublish({ version: '^1.2', dryRun: false, json: false, cwd: tmp, hub }, 'core.yoke'),
    ).rejects.toThrow(/package\/version/);
    expect(calls).toHaveLength(0);
  });
});
