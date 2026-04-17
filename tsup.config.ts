import { defineConfig } from 'tsup';

// tsup bundles the CLI into a single dist/index.js, which then gets
// installed as `fy` via the `bin` field in package.json.
//
// esbuild stays external: it ships its own native binary as a
// dependency and has no upside to being inlined. commander is tiny
// and gets bundled so the installed footprint stays at one file plus
// the esbuild package.
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node18',
  clean: true,
  dts: false,
  sourcemap: false,
  external: ['esbuild'],
  // npm bin entries need a shebang; tsup lets us prepend one without
  // a separate postbuild script.
  banner: { js: '#!/usr/bin/env node' },
});
