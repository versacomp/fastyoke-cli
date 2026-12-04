import { describe, it, expect, beforeEach, afterEach, beforeAll } from 'vitest';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { init } from '@fastyoke/lang';
import { parsePick, runAppFix } from '../commands/app-fix.js';

const APP = `app shop "Shop" {
  tagline "t"
  category "Retail"
  icon cart
}

entity Order {
  title: text required
  email: text

  workflow {
    initial Open
    states Open, Paid, Shipped
    pay: Open -> Paid
    ship: Paid -> Shipped
  }
}

page orders "Orders" list Order {
  list Order columns [title]
}

page order-detail "Order" detail Order {
  section "Details" { field title }
}

nav [orders, order-detail]
`;

let tmp: string;
let stdout: string[];
let stderr: string[];
const origOut = process.stdout.write.bind(process.stdout);
const origErr = process.stderr.write.bind(process.stderr);

beforeAll(async () => {
  await init();
});

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'fy-app-fix-'));
  await writeFile(join(tmp, 'app.yoke'), APP);
  stdout = [];
  stderr = [];
  process.stdout.write = ((s: unknown) => (stdout.push(String(s)), true)) as typeof process.stdout.write;
  process.stderr.write = ((s: unknown) => (stderr.push(String(s)), true)) as typeof process.stderr.write;
});

afterEach(async () => {
  process.stdout.write = origOut;
  process.stderr.write = origErr;
  await rm(tmp, { recursive: true, force: true });
});

describe('parsePick', () => {
  it('reads <rule>@<subject>=<n>', () => {
    expect(parsePick('fsm/dead-end-state@Order:Shipped=2')).toEqual({
      rule: 'fsm/dead-end-state',
      subject: 'Order:Shipped',
      option: 1,
    });
    expect(() => parsePick('fsm/no-terminal=1')).toThrow(/expected/);
    expect(() => parsePick('fsm/no-terminal@Order=0')).toThrow(/expected/);
  });
});

describe('fy app fix', () => {
  it('applies what needs no decision and prints the source', async () => {
    const result = await runAppFix({ pick: [], write: false, json: false, cwd: tmp });
    expect(stdout.join('')).toBe(result.source);
    // Shipped is the only way out, so it becomes terminal on its own.
    expect(result.source).toContain('terminal Shipped');
    expect(result.source).toContain('email: text pii');
    expect(result.source).toContain('nav [orders]');
    expect(result.source).toContain('idempotency job, event, client_key');
    expect(await readFile(join(tmp, 'app.yoke'), 'utf8')).toBe(APP);
    expect(stderr.join('')).toMatch(/applied 4 fixes/);
  });

  it('applies a --pick and writes with --write', async () => {
    await writeFile(join(tmp, 'app.yoke'), APP.replace('email: text', 'email: text\n  total: number'));
    const result = await runAppFix(
      { pick: ['entity/money-as-number@Order.total=2'], write: true, json: false, cwd: tmp },
    );
    expect(result.wrote).toBe(join(tmp, 'app.yoke'));
    expect(await readFile(join(tmp, 'app.yoke'), 'utf8')).toContain('total: money EUR');
    expect(stdout.join('')).toBe('');
  });

  it('reports the decisions left as JSON', async () => {
    await writeFile(join(tmp, 'app.yoke'), APP.replace('email: text', 'email: text\n  total: number'));
    const result = await runAppFix({ pick: [], write: false, json: true, cwd: tmp });
    const report = JSON.parse(stdout.join(''));
    expect(report.remaining.map((f: { rule: string }) => f.rule)).toEqual(['entity/money-as-number']);
    expect(report.remaining[0].options[0]).toMatch(/money USD/);
    expect(result.remaining).toHaveLength(1);
  });

  it('refuses an unknown pick', async () => {
    await expect(runAppFix({ pick: ['fsm/no-terminal@Nope=1'], write: false, json: false, cwd: tmp })).rejects.toThrow(
      /no fix for fsm\/no-terminal on Nope/,
    );
  });
});
