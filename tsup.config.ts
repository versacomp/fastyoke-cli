import { defineConfig } from 'tsup';

// tsup bundles the CLI into a single dist/index.js, which then gets
// installed as `fy` via the `bin` field in package.json.
//
// esbuild stays external: it ships its own native binary as a
// dependency and has no upside to being inlined. commander is tiny
// and gets bundled so the installed footprint stays at one file plus
// the esbuild package.
export default defineConfig({
  // capabilities-data is a second entry (not just an import of index.ts)
  // so scripts/gen-capabilities.mjs can import dist/capabilities-data.js
  // for its exported CAPABILITIES object without executing the CLI's
  // program.parseAsync(process.argv) side effect that importing
  // dist/index.js would trigger.
  entry: ['src/index.ts', 'src/capabilities-data.ts'],
  format: ['esm'],
  target: 'node18',
  clean: true,
  dts: false,
  sourcemap: false,
  // @fastyoke/lang stays external too: it locates its WebAssembly module
  // next to its own dist through import.meta.url, which a bundled copy
  // would resolve against the CLI's dist instead.
  //
  // Note tsup externalizes every `dependencies` entry on its own, so this
  // list only restates the two that matter; commander and zod are external
  // because they are dependencies, not because of anything here.
  external: ['esbuild', '@fastyoke/lang'],
  // @fastyoke/sdk-core is the exception, and is a devDependency for exactly
  // this reason: it is inlined at build time rather than resolved from the
  // registry at install time. That is what keeps the CLI's wire layer shared
  // with the MCP server's without making a CLI release wait on an sdk-core
  // release — the trade `packages/mcp/src/introspect.ts` documents. It has no
  // native or wasm payload, so there is nothing for a bundled copy to
  // mislocate.
  noExternal: ['@fastyoke/sdk-core'],
  // npm bin entries need a shebang; tsup lets us prepend one without
  // a separate postbuild script.
  banner: { js: '#!/usr/bin/env node' },
});
