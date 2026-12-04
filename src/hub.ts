// A minimal hub client for the tenant-yoke endpoints: base URL and token
// from flags or the environment (`FASTYOKE_URL`, `FASTYOKE_TOKEN`), `fetch`
// injectable so a test can stand in for the hub. The token handling is the
// one `fy publish` uses: a bearer JWT, the tenant read from its claims by
// the server, never sent by the client.
//
// The wire layer itself — the URLs, the response shapes and the refusal
// message — is `TenantYokesClient` from `@fastyoke/sdk-core`, shared with
// the MCP server's `yoke_apply` so the two cannot drift. What stays here is
// only what is the CLI's own: reading `--url` / `--token` off the
// environment, attaching the bearer header, and `HubError`.
//
// sdk-core is a devDependency, inlined into `dist/index.js` by tsup's
// `noExternal` rather than resolved from the registry at install time, so
// sharing the wire layer does not make a CLI release wait on an sdk-core
// release. That is the trade `packages/mcp/src/introspect.ts` documents; the
// CLI simply does not pay it.

import { ApiError, TenantYokesClient, type Fetcher } from '@fastyoke/sdk-core';
import type { InstallSummary, TenantYoke } from '@fastyoke/sdk-core';

export type { TenantYoke };

export interface HubOptions {
  /** Base URL of the FastYoke instance, e.g. `https://app.fastyoke.io`. */
  url: string;
  /** A tenant admin JWT or API token. */
  token: string;
  fetchImpl?: typeof fetch;
}

/** What `GET /tenant-yokes/:slug` returns: the document and the stored source, when there is one. */
export interface TenantYoke {
  yoke_doc: unknown;
  source: string | null;
  warnings?: unknown[];
}

/** A hub refusal, with the status and the body's message. */
export class HubError extends Error {
  readonly status: number;
  readonly body: unknown;
  constructor(status: number, message: string, body: unknown) {
    super(message);
    this.name = 'HubError';
    this.status = status;
    this.body = body;
  }
}

/** The client from flags, falling back to the environment; throws when either is missing. */
export function hubFromEnv(
  opts: { url?: string; token?: string; fetchImpl?: typeof fetch },
  env: NodeJS.ProcessEnv = process.env,
): HubClient {
  const url = opts.url ?? env.FASTYOKE_URL;
  const token = opts.token ?? env.FASTYOKE_TOKEN;
  if (!url) throw new Error('a hub URL is required: pass --url or set FASTYOKE_URL');
  if (!token) throw new Error('a token is required: pass --token or set FASTYOKE_TOKEN');
  return new HubClient({ url, token, fetchImpl: opts.fetchImpl });
}

/**
 * Attach the bearer token to every request.
 *
 * The headers are merged as a plain object rather than through `Headers`
 * because the request init travels to a caller-supplied `fetchImpl`, and the
 * CLI's tests read `init.headers` as a record. Going through `Headers` here
 * would hand them an opaque object instead.
 */
function bearerFetcher(token: string, fetchImpl: typeof fetch): Fetcher {
  return (input, init) =>
    fetchImpl(input as RequestInfo, {
      ...init,
      headers: {
        ...((init?.headers ?? {}) as Record<string, string>),
        authorization: `Bearer ${token}`,
      },
    });
}

export class HubClient {
  private readonly yokes: TenantYokesClient;
  private readonly baseUrl: string;
  private readonly fetcher: Fetcher;

  constructor(opts: HubOptions) {
    this.baseUrl = opts.url;
    this.fetcher = bearerFetcher(opts.token, opts.fetchImpl ?? fetch);
    this.yokes = new TenantYokesClient({
      baseUrl: opts.url,
      fetcher: this.fetcher,
    });
  }

  /**
   * sdk-core signals a refusal with `ApiError`; the CLI's own error type is
   * `HubError`. The message is already the shared ladder's — a lint finding
   * ahead of the generic error — so this only re-labels it.
   */
  private static async wrap<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (err) {
      if (err instanceof ApiError) throw new HubError(err.status, err.message, err.body);
      throw err;
    }
  }

  /** The installed Yoke, or `null` when the tenant has no app with that slug. */
  async getTenantYoke(slug: string): Promise<TenantYoke | null> {
    return HubClient.wrap(() => this.yokes.get(slug));
  }

  /** Install a Yoke: `POST /tenant-yokes`; the install summary on success. */
  async postTenantYoke(payload: unknown): Promise<InstallSummary> {
    return HubClient.wrap(() => this.yokes.create(payload));
  }

  /** Update an installed Yoke: `PUT /tenant-yokes/:slug`. */
  async putTenantYoke(slug: string, payload: unknown): Promise<InstallSummary> {
    return HubClient.wrap(() => this.yokes.update(slug, payload));
  }

  /**
   * Publish a package listing: `POST /packages`. The body is the exact
   * version and the package source. The hub derives the interface and
   * does not install the package's entities.
   */
  async postPackage(body: { version: string; source: string }): Promise<unknown> {
    const url = `${this.baseUrl.replace(/\/+$/, '')}/api/v1/tenant/marketplace/packages`;
    const response = await this.fetcher(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await response.text();
    let parsed: unknown = text;
    try {
      parsed = text === '' ? null : JSON.parse(text);
    } catch {
      parsed = text;
    }
    if (!response.ok) {
      const message =
        parsed && typeof parsed === 'object' && 'error' in parsed
          ? String((parsed as { error: unknown }).error)
          : `HTTP ${response.status}`;
      throw new HubError(response.status, message, parsed);
    }
    return parsed;
  }
}
