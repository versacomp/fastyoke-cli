// Generates cli/capabilities.json from the single source of truth
// (src/capabilities-data.ts) instead of maintaining a second hand-written
// copy. Run after `npm run build` via the build script (tsup && gen-capabilities.mjs),
// so it imports the already-compiled dist/capabilities-data.js.
import { writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const { CAPABILITIES } = await import(
  join(__dirname, '../dist/capabilities-data.js')
);

const outPath = join(__dirname, '../capabilities.json');
writeFileSync(outPath, JSON.stringify(CAPABILITIES, null, 2) + '\n', 'utf8');
console.log(`wrote ${outPath}`);

// Copy fy-feature-schema.json to package root so it ships in the npm tarball
// alongside capabilities.json (feature_schema_path: './fy-feature-schema.json').
const schemaSrc  = join(__dirname, '../src/fy-feature-schema.json');
const schemaDest = join(__dirname, '../fy-feature-schema.json');
writeFileSync(schemaDest, readFileSync(schemaSrc, 'utf8'), 'utf8');
console.log(`wrote ${schemaDest}`);
