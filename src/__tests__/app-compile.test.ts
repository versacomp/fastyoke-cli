import { describe, it, expect, beforeEach, afterEach, beforeAll } from 'vitest';
import { mkdtemp, rm, readFile, writeFile, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { compile, fmt, init } from '@fastyoke/lang';
import { runAppCompile } from '../commands/app-compile.js';
import { runAppDecompile } from '../commands/app-decompile.js';
import { runAppFmt } from '../commands/app-fmt.js';
import { inlineSidecars } from '../lang/bundle.js';

/** The language crate's corpus: every source compiles and formats canonically. */
const CORPUS = resolve(process.cwd(), 'test/corpus');

let tmp: string;
let stdout: string[];
const origWrite = process.stdout.write.bind(process.stdout);

beforeAll(async () => {
  await init();
});

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'fy-app-compile-'));
  stdout = [];
  process.stdout.write = ((s: unknown) => {
    stdout.push(String(s));
    return true;
  }) as typeof process.stdout.write;
});

afterEach(async () => {
  process.stdout.write = origWrite;
  await rm(tmp, { recursive: true, force: true });
});

describe('fy app compile', () => {
  it('writes the compiled document, equal to the corpus JSON', async () => {
    await copyFile(join(CORPUS, 'minimal.yoke'), join(tmp, 'minimal.yoke'));
    const result = await runAppCompile({ out: 'out.json', cwd: tmp }, 'minimal.yoke');
    expect(result.wrote).toBe(join(tmp, 'out.json'));
    const written = JSON.parse(await readFile(join(tmp, 'out.json'), 'utf8'));
    const expected = JSON.parse(await readFile(join(CORPUS, 'minimal.yoke.json'), 'utf8'));
    expect(written).toEqual(expected);
    expect(result.doc.meta.slug).toBe('fastyoke.minimal');
  });

  it('compiles the view corpus to its committed document', async () => {
    await copyFile(join(CORPUS, 'every-element-sugar.yoke'), join(tmp, 'views.yoke'));
    const result = await runAppCompile({ out: 'out.json', cwd: tmp }, 'views.yoke');
    const written = JSON.parse(await readFile(join(tmp, 'out.json'), 'utf8'));
    const expected = JSON.parse(await readFile(join(CORPUS, 'every-element-sugar.yoke.json'), 'utf8'));
    expect(written).toEqual(expected);
    expect((result.doc as { views?: { name: string }[] }).views?.map((v) => v.name)).toEqual(['lead-card', 'open-lead-row']);
  });

  it('prints to stdout without -o', async () => {
    await copyFile(join(CORPUS, 'minimal.yoke'), join(tmp, 'minimal.yoke'));
    const result = await runAppCompile({ cwd: tmp }, 'minimal.yoke');
    expect(result.wrote).toBe('stdout');
    expect(JSON.parse(stdout.join('')).meta.name).toBe('Minimal');
  });

  it('reports a source that does not compile with the line and column', async () => {
    await writeFile(join(tmp, 'bad.yoke'), 'app bad "Bad" {\n  tagline "x"\n\nentity {\n', 'utf8');
    await expect(runAppCompile({ cwd: tmp }, 'bad.yoke')).rejects.toThrow(/bad\.yoke does not compile[\s\S]*bad\.yoke:\d+:\d+: /);
  });

  it('names a missing file', async () => {
    await expect(runAppCompile({ cwd: tmp }, 'nope.yoke')).rejects.toThrow(/cannot read nope\.yoke/);
  });
});

describe('fy app decompile', () => {
  it('turns a compiled document back into source that compiles to the same document', async () => {
    await copyFile(join(CORPUS, 'crm-abridged.yoke.json'), join(tmp, 'crm.json'));
    const result = await runAppDecompile({ out: 'crm.yoke', cwd: tmp }, 'crm.json');
    const source = await readFile(join(tmp, 'crm.yoke'), 'utf8');
    expect(source).toBe(result.source);
    expect(source).toContain('entity Lead');
    const again = compile(source);
    expect(again.ok).toBe(true);
    if (again.ok) {
      expect(again.doc).toEqual(JSON.parse(await readFile(join(tmp, 'crm.json'), 'utf8')));
    }
  });

  it('refuses a file that is not JSON', async () => {
    await writeFile(join(tmp, 'x.json'), '{not json', 'utf8');
    await expect(runAppDecompile({ cwd: tmp }, 'x.json')).rejects.toThrow(/x\.json is not JSON/);
  });
});

