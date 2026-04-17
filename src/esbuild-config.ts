/**
 * Shared esbuild options for `fy build` and `fy dev`.
 *
 * Externals match the ones the FastYoke host bundles via the SPA
 * import map (react, react/jsx-runtime, react-dom, @fastyoke/sdk).
 * The extension bundle imports them by specifier; at runtime the
 * browser resolves those specifiers through the host's import map
 * to shared module instances. Bundling them inline would produce
 * duplicate React copies and break hook identity.
 */
import type { BuildOptions } from 'esbuild';

export const EXTENSION_EXTERNALS: readonly string[] = [
  'react',
  'react/jsx-runtime',
  'react-dom',
  '@fastyoke/sdk',
];

export function buildOptions(input: {
  entry: string;
  outfile: string;
}): BuildOptions {
  return {
    entryPoints: [input.entry],
    outfile: input.outfile,
    bundle: true,
    format: 'esm',
    target: 'es2020',
    jsx: 'automatic',
    // Keep source maps off by default — the host's CSP and content
    // addressing don't expect sidecar files. Extension authors who
    // need debugging can edit their package.json scripts to override.
    sourcemap: false,
    // Host provides these; see module docstring above.
    external: [...EXTENSION_EXTERNALS],
    logLevel: 'info',
  };
}
