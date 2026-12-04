// The module loader: one instance per process, initialised once.
//
// The wasm-bindgen glue (`--target web`) accepts bytes, a `WebAssembly.Module`,
// a `Response`, or a URL/string it fetches. The default input is the module
// next to this package's `dist/`, resolved through `import.meta.url`: a browser
// fetches it (Vite emits it as an asset), Node reads it from disk through
// `process.getBuiltinModule`, which keeps `node:` imports out of a bundle.

import init, * as glue from '../wasm/fastyoke_lang.js';

import { LangError, NotInitialized } from './errors.js';

/** What `init` accepts: the module bytes, a compiled module, a URL or a string URL. */
export type InitInput = BufferSource | WebAssembly.Module | URL | string | Response;

let ready = false;
let pending: Promise<void> | undefined;

/** The glue's exports, once the module is instantiated. */
export function exports(): typeof glue {
  if (!ready) {
    throw new NotInitialized();
  }
  return glue;
}

/** Whether `init()` has resolved. */
export function isReady(): boolean {
  return ready;
}

/**
 * Instantiate the module. Idempotent: concurrent and repeated calls share
 * one load; a failed load can be retried.
 */
export function initWasm(input?: InitInput): Promise<void> {
  if (ready) {
    return Promise.resolve();
  }
  pending ??= load(input).then(
    () => {
      ready = true;
    },
    (error: unknown) => {
      pending = undefined;
      throw error;
    },
  );
  return pending;
}

async function load(input?: InitInput): Promise<void> {
  let source: InitInput = input ?? new URL('../wasm/fastyoke_lang_bg.wasm', import.meta.url);
  if (source instanceof URL && source.protocol === 'file:') {
    source = readFileUrl(source);
  }
  await init({ module_or_path: source });
}

interface NodeFs {
  readFileSync(path: URL): Uint8Array;
}

/** Read a `file:` URL through Node's `fs` without importing it. */
function readFileUrl(url: URL): Uint8Array {
  const process = (globalThis as { process?: { getBuiltinModule?: (id: string) => unknown } })
    .process;
  const fs = process?.getBuiltinModule?.('node:fs') as NodeFs | undefined;
  if (!fs) {
    throw new LangError(
      `init(): cannot read ${url.href} here (Node 22.3+ reads file: URLs; elsewhere pass the module bytes or an http(s) URL)`,
    );
  }
  return fs.readFileSync(url);
}
