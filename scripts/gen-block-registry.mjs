// Writes packages/lang/block-registry.json — which page kind renders which
// block — from the two workspace renderers' `switch (block.type)` labels
// and the kernel's `CONTAINER_TYPES` (ruleset design §5.5). The JSON is the
// shared copy: `crates/fastyoke-rules/src/block_registry.rs` is rot-guarded
// against it by a crate test, and
// `frontend/src/features/workspace/blockRegistry.test.ts` keeps it equal to
// the renderers. Run from anywhere:
//
//   node cli/scripts/gen-block-registry.mjs
//
// The renderers are scanned as text rather than imported: they pull in
// React, maps and the fetch layer, and the labels are what the switch
// handles, not what a module exports.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const LIST_RENDERER = 'frontend/src/features/workspace/blocks.tsx';
const DETAIL_RENDERER = 'frontend/src/features/workspace/EntityDetailRenderer.tsx';
const CONTAINERS = 'frontend/src/features/blocks/containers/types.ts';
const OUT = 'packages/lang/block-registry.json';

/** The `case '<label>'` labels of the first `switch (block.type) {` in `source`. */
export function switchLabels(source, file = '<source>') {
  const head = 'switch (block.type) {';
  const at = source.indexOf(head);
  if (at < 0) throw new Error(`${file}: no \`${head}\``);
  let depth = 0;
  let end = -1;
  for (let i = at + head.length - 1; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end < 0) throw new Error(`${file}: unbalanced switch`);
  const body = source.slice(at, end);
  const labels = new Set();
  for (const m of body.matchAll(/case '([a-z0-9_]+)'/g)) labels.add(m[1]);
  return [...labels].sort();
}

/** The string items of `export const CONTAINER_TYPES = [...]`. */
export function containerTypes(source, file = '<source>') {
  const m = source.match(/export const CONTAINER_TYPES = \[([^\]]*)\]/);
  if (!m) throw new Error(`${file}: no CONTAINER_TYPES`);
  return [...m[1].matchAll(/'([a-z0-9_]+)'/g)].map((x) => x[1]).sort();
}

/** `{ "<type>": "list" | "detail" | "both" }`, keys sorted. */
export function registry({ list, detail, containers }) {
  const out = {};
  const both = new Set(containers);
  for (const t of list) if (detail.includes(t)) both.add(t);
  for (const t of [...list, ...detail, ...containers].sort()) {
    out[t] = both.has(t) ? 'both' : list.includes(t) ? 'list' : 'detail';
  }
  return out;
}

export function generate(root = ROOT) {
  const read = (f) => readFileSync(join(root, f), 'utf8');
  return registry({
    list: switchLabels(read(LIST_RENDERER), LIST_RENDERER),
    detail: switchLabels(read(DETAIL_RENDERER), DETAIL_RENDERER),
    containers: containerTypes(read(CONTAINERS), CONTAINERS),
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const out = join(ROOT, OUT);
  writeFileSync(out, `${JSON.stringify(generate(), null, 2)}\n`, 'utf8');
  console.log(`wrote ${out}`);
}
