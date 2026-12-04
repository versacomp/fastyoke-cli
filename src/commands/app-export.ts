import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { decompile } from '@fastyoke/lang';
import { hubFromEnv, type HubClient } from '../hub.js';
import { ensureLang } from '../lang/load.js';

export interface AppExportOpts {
  /** Write the source here instead of stdout. */
  out?: string;
  url?: string;
  token?: string;
  cwd: string;
  hub?: HubClient;
  fetchImpl?: typeof fetch;
}

export interface AppExportResult {
  source: string;
  /** `stored` when the hub had the source the app was installed from, `decompiled` otherwise. */
  origin: 'stored' | 'decompiled';
  wrote: string;
}

/**
 * `fy app export <slug> [-o file.yoke]` — the source of an installed app:
 * the one it was installed from when the hub stored it, else the
 * decompiled document. An unknown slug throws.
 */
export async function runAppExport(opts: AppExportOpts, slug: string): Promise<AppExportResult> {
  const cwd = opts.cwd || process.cwd();
  const hub = opts.hub ?? hubFromEnv({ url: opts.url, token: opts.token, fetchImpl: opts.fetchImpl });
  const installed = await hub.getTenantYoke(slug);
  if (!installed) throw new Error(`the tenant has no app '${slug}'`);
  let source: string;
  let origin: AppExportResult['origin'];
  if (typeof installed.source === 'string' && installed.source.trim() !== '') {
    source = installed.source;
    origin = 'stored';
  } else {
    await ensureLang();
    source = decompile(installed.yoke_doc);
    origin = 'decompiled';
  }
  if (opts.out) {
    const path = resolve(cwd, opts.out);
    await writeFile(path, source, 'utf8');
    process.stderr.write(`✓ exported ${slug} → ${opts.out} (${origin})\n`);
    return { source, origin, wrote: path };
  }
  process.stdout.write(source);
  return { source, origin, wrote: 'stdout' };
}
