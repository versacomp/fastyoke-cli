// Build src/yoke.parser.js from grammar/yoke.grammar with @lezer/generator.
// The generated parser is committed so the package installs and tests
// without this step; `prebuild` reruns it and a test checks it is current.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildParserFile } from '@lezer/generator';

const grammarUrl = new URL('../grammar/yoke.grammar', import.meta.url);
const outUrl = new URL('../src/yoke.parser.js', import.meta.url);

export function generate() {
  const grammar = readFileSync(grammarUrl, 'utf8');
  const { parser } = buildParserFile(grammar, {
    fileName: 'yoke.grammar',
    moduleStyle: 'es',
    exportName: 'parser',
    warn: (message) => console.warn(`yoke.grammar: ${message}`),
  });
  return `// Generated from grammar/yoke.grammar by scripts/build-grammar.mjs; do not edit.\n${parser}`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  writeFileSync(outUrl, generate());
  console.log(`wrote ${fileURLToPath(outUrl)}`);
}
