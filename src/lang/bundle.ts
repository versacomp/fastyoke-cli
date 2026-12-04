// Sidecar scripts: a `script … from "scripts/x.js"` names a file next to
// the source. The hub cannot read files, so before a document travels it
// carries every sidecar's text under `source`, read relative to the `.yoke`
// file's directory. A script that already has a `source` (a `js` string
// block) is left as it is.

import { readdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { CompiledDoc, Page, Script } from '@fastyoke/lang';

/** The sources an SPA directory bundles; anything else is reported, never inlined. */
function isSpaSource(path: string): boolean {
  return path.endsWith('.ts') || path.endsWith('.tsx');
}

/**
 * Every file under an `spa` page's directory, `.ts`/`.tsx` read into
 * `spa_files` keyed relative to the `.yoke`, the rest listed as
 * `unsupported` so `lint` can report `page/spa-unsupported-file`.
 */
async function inlineSpaDir(
  page: Page,
  base: string,
): Promise<{ page: Page; inlined: string[]; unsupported: string[] }> {
  const dir = page.spa_dir ?? '';
  const root = resolve(base, dir);
  let entries: string[];
  try {
    entries = (await readdir(root, { recursive: true })) as string[];
  } catch (err) {
    throw new Error(
      `spa page '${page.slug}' names ${dir}, which cannot be read: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  const inlined: string[] = [];
  const unsupported: string[] = [];
  const spa_files: Record<string, string> = { ...(page.spa_files ?? {}) };
  for (const entry of entries.map((e) => e.split('\\').join('/')).sort()) {
    const key = `${dir}${entry}`;
    let text: string;
    try {
      text = await readFile(resolve(root, entry), 'utf8');
    } catch {
      continue; // a directory
    }
    if (!isSpaSource(entry)) {
      unsupported.push(key);
      continue;
    }
    spa_files[key] = text;
    inlined.push(key);
  }
  return { page: { ...page, spa_files }, inlined, unsupported };
}

/**
 * The document with every sidecar's source inlined and every `spa` page's
 * directory read into `spa_files`; `inlined` names the files,
 * `unsupported` the files in an SPA directory that are not bundled.
 */
export async function inlineSidecars(
  doc: CompiledDoc,
  yokePath: string,
): Promise<{ doc: CompiledDoc; inlined: string[]; unsupported: string[] }> {
  const base = dirname(yokePath);
  const inlined: string[] = [];
  const unsupported: string[] = [];
  const pages: Page[] = [];
  for (const page of doc.pages ?? []) {
    if (page.kind !== 'spa' || !page.spa_dir || Object.keys(page.spa_files ?? {}).length > 0) {
      pages.push(page);
      continue;
    }
    const read = await inlineSpaDir(page, base);
    pages.push(read.page);
    inlined.push(...read.inlined);
    unsupported.push(...read.unsupported);
  }
  const scripts: Script[] = [];
  for (const script of doc.scripts ?? []) {
    if (script.source !== undefined || !script.path) {
      scripts.push(script);
      continue;
    }
    const path = resolve(base, script.path);
    let source: string;
    try {
      source = await readFile(path, 'utf8');
    } catch (err) {
      throw new Error(
        `script '${script.name}' names ${script.path}, which cannot be read: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
    scripts.push({ ...script, source });
    inlined.push(script.path);
  }
  return { doc: { ...doc, scripts: doc.scripts ? scripts : undefined, pages }, inlined, unsupported };
}