describe('fy app fmt', () => {
  /** The corpus is written by hand; the formatter's own output is what `--check` accepts. */
  async function canonicalMinimal(): Promise<string> {
    const formatted = fmt(await readFile(join(CORPUS, 'minimal.yoke'), 'utf8'));
    if (!formatted.ok) throw new Error('minimal.yoke does not format');
    return formatted.source;
  }

  it('reports a formatted source as clean and rewrites a messy one', async () => {
    const canonical = await canonicalMinimal();
    await writeFile(join(tmp, 'minimal.yoke'), canonical, 'utf8');
    const clean = await runAppFmt({ check: true, write: false, cwd: tmp }, 'minimal.yoke');
    expect(clean.clean).toBe(true);

    await writeFile(join(tmp, 'messy.yoke'), canonical.replace(/\n  /g, '\n      ').replace('states Backlog, Done', 'states   Backlog,Done'), 'utf8');
    const checked = await runAppFmt({ check: true, write: false, cwd: tmp }, 'messy.yoke');
    expect(checked.clean).toBe(false);
    const written = await runAppFmt({ check: false, write: true, cwd: tmp }, 'messy.yoke');
    expect(written.clean).toBe(false);
    expect(await readFile(join(tmp, 'messy.yoke'), 'utf8')).toBe(canonical);
  });

  it('prints the formatted source by default', async () => {
    await copyFile(join(CORPUS, 'minimal.yoke'), join(tmp, 'minimal.yoke'));
    await runAppFmt({ check: false, write: false, cwd: tmp }, 'minimal.yoke');
    expect(stdout.join('')).toBe(await canonicalMinimal());
  });
});

describe('component sidecars', () => {
  it('inlines a .tsx sidecar next to the source like any script file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fy-tsx-'));
    try {
      await copyFile(join(CORPUS, 'components.yoke'), join(dir, 'app.yoke'));
      const { mkdir } = await import('node:fs/promises');
      await mkdir(join(dir, 'components'), { recursive: true });
      await mkdir(join(dir, 'scripts'), { recursive: true });
      for (const name of ['PosCheckout', 'SalesHeatmap', 'SignaturePad']) {
        await writeFile(join(dir, 'components', `${name}.tsx`), `export default function ${name}() { return <div/>; }\n`);
      }
      await writeFile(join(dir, 'scripts', 'reader.js'), 'export function compute(i) { return i; }\n');
      const compiled = compile(await readFile(join(dir, 'app.yoke'), 'utf8'));
      if (!compiled.ok) throw new Error('components.yoke does not compile');
      const { doc, inlined } = await inlineSidecars(compiled.doc, join(dir, 'app.yoke'));
      expect(inlined).toEqual(['components/PosCheckout.tsx', 'components/SalesHeatmap.tsx', 'components/SignaturePad.tsx', 'scripts/reader.js']);
      const checkout = doc.scripts?.find((s) => s.name === 'pos-checkout');
      expect(checkout?.kind).toBe('component');
      expect(checkout?.source).toContain('export default function PosCheckout');
      expect(checkout?.props?.map((p) => p.name)).toEqual(['order', 'terminal', 'mode']);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('inlines an spa page directory into spa_files and lists what it cannot bundle', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fy-spa-'));
    try {
      await copyFile(join(CORPUS, 'spa-page.yoke'), join(dir, 'app.yoke'));
      const { mkdir } = await import('node:fs/promises');
      await mkdir(join(dir, 'console', 'screens'), { recursive: true });
      await mkdir(join(dir, 'kiosk'), { recursive: true });
      await writeFile(join(dir, 'console', 'index.tsx'), 'export default function Console() { return <div/>; }\n');
      await writeFile(join(dir, 'console', 'screens', 'Run.tsx'), 'export const Run = 1;\n');
      await writeFile(join(dir, 'console', 'styles.css'), 'b{}\n');
      await writeFile(join(dir, 'kiosk', 'index.tsx'), 'export default function Kiosk() { return null; }\n');
      const compiled = compile(await readFile(join(dir, 'app.yoke'), 'utf8'));
      if (!compiled.ok) throw new Error('spa-page.yoke does not compile');
      const { doc, inlined, unsupported } = await inlineSidecars(compiled.doc, join(dir, 'app.yoke'));
      expect(inlined).toEqual(['console/index.tsx', 'console/screens/Run.tsx', 'kiosk/index.tsx']);
      expect(unsupported).toEqual(['console/styles.css']);
      const console_ = doc.pages.find((p) => p.slug === 'console');
      expect(console_?.kind).toBe('spa');
      expect(Object.keys(console_?.spa_files ?? {})).toEqual(['console/index.tsx', 'console/screens/Run.tsx']);
      expect(console_?.grant).toEqual(['sdk:write', 'sdk:fsm', 'sdk:files']);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
