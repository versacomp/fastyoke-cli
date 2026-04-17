/**
 * `fy publish` — multipart upload to a running FastYoke instance.
 *
 * Reads `manifest.json` and `dist/bundle.mjs`, decodes the tenant_id
 * claim from the provided JWT, and POSTs the three-field multipart
 * form to `<tenant>/api/v1/tenant/extensions`. That endpoint is the
 * same path the admin extension-install UI hits; the JWT-derived
 * tenant_id guards against cross-tenant uploads server-side (see
 * `backend/src/api/extensions.rs::upload_extension`).
 */
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

interface PublishOptions {
  tenant: string;
  token: string;
  manifest: string;
  bundle: string;
}

/// Claims we care about from the tenant JWT. The backend may include
/// more; we only read tenant_id.
interface JwtClaims {
  tenant_id?: string;
}

export async function runPublish(opts: PublishOptions): Promise<void> {
  // fetch + FormData are global in Node 18+. Older runtimes would
  // fail with an opaque "FormData is not defined"; catch it up front
  // with a helpful message.
  requireModernNode();

  const manifestPath = resolve(opts.manifest);
  const bundlePath = resolve(opts.bundle);

  const [manifestBytes, bundleBytes] = await Promise.all([
    readFile(manifestPath),
    readFile(bundlePath),
  ]);

  // Sanity-check the manifest parses as JSON — failing here is far
  // friendlier than a cryptic 400 from the server.
  try {
    JSON.parse(manifestBytes.toString('utf8')) as unknown;
  } catch (err) {
    throw new Error(
      `manifest at ${manifestPath} is not valid JSON: ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
  }

  const tenantId = decodeTenantId(opts.token);
  const baseUrl = stripTrailingSlash(opts.tenant);
  const uploadUrl = `${baseUrl}/api/v1/tenant/extensions`;

  // FormData + fetch are native in Node 18+; no Blob polyfill needed.
  // The server expects field names `tenant_id`, `manifest`, `bundle`.
  const form = new FormData();
  form.append('tenant_id', tenantId);
  form.append(
    'manifest',
    new Blob([new Uint8Array(manifestBytes)], { type: 'application/json' }),
    'manifest.json',
  );
  form.append(
    'bundle',
    new Blob([new Uint8Array(bundleBytes)], { type: 'application/javascript' }),
    'bundle.mjs',
  );

  const response = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${opts.token}`,
      // Don't set Content-Type — fetch auto-generates the correct
      // multipart boundary when `body` is a FormData.
    },
    body: form,
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(
      `upload failed: HTTP ${response.status} ${response.statusText}${
        detail ? ` — ${detail}` : ''
      }`,
    );
  }

  const data = (await response.json().catch(() => ({}))) as {
    id?: string;
    extension_id?: string;
    version?: string;
    bundle_sha256?: string;
  };

  process.stdout.write(
    [
      `Published ${data.extension_id ?? '<unknown>'}@${data.version ?? '?'}`,
      `  row id:       ${data.id ?? '<none>'}`,
      `  bundle sha:   ${data.bundle_sha256 ?? '<none>'}`,
      `  tenant:       ${tenantId}`,
      '',
    ].join('\n'),
  );
}

/// Parse the `tenant_id` claim out of a JWT without verifying its
/// signature. The backend still verifies on the upload — this is just
/// so the CLI can fill in the `tenant_id` form field without asking
/// the user to type it twice.
function decodeTenantId(token: string): string {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('token is not a JWT (expected three dot-separated segments)');
  }
  const payloadB64 = parts[1];
  if (!payloadB64) {
    throw new Error('token payload segment is empty');
  }

  // base64url → base64 → utf-8 JSON
  const b64 = payloadB64.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64.padEnd(Math.ceil(b64.length / 4) * 4, '=');
  let decoded: string;
  try {
    decoded = Buffer.from(padded, 'base64').toString('utf8');
  } catch (err) {
    throw new Error(
      `failed to decode token payload: ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
  }

  let claims: JwtClaims;
  try {
    claims = JSON.parse(decoded) as JwtClaims;
  } catch (err) {
    throw new Error(
      `token payload is not JSON: ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
  }

  if (!claims.tenant_id || typeof claims.tenant_id !== 'string') {
    throw new Error(
      'token has no tenant_id claim — is this a tenant admin JWT?',
    );
  }
  return claims.tenant_id;
}

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

function requireModernNode(): void {
  const major = Number.parseInt(process.versions.node.split('.')[0] ?? '0', 10);
  if (major < 18) {
    throw new Error(
      `fy publish requires Node.js 18 or newer (found ${process.version}). ` +
        'Upgrade via nvm or your package manager and rerun.',
    );
  }
}
