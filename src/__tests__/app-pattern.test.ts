import { describe, it, expect, beforeEach, afterEach, beforeAll } from 'vitest';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compile, init } from '@fastyoke/lang';
import { parseSets, runAppPattern, runAppPatterns } from '../commands/app-pattern.js';

const APP = `app desk "Desk" {
  tagline "t"
  category "Support"
  icon inbox
}
`;

let tmp: string;
let stdout: string[];
const origWrite = process.stdout.write.bind(process.stdout);
const origErr = process.stderr.write.bind(process.stderr);

beforeAll(async () => {
  await init();
});

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'fy-app-pattern-'));
  await writeFile(join(tmp, 'app.yoke'), APP);
  stdout = [];
  process.stdout.write = ((s: unknown) => {
    stdout.push(String(s));
    return true;
  }) as typeof process.stdout.write;
  process.stderr.write = (() => true) as typeof process.stderr.write;
});

afterEach(async () => {
  process.stdout.write = origWrite;
  process.stderr.write = origErr;
  await rm(tmp, { recursive: true, force: true });
});

describe('parseSets', () => {
  it('reads key=value pairs and turns a repeated key into a list', () => {
    expect(parseSets(['noun=work order', 'fields=a: text', 'fields=b: number', 'x=1=2'])).toEqual({
      noun: 'work order',
      fields: ['a: text', 'b: number'],
      x: '1=2',
    });
    expect(() => parseSets(['novalue'])).toThrow(/key=value/);
  });
});

describe('fy app pattern', () => {
  it('prints the source with the pattern applied, leaving the file alone', async () => {
    const result = await runAppPattern({ set: ['noun=ticket'], write: false, cwd: tmp }, 'record-crud');
    expect(stdout.join('')).toBe(result.source);
    expect(result.source).toContain('entity Ticket "Ticket" plural "Tickets" {');
    expect(await readFile(join(tmp, 'app.yoke'), 'utf8')).toBe(APP);
  });

  it('writes the file with --write, and patterns chain', async () => {
    await runAppPattern({ set: ['noun=ticket'], write: true, cwd: tmp }, 'record-crud');
    await runAppPattern(
      { set: ['entity=Ticket', 'states=New,Open,Resolved'], write: true, cwd: tmp },
      'lifecycle',
      'app.yoke',
    );
    const source = await readFile(join(tmp, 'app.yoke'), 'utf8');
    expect(source).toContain('resolve: Open -> Resolved');
    expect(compile(source).ok).toBe(true);
  });

  it('throws with the template diagnostics and changes nothing', async () => {
    await expect(
      runAppPattern({ set: ['entity=Nope', 'states=A,B'], write: true, cwd: tmp }, 'lifecycle'),
    ).rejects.toThrow(/template\/not-found \(entity\)/);
    expect(await readFile(join(tmp, 'app.yoke'), 'utf8')).toBe(APP);
  });
});

describe('fy app patterns', () => {
  it('lists the catalogue as JSON', async () => {
    const patterns = await runAppPatterns({ json: true });
    expect(JSON.parse(stdout.join('')).map((p: { id: string }) => p.id)).toEqual(patterns.map((p) => p.id));
    expect(patterns.map((p) => p.id)).toContain('lifecycle');
  });
});
