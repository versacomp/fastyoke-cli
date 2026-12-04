import { describe, it, expect, beforeAll } from 'vitest';
import { mkdtemp, readFile, access, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { init, lint } from '@fastyoke/lang';
import { errorCount } from '../lang/load.js';
import { runAppScaffold, ScaffoldRefused, type ScaffoldModel } from '../commands/app-scaffold.js';

const ILLEGAL = 'app `jobs` "Jobs" {}\nentity Job {\n  workflow {\n    initial Open\n    states Open\n    close: Open -> Closed\n  }\n}\n';

beforeAll(async () => {
  await init();
});

function stub(emit: () => string): ScaffoldModel & { calls: number } {
  const model = {
    calls: 0,
    complete() {
      model.calls += 1;
      if (model.calls > 1) throw new Error('the model was called a second time');
      return emit();
    },
  };
  return model;
}

describe('fy app scaffold --prompt', () => {
  it('repairs one illegal transition and writes a file the linter accepts', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fy-scaffold-'));
    const model = stub(() => ILLEGAL);
    const result = await runAppScaffold({
      prompt: 'a job that closes',
      cwd: dir,
      out: 'app.yoke',
      model,
    });
    expect(model.calls).toBe(1);
    expect(result.calls).toBe(1);
    const written = await readFile(result.file, 'utf8');
    const report = lint(written, 'tenant');
    expect(report.ok).toBe(true);
    if (report.ok) {
      expect(errorCount(report.findings)).toBe(0);
      expect(report.findings.some((f) => f.rule === 'fsm/unknown-state')).toBe(false);
    }
  });

  it('reads the source from a model command and still repairs only once', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fy-scaffold-'));
    const script = join(dir, 'model.mjs');
    await writeFile(script, `process.stdin.resume();\nprocess.stdout.write(${JSON.stringify(ILLEGAL)});\n`);
    const result = await runAppScaffold({
      prompt: 'a job that closes',
      cwd: dir,
      out: 'out.yoke',
      modelCmd: `node ${script}`,
    });
    expect(result.calls).toBe(1);
    const written = await readFile(result.file, 'utf8');
    const report = lint(written, 'tenant');
    expect(report.ok).toBe(true);
    if (report.ok) expect(errorCount(report.findings)).toBe(0);
  });

  it('writes nothing and does not call the model again when the source stays illegal', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fy-scaffold-'));
    const model = stub(() => 'this is not a yoke file');
    await expect(
      runAppScaffold({ prompt: 'anything', cwd: dir, out: 'app.yoke', model }),
    ).rejects.toBeInstanceOf(ScaffoldRefused);
    expect(model.calls).toBe(1);
    await expect(access(join(dir, 'app.yoke'))).rejects.toThrow();
  });

  it('never writes from: and never repairs it', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fy-scaffold-'));
    const model = stub(
      () =>
        'app `jobs` "Jobs" {}\nentity Job {\n  workflow {\n    initial Open\n    states Open, Closed\n    from: Open -> Closed\n  }\n}\n',
    );
    await expect(
      runAppScaffold({ prompt: 'a job', cwd: dir, out: 'app.yoke', model }),
    ).rejects.toThrow(/does not parse \(syntax\/unexpected-token: unexpected `from`\)/);
    expect(model.calls).toBe(1);
    await expect(access(join(dir, 'app.yoke'))).rejects.toThrow();
  });

  it('never writes a reserved word used as a name', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fy-scaffold-'));
    const model = stub(
      () =>
        'app `jobs` "Jobs" {}\nentity from {\n  workflow {\n    initial Open\n    states Open\n    close: Open -> Open\n  }\n}\n',
    );
    await expect(
      runAppScaffold({ prompt: 'a job', cwd: dir, out: 'app.yoke', model }),
    ).rejects.toThrow(/does not parse \(syntax\/expected: expected the entity name, found `from`\)/);
    expect(model.calls).toBe(1);
    await expect(access(join(dir, 'app.yoke'))).rejects.toThrow();
  });

  it('writes a backticked reserved name and the from keyword', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fy-scaffold-'));
    const source = [
      'app `jobs` "Jobs" {}',
      'entity Job {',
      '  `from`: text',
      '  // from: Open',
      '  workflow {',
      '    initial Open',
      '    states Open, Closed',
      '    close: Open -> Closed',
      '  }',
      '}',
      'query open = select * from Job',
      '',
    ].join('\n');
    const model = stub(() => source);
    const result = await runAppScaffold({ prompt: 'a job', cwd: dir, out: 'app.yoke', model });
    expect(model.calls).toBe(1);
    const written = await readFile(result.file, 'utf8');
    expect(written).toContain('`from`: text');
    expect(written).toContain('select * from Job');
    expect(written).toContain('// from: Open');
    const report = lint(written, 'tenant');
    expect(report.ok).toBe(true);
    if (report.ok) expect(errorCount(report.findings)).toBe(0);
  });
});
