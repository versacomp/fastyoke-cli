/**
 * Template strings for `fy init --template vite-spa`.
 *
 * Parallel to ./templates-nextjs.ts. Every function takes a
 * ViteSpaTemplateVars parameter (or is parameter-less if no
 * substitution is needed) and returns a string. All paths are relative
 * to the project root that `fy init` writes into.
 */

export interface ViteSpaTemplateVars {
  name: string;
  sdkVersion: string;
}

export function buildViteSpaTemplateVars(name: string): ViteSpaTemplateVars {
  return { name, sdkVersion: '^0.4.0' };
}

export function viteSpaPackageJson({ name, sdkVersion }: ViteSpaTemplateVars): string {
  return `${JSON.stringify(
    {
      name,
      version: '0.1.0',
      private: true,
      type: 'module',
      scripts: {
        dev: 'vite',
        build: 'tsc --noEmit && vite build',
        preview: 'vite preview',
      },
      dependencies: {
        react: '^18.3.0',
        'react-dom': '^18.3.0',
        '@fastyoke/sdk': sdkVersion,
      },
      devDependencies: {
        vite: '^5.4.0',
        '@vitejs/plugin-react': '^4.3.0',
        typescript: '^5.5.0',
        '@types/react': '^18.3.0',
        '@types/react-dom': '^18.3.0',
        tailwindcss: '^3.4.0',
        postcss: '^8.4.0',
        autoprefixer: '^10.4.0',
      },
    },
    null,
    2,
  )}\n`;
}

export function tsconfigJson(): string {
  return `${JSON.stringify(
    {
      compilerOptions: {
        target: 'ES2022',
        useDefineForClassFields: true,
        lib: ['ES2022', 'DOM', 'DOM.Iterable'],
        module: 'ESNext',
        skipLibCheck: true,
        moduleResolution: 'bundler',
        allowImportingTsExtensions: false,
        resolveJsonModule: true,
        isolatedModules: true,
        noEmit: true,
        jsx: 'react-jsx',
        strict: true,
        noUnusedLocals: true,
        noUnusedParameters: true,
        noFallthroughCasesInSwitch: true,
        types: ['vite/client'],
      },
      include: ['src'],
      exclude: ['node_modules', 'dist'],
    },
    null,
    2,
  )}\n`;
}

export function viteConfigTs(): string {
  return `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
});
`;
}

export function tailwindConfigTs(): string {
  return `import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: { extend: {} },
  plugins: [],
} satisfies Config;
`;
}

export function postcssConfigJs(): string {
  return `export default {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
};
`;
}

export function gitignore(): string {
  return `node_modules
dist
.env.local
.DS_Store
*.log
`;
}

export function envLocalExample(): string {
  return `# Origin of your FastYoke deployment. Examples:
#   VITE_FASTYOKE_API_URL=https://app.fastyoke.io
#   VITE_FASTYOKE_API_URL=https://fastyoke.your-domain.com
# Used by src/App.tsx as the baseUrl passed to <FastYokeProvider>.
VITE_FASTYOKE_API_URL=
`;
}

export function indexHtml({ name }: ViteSpaTemplateVars): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${name}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`;
}

export function publicHeaders(): string {
  return `# Cloudflare Pages header file.
#
# The default Content-Security-Policy below blocks every third-party
# origin. Before your first deploy, extend the connect-src directive
# with your FastYoke API origin so the browser can call REST
# (https://) and realtime (wss://). Example:
#
#   connect-src 'self' https://app.fastyoke.io wss://app.fastyoke.io;
#
# CF Pages does not interpolate env vars into _headers, so this is a
# manual edit committed alongside the rest of your source.
/*
  Content-Security-Policy: default-src 'self'; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:;
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
`;
}

export function mainTsx(): string {
  return `import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

if (!document.getElementById('root')) {
  throw new Error('Mount point #root not found in index.html');
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
`;
}

export function indexCss(): string {
  return `@tailwind base;
@tailwind components;
@tailwind utilities;
`;
}

export function authTs(): string {
  return `/**
 * Browser-side token storage and the /auth/login round-trip.
 *
 * The JWT lives in localStorage so it survives reloads. This is the
 * pragmatic default for SPAs without a backend-for-frontend: simple to
 * implement, but any script the page loads (analytics, embeds, a
 * compromised dependency) can read the token. The scaffolded CSP in
 * public/_headers blocks third-party scripts by default — audit any
 * additions to script-src carefully.
 */

