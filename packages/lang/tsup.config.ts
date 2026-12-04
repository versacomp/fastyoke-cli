import { defineConfig } from 'tsup';

// Two ESM entries that share one chunk, so the module's load state lives in
// one place whichever entry a consumer imports. The wasm-bindgen glue
// (wasm/fastyoke_lang.js) is bundled in; the module itself is loaded at
// runtime from wasm/fastyoke_lang_bg.wasm next to dist/, resolved through
// import.meta.url, so `files` ships both directories. CodeMirror and Lezer
// stay external: they are peers, and an editor must hold one copy of each.
export default defineConfig({
  entry: ['src/index.ts', 'src/codemirror.ts', 'src/authoring/index.ts'],
  format: ['esm'],
  target: 'es2022',
  splitting: true,
  dts: true,
  clean: true,
  sourcemap: false,
  external: [/^@codemirror\//, /^@lezer\//, 'zod'],
});
