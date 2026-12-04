import { spawn } from 'node:child_process';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';
import { edit, lint, type EditOp, type Finding } from '@fastyoke/lang';
import { ensureLang, errorCount } from '../lang/load.js';

/** The model source is still illegal after the one repair, or no model was given. */
export class ScaffoldRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScaffoldRefused';
  }
}

/** Something that turns the operator's prompt into Yoke source. The CLI does not embed one. */
export interface ScaffoldModel {
  complete(prompt: string): Promise<string> | string;
}

export interface AppScaffoldOpts {
  /** The operator's ask. */
  prompt: string;
  /** The file to write. `app.yoke` in `cwd` when omitted. */
  out?: string;
  cwd: string;
  /** Overwrite an existing file. */
  force?: boolean;
  /** A model injected by a test, or by a caller that already holds one. */
  model?: ScaffoldModel;
  /** A command that reads the prompt on stdin and writes a `.yoke` on stdout. */
  modelCmd?: string;
}

export interface AppScaffoldResult {
  file: string;
  source: string;
  /** Model calls. The command refuses a second one. */
  calls: number;
}

/**
 * `fy app scaffold --prompt "…"`. One model call writes a candidate. Lint
 * runs. A source that does not parse is not written and is not repaired:
 * the compiler's report is the grammar check. A provider grammar mask, if
 * the operator has one, stays inside the model command. This command does
 * not tokenize. When error findings carry `suggestion.ops`, those edits are
 * applied once through the language crate and lint runs again. A source
 * that is still illegal is not written, and the model is not called again.
 */
export async function runAppScaffold(opts: AppScaffoldOpts): Promise<AppScaffoldResult> {
  const model = opts.model ?? (opts.modelCmd ? commandModel(opts.modelCmd) : undefined);
  if (!model) {
    throw new ScaffoldRefused('scaffold needs a model command; the CLI does not embed one');
  }
  await ensureLang();
  let calls = 0;
  const raw = await model.complete(opts.prompt);
  calls += 1;
  let source = stripFence(String(raw));
  let result = lint(source, 'tenant');
  if (!result.ok) {
    const first = result.report.errors[0];
    const detail = first ? `${first.code}: ${first.message}` : 'the compiler reported no diagnostic';
    throw new ScaffoldRefused(`the model source does not parse (${detail}); nothing was written`);
  }
  if (errorCount(result.findings) > 0) {
    const ops = errorOps(result.findings);
    if (ops.length === 0) {
      throw new ScaffoldRefused('the model source has ruleset errors and no suggestion to apply');
    }
    for (const op of ops) {
      const edited = edit(source, op);
      if (!edited.ok) {
        throw new ScaffoldRefused('a suggestion did not apply');
      }
      source = edited.source;
    }
    result = lint(source, 'tenant');
    if (!result.ok || errorCount(result.findings) > 0) {
      throw new ScaffoldRefused('the source is still illegal after one repair; nothing was written');
    }
  }
  if (calls !== 1) {
    throw new ScaffoldRefused('scaffold refuses a second model round');
  }
  const file = opts.out ?? 'app.yoke';
  const cwd = opts.cwd || process.cwd();
  const path = isAbsolute(file) ? file : join(cwd, file);
  let exists = false;
  try {
    await access(path);
    exists = true;
  } catch {
    exists = false;
  }
  if (exists && !opts.force) {
    throw new ScaffoldRefused(`${file} already exists; pass --force to overwrite`);
  }
  await mkdir(dirname(path), { recursive: true });
  const text = source.endsWith('\n') ? source : `${source}\n`;
  await writeFile(path, text);
  return { file: path, source: text, calls };
}

/** A process the operator named. The prompt is stdin; the source is stdout. */
export function commandModel(cmd: string): ScaffoldModel {
  return {
    complete(prompt: string) {
      return new Promise((resolve, reject) => {
        const child = spawn(cmd, { shell: true, stdio: ['pipe', 'pipe', 'inherit'] });
        if (!child.stdin || !child.stdout) {
          reject(new ScaffoldRefused('the model command could not be started'));
          return;
        }
        const chunks: Buffer[] = [];
        child.stdout.on('data', (chunk: Buffer) => {
          chunks.push(chunk);
        });
        let settled = false;
        const fail = (err: Error) => {
          if (settled) return;
          settled = true;
          reject(err);
        };
        child.on('error', fail);
        child.on('close', (code) => {
          if (settled) return;
          settled = true;
          if (code === 0) resolve(Buffer.concat(chunks).toString('utf8'));
          else reject(new ScaffoldRefused(`model command exited ${code ?? 'null'}`));
        });
        child.stdin.write(prompt);
        child.stdin.end();
      });
    },
  };
}

function stripFence(text: string): string {
  const fences = text.match(/```[a-z]*\n[\s\S]*?```/g);
  if (fences && fences.length > 1) {
    throw new ScaffoldRefused('the model returned more than one fenced block');
  }
  const one = text.match(/```[a-z]*\n([\s\S]*?)```/);
  const inner = one?.[1];
  if (inner !== undefined) return inner.trim();
  return text.trim();
}

function errorOps(findings: Finding[]): EditOp[] {
  const ops: EditOp[] = [];
  for (const finding of findings) {
    if (finding.severity !== 'error' || !finding.suggestion) continue;
    for (const op of finding.suggestion.ops) ops.push(op);
  }
  return ops;
}