const KEY = 'fy.jwt';

export function getToken(): string | null {
  return localStorage.getItem(KEY);
}

export function setToken(token: string): void {
  localStorage.setItem(KEY, token);
}

export function clearToken(): void {
  localStorage.removeItem(KEY);
}

export interface LoginResponse {
  token: string;
}

export async function login(
  apiUrl: string,
  email: string,
  password: string,
): Promise<string> {
  const res = await fetch(\`\${apiUrl}/api/v1/auth/login\`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    let detail = '';
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) detail = \`: \${body.error}\`;
    } catch {
      // Body wasn't JSON; surface the status alone.
    }
    throw new Error(\`Login failed (\${res.status})\${detail}\`);
  }
  const { token } = (await res.json()) as LoginResponse;
  setToken(token);
  return token;
}
`;
}

export function authFetcherTs(): string {
  return `import type { Fetcher } from '@fastyoke/sdk';
import { clearToken, getToken } from './auth';

/**
 * Returns the Fetcher that <FastYokeProvider> consumes. Adds the JWT
 * from localStorage as a Bearer credential on every request. On any
 * 401, clears the stored token and dispatches a 'fy:auth-expired'
 * window event so useAuth can react without needing access to React
 * context (the fetcher itself runs outside the React tree).
 */
export function makeAuthFetcher(): Fetcher {
  return async (input, init) => {
    const token = getToken();
    const headers = new Headers(init?.headers);
    if (token) {
      headers.set('Authorization', \`Bearer \${token}\`);
    }
    const res = await fetch(input, { ...init, headers });
    if (res.status === 401) {
      clearToken();
      window.dispatchEvent(new Event('fy:auth-expired'));
    }
    return res;
  };
}
`;
}

export function useAuthTs(): string {
  return `import { useCallback, useEffect, useState } from 'react';
import { clearToken, getToken, login as loginRequest } from './auth';

export interface UseAuth {
  token: string | null;
  tenantId: string | null;
  email: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

interface AuthMeResponse {
  tenant_id: string;
  email: string;
}

const API_URL = import.meta.env.VITE_FASTYOKE_API_URL as string | undefined;

/**
 * Rehydrates the operator session on mount by reading the stored JWT
 * and calling /auth/me to recover tenant_id + email. A 401 (or any
 * non-2xx) clears the token and drops the caller back to the login
 * screen.
 *
 * Listens for the 'fy:auth-expired' event the auth-fetcher dispatches
 * on a 401 from any SDK call so an expired token surfaces immediately
 * instead of on the next manual refresh.
 */
export function useAuth(): UseAuth {
  const [token, setTokenState] = useState<string | null>(null);
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    const stored = getToken();
    if (!stored) {
      setLoading(false);
      return;
    }
    if (!API_URL) {
      setLoading(false);
      return;
    }
    const ac = new AbortController();
    fetch(\`\${API_URL}/api/v1/auth/me\`, {
      headers: { Authorization: \`Bearer \${stored}\` },
      signal: ac.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          clearToken();
          setTokenState(null);
          setTenantId(null);
          setEmail(null);
          return;
        }
        const me = (await res.json()) as AuthMeResponse;
        setTokenState(stored);
        setTenantId(me.tenant_id);
        setEmail(me.email);
      })
      .catch(() => {
        // Network / abort — leave login screen visible; user can retry.
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoading(false);
      });
    return () => {
      ac.abort();
    };
  }, []);

  useEffect(() => {
    function onExpired(): void {
      setTokenState(null);
      setTenantId(null);
      setEmail(null);
    }
    window.addEventListener('fy:auth-expired', onExpired);
    return () => {
      window.removeEventListener('fy:auth-expired', onExpired);
    };
  }, []);

  const login = useCallback(async (emailIn: string, password: string) => {
    if (!API_URL) {
      throw new Error('VITE_FASTYOKE_API_URL is not set');
    }
    const fresh = await loginRequest(API_URL, emailIn, password);
    const res = await fetch(\`\${API_URL}/api/v1/auth/me\`, {
      headers: { Authorization: \`Bearer \${fresh}\` },
    });
    if (!res.ok) {
      clearToken();
      throw new Error(\`/auth/me failed: \${res.status}\`);
    }
    const me = (await res.json()) as AuthMeResponse;
    setTokenState(fresh);
    setTenantId(me.tenant_id);
    setEmail(me.email);
  }, []);

  const logout = useCallback(() => {
    clearToken();
    setTokenState(null);
    setTenantId(null);
    setEmail(null);
  }, []);

  return { token, tenantId, email, loading, login, logout };
}
`;
}

export function loginScreenTsx(): string {
  return `import { useState, type FormEvent } from 'react';
import type { UseAuth } from './useAuth';

interface Props {
  login: UseAuth['login'];
}

export function LoginScreen({ login }: Props): JSX.Element {
  const [emailValue, setEmailValue] = useState('');
  const [passwordValue, setPasswordValue] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      await login(emailValue, passwordValue);
    } catch (caught) {
      setErr(caught instanceof Error ? caught.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-semibold">Sign in</h1>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm">
          Email
          <input
            type="email"
            autoComplete="email"
            required
            value={emailValue}
            onChange={(e) => setEmailValue(e.target.value)}
            className="rounded border px-2 py-1.5"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Password
          <input
            type="password"
            autoComplete="current-password"
            required
            value={passwordValue}
            onChange={(e) => setPasswordValue(e.target.value)}
            className="rounded border px-2 py-1.5"
          />
        </label>
        {err && (
          <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-800">
            {err}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
        >
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </main>
  );
}
`;
}

export function appTsx(): string {
  return `import { FastYokeProvider } from '@fastyoke/sdk';
import { AuthedApp } from './AuthedApp';
import { LoginScreen } from './LoginScreen';
import { makeAuthFetcher } from './authFetcher';
import { useAuth } from './useAuth';

const API_URL = import.meta.env.VITE_FASTYOKE_API_URL as string | undefined;

export default function App(): JSX.Element {
  const { token, tenantId, email, loading, login, logout } = useAuth();

  if (!API_URL) {
    return (
      <main className="p-6">
        <h1 className="text-xl font-semibold text-red-700">Configuration error</h1>
        <p className="mt-2 text-sm">
          VITE_FASTYOKE_API_URL is not set. Copy .env.local.example to
          .env.local and point it at your FastYoke deployment.
        </p>
      </main>
    );
  }

  if (loading) {
    return <p className="p-6 text-sm text-gray-500">Loading…</p>;
  }

  if (!token || !tenantId) {
    return <LoginScreen login={login} />;
  }

  return (
    <FastYokeProvider
      tenantId={tenantId}
      fetcher={makeAuthFetcher()}
      baseUrl={API_URL}
    >
      <AuthedApp email={email} onLogout={logout} />
    </FastYokeProvider>
  );
}
`;
}

export function authedAppTsx(): string {
  return `import { useState } from 'react';
import { ContactsPage } from './features/ContactsPage';
import { FilesPanel } from './features/FilesPanel';
import { JobsViewer } from './features/JobsViewer';

type Tab = 'contacts' | 'files' | 'jobs';

const TABS: { key: Tab; label: string }[] = [
  { key: 'contacts', label: 'Contacts' },
  { key: 'files', label: 'Files' },
  { key: 'jobs', label: 'Jobs' },
];

interface Props {
  email: string | null;
  onLogout: () => void;
}

export function AuthedApp({ email, onLogout }: Props): JSX.Element {
  const [tab, setTab] = useState<Tab>('contacts');

  return (
    <div className="mx-auto flex min-h-screen max-w-4xl flex-col">
      <header className="flex items-center justify-between border-b px-6 py-4">
        <nav className="flex gap-2">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={
                'rounded px-3 py-1.5 text-sm ' +
                (tab === t.key
                  ? 'bg-blue-600 text-white'
                  : 'bg-gray-100 text-gray-800 hover:bg-gray-200')
              }
            >
              {t.label}
            </button>
          ))}
        </nav>
        <div className="flex items-center gap-3 text-sm">
          <span className="text-gray-500">{email ?? ''}</span>
          <button onClick={onLogout} className="underline">
            Sign out
          </button>
        </div>
      </header>
      <main className="flex-1 p-6">
        {tab === 'contacts' && <ContactsPage />}
        {tab === 'files' && <FilesPanel />}
        {tab === 'jobs' && <JobsViewer />}
      </main>
    </div>
  );
}
`;
}

export function contactsPageTsx(): string {
  return `import { useState } from 'react';
import {
  useEntities,
  useCreateEntity,
  useUpdateEntity,
  useDeleteEntity,
  type EntityResponse,
} from '@fastyoke/sdk';

const KIND = 'contact';

interface ContactPayload {
  name: string;
  email: string;
}

function payloadFromRecord(rec: EntityResponse | null): ContactPayload {
  const payload = (rec?.data_payload as Partial<ContactPayload> | undefined) ?? {};
  return { name: payload.name ?? '', email: payload.email ?? '' };
}

export function ContactsPage(): JSX.Element {
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<EntityResponse | null>(null);
  const [creating, setCreating] = useState(false);

  const { data, loading, error } = useEntities(KIND, { page, pageSize: 20 });

  return (
    <section className="space-y-4">
      <header className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Contacts</h2>
        <button
          className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white"
          onClick={() => {
            setEditing(null);
            setCreating(true);
          }}
        >
          New contact
        </button>
      </header>

      {loading && <p className="text-sm text-gray-500">Loading…</p>}
      {error && (
        <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">
          Failed to load contacts: {error.message}
        </p>
      )}

      {data && (
        <ul className="divide-y rounded border">
          {data.records.length === 0 && (
            <li className="p-3 text-sm text-gray-500">No contacts yet.</li>
          )}
          {data.records.map((row) => {
            const p = payloadFromRecord(row);
            return (
              <li key={row.id} className="flex items-center justify-between p-3 text-sm">
                <span>
                  <strong>{p.name || '(no name)'}</strong>{' '}
                  <span className="text-gray-500">{p.email}</span>
                </span>
                <span className="flex gap-2">
                  <button
                    className="underline"
                    onClick={() => {
                      setCreating(false);
                      setEditing(row);
                    }}
                  >
                    Edit
                  </button>
                  <DeleteButton id={row.id} />
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {data && data.total > data.page_size && (
        <div className="flex items-center gap-2 text-sm">
          <button
            disabled={page <= 1}
            onClick={() => setPage((n) => n - 1)}
            className="rounded border px-2 py-1 disabled:opacity-50"
          >
            Prev
          </button>
          <span>
            Page {data.page} of {Math.ceil(data.total / data.page_size)}
          </span>
          <button
            disabled={page * data.page_size >= data.total}
            onClick={() => setPage((n) => n + 1)}
            className="rounded border px-2 py-1 disabled:opacity-50"
          >
            Next
          </button>
        </div>
      )}

      {(creating || editing) && (
        <ContactEditor
          initial={editing}
          onDone={() => {
            setCreating(false);
            setEditing(null);
          }}
        />
      )}
    </section>
  );
}

function ContactEditor({
  initial,
  onDone,
}: {
  initial: EntityResponse | null;
  onDone: () => void;
}): JSX.Element {
  const isEdit = Boolean(initial);
  const seeded = payloadFromRecord(initial);
  const [name, setName] = useState(seeded.name);
  const [email, setEmail] = useState(seeded.email);
  const { createEntity, loading: creating } = useCreateEntity();
  const { updateEntity, loading: updating } = useUpdateEntity();
  const [err, setErr] = useState<string | null>(null);

  const busy = creating || updating;

  async function save(): Promise<void> {
    setErr(null);
    try {
      if (isEdit && initial) {
        await updateEntity({
          kind: KIND,
          id: initial.id,
          dataPayload: { name, email },
        });
      } else {
        await createEntity({ kind: KIND, dataPayload: { name, email } });
      }
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Save failed');
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="space-y-2 rounded border p-4"
    >
      <h3 className="font-medium">{isEdit ? 'Edit contact' : 'New contact'}</h3>
      <label className="block text-sm">
        Name
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          className="block w-full rounded border px-2 py-1"
        />
      </label>
      <label className="block text-sm">
        Email
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          className="block w-full rounded border px-2 py-1"
        />
      </label>
      {err && (
        <p role="alert" className="text-sm text-red-700">
          {err}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={busy}
          className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white disabled:opacity-50"
        >
          {busy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" onClick={onDone} className="text-sm underline">
          Cancel
        </button>
      </div>
    </form>
  );
}

function DeleteButton({ id }: { id: string }): JSX.Element {
  const { deleteEntity, loading } = useDeleteEntity();
  const [confirm, setConfirm] = useState(false);

  if (!confirm) {
    return (
      <button onClick={() => setConfirm(true)} className="text-red-700">
        Delete
      </button>
    );
  }
  return (
    <span className="flex gap-2">
      <span>Delete?</span>
      <button
        disabled={loading}
        onClick={() => deleteEntity({ kind: KIND, id })}
        className="text-red-700"
      >
        Yes
      </button>
      <button onClick={() => setConfirm(false)}>No</button>
    </span>
  );
}
`;
}

export function filesPanelTsx(): string {
  return `import { useState, type ChangeEvent } from 'react';
import { useFastYoke } from '@fastyoke/sdk';

interface FileRefResponse {
  kind: 'file_ref';
  file_id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  scan_status: 'clean' | 'suspicious' | 'skipped';
}

export function FilesPanel(): JSX.Element {
  const { fetcher, files, tenantId } = useFastYoke();
  const [uploaded, setUploaded] = useState<FileRefResponse[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onPick(e: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr(null);
    setBusy(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const apiUrl = import.meta.env.VITE_FASTYOKE_API_URL as string;
      const res = await fetcher(
        \`\${apiUrl}/api/v1/files?tenant_id=\${encodeURIComponent(tenantId)}\`,
        { method: 'POST', body: form },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? \`Upload failed (\${res.status})\`);
      }
      const ref = (await res.json()) as FileRefResponse;
      setUploaded((prev) => [ref, ...prev]);
    } catch (caught) {
      setErr(caught instanceof Error ? caught.message : 'Upload failed');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  }

  async function onDownload(ref: FileRefResponse): Promise<void> {
    setErr(null);
    try {
      const blob = await files.downloadBlob(ref.file_id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = ref.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (caught) {
      setErr(caught instanceof Error ? caught.message : 'Download failed');
    }
  }

  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">Files</h2>
      <label className="inline-flex items-center gap-2 text-sm">
        <input type="file" onChange={onPick} disabled={busy} />
        {busy && <span className="text-gray-500">Uploading…</span>}
      </label>
      {err && (
        <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">
          {err}
        </p>
      )}
      {uploaded.length === 0 ? (
        <p className="text-sm text-gray-500">No uploads in this session yet.</p>
      ) : (
        <ul className="divide-y rounded border">
          {uploaded.map((ref) => (
            <li
              key={ref.file_id}
              className="flex items-center justify-between p-3 text-sm"
            >
              <span>
                <strong>{ref.filename}</strong>{' '}
                <span className="text-gray-500">
                  {ref.mime_type} · {ref.size_bytes} bytes · scan:{' '}
                  {ref.scan_status}
                </span>
              </span>
              <button onClick={() => void onDownload(ref)} className="underline">
                Download
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
`;
}

export function jobsViewerTsx(): string {
  return `import { useJobs } from '@fastyoke/sdk';

export function JobsViewer(): JSX.Element {
  const { data, loading, error } = useJobs({});

  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">Jobs</h2>
      {loading && <p className="text-sm text-gray-500">Loading…</p>}
      {error && (
        <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">
          Failed to load jobs: {error.message}
        </p>
      )}
      {data && (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left">
              <th className="py-2">ID</th>
              <th className="py-2">Schema</th>
              <th className="py-2">State</th>
              <th className="py-2">Updated</th>
            </tr>
          </thead>
          <tbody>
            {data.length === 0 && (
              <tr>
                <td colSpan={4} className="py-3 text-gray-500">
                  No jobs.
                </td>
              </tr>
            )}
            {data.map((job) => (
              <tr key={job.id} className="border-b">
                <td className="py-2 font-mono text-xs">{job.id.slice(0, 8)}</td>
                <td className="py-2">{job.schema_id}</td>
                <td className="py-2">{job.current_state}</td>
                <td className="py-2 text-gray-500">{job.updated_at}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="text-xs text-gray-400">
        Realtime: list refreshes automatically on any FSM transition the
        operator's account can see.
      </p>
    </section>
  );
}
`;
}

export function readme({ name }: ViteSpaTemplateVars): string {
  return `# ${name}

A FastYoke SPA scaffolded by \`fy init --template vite-spa\`. React +
Vite + TypeScript + Tailwind + the FastYoke React SDK.

## Setup

\`\`\`bash
cp .env.local.example .env.local       # set VITE_FASTYOKE_API_URL
npm install
npm run dev
\`\`\`

Open <http://localhost:5173> and sign in with a tenant operator
account. Your role must carry \`data:read\`, \`data:write\`,
\`files:read\`, \`files:write\`, and \`jobs:read\` scopes (the default
operator and admin roles do).

## What's wired

- **\`src/auth.ts\`** — localStorage token store and the \`/auth/login\`
  round-trip.
- **\`src/useAuth.ts\`** — React hook that rehydrates the session on
  mount via \`/auth/me\` and listens for the \`fy:auth-expired\`
  event the auth-fetcher dispatches on a 401.
- **\`src/authFetcher.ts\`** — the \`Fetcher\` \`<FastYokeProvider>\`
  consumes; adds \`Authorization: Bearer <jwt>\` to every request.
- **\`src/features/ContactsPage.tsx\`** — list + create + update +
  delete on the \`contact\` entity kind. Realtime refresh is automatic.
- **\`src/features/FilesPanel.tsx\`** — multipart upload via the raw
  Fetcher; download via \`files.downloadBlob\`.
- **\`src/features/JobsViewer.tsx\`** — paginated, realtime-aware jobs
  list (\`useJobs\`).

## CORS

Add this app's origin to the FastYoke deployment's
\`CORS_ALLOWED_ORIGINS\` allowlist before the browser can call the
API. Self-hosted: \`fly secrets set CORS_ALLOWED_ORIGINS=...\`. Hosted:
ask your platform admin.

## Deploy to Cloudflare Pages

1. Push this repo to GitHub.
2. In the Cloudflare dashboard, **Workers & Pages → Create → Pages →
   Connect to Git** and pick the repo. Framework preset: **Vite**.
3. Add a build environment variable \`VITE_FASTYOKE_API_URL\` pointing
   at your FastYoke deployment.
4. Before the first deploy, edit \`public/_headers\` to extend
   \`connect-src\` with your FastYoke API origin (HTTPS and WSS).
   CF Pages does not interpolate env vars into \`_headers\`.

## Security note

The JWT lives in \`localStorage\`. Any script the page loads can read
it — audit \`<script>\` additions carefully. The shipped
\`public/_headers\` CSP blocks third-party scripts by default; widen
it only when you've reviewed the risk.

## Learn more

Full walk-through: <https://www.fastyoke.io/docs/recipes/spa-on-cloudflare-pages>
`;
}
