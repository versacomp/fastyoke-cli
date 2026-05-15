/**
 * Template strings for `fy init --template nextjs`.
 *
 * Parallel to ./templates.ts. Every function takes a NextjsTemplateVars
 * parameter and returns a string. All paths are relative to the project
 * root that fy init writes into.
 */

export interface NextjsTemplateVars {
  name: string;
}

export function buildNextjsTemplateVars(name: string): NextjsTemplateVars {
  return { name };
}

export function nextjsPackageJson({ name }: NextjsTemplateVars): string {
  return `${JSON.stringify(
    {
      name,
      version: '0.1.0',
      private: true,
      type: 'module',
      scripts: {
        dev: 'next dev',
        build: 'next build',
        start: 'next start',
        lint: 'next lint',
      },
      dependencies: {
        next: '^14.2.0',
        react: '^18.3.0',
        'react-dom': '^18.3.0',
        '@fastyoke/sdk': '^0.3.0',
        zod: '^3.23.0',
      },
      devDependencies: {
        typescript: '^5.5.0',
        '@types/node': '^20.14.0',
        // Pin to 18.2.x: Next.js 14 types use a narrower ReactNode
        // (no bigint) that is incompatible with @types/react >=18.3.0.
        '@types/react': '18.2.79',
        '@types/react-dom': '18.2.25',
        tailwindcss: '^3.4.0',
        postcss: '^8.4.0',
        autoprefixer: '^10.4.0',
        eslint: '^8.57.0',
        'eslint-config-next': '^14.2.0',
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
        lib: ['dom', 'dom.iterable', 'esnext'],
        allowJs: false,
        skipLibCheck: true,
        strict: true,
        noEmit: true,
        esModuleInterop: true,
        module: 'esnext',
        moduleResolution: 'bundler',
        resolveJsonModule: true,
        isolatedModules: true,
        jsx: 'preserve',
        incremental: true,
        plugins: [{ name: 'next' }],
        paths: { '@/*': ['./src/*'] },
      },
      include: ['next-env.d.ts', '**/*.ts', '**/*.tsx', '.next/types/**/*.ts'],
      exclude: ['node_modules'],
    },
    null,
    2,
  )}\n`;
}

export function nextConfigMjs(): string {
  return `/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true,
};
`;
}

export function tailwindConfigTs(): string {
  return `import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/app/**/*.{ts,tsx}'],
  theme: { extend: {} },
  plugins: [],
};

export default config;
`;
}

export function postcssConfigMjs(): string {
  return `export default {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
};
`;
}

export function globalsCss(): string {
  return `@tailwind base;
@tailwind components;
@tailwind utilities;

:root {
  color-scheme: light dark;
}

body {
  font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
}
`;
}

export function envLocalExample(): string {
  return `# Base URL of your FastYoke tenant. No trailing slash.
# Example: https://acme.fly.dev
FASTYOKE_TENANT_URL=https://your-tenant.fly.dev
`;
}

export function gitignore(): string {
  return `node_modules
.next
out
dist
.env*.local
.DS_Store
*.log
`;
}

export function layoutTsx(): string {
  // Do NOT import ReactNode directly from 'react'. When Next.js's own
  // type declarations pull in react/experimental → canary.d.ts, the
  // directly-imported ReactNode gains `bigint` while the JSX intrinsic
  // body.children expects `React.ReactNode` without it, causing a tsc
  // error. Using `React.ReactNode` from the global namespace (the
  // canonical Next.js 14 create-next-app pattern) keeps both sides of
  // the assignment aligned.
  return `import './globals.css';

export const metadata = {
  title: 'FastYoke',
  description: 'Customer-facing app powered by FastYoke',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-white text-slate-900">{children}</body>
    </html>
  );
}
`;
}

export function landingPageTsx(): string {
  return `export default function Page() {
  return (
    <main className="mx-auto max-w-2xl p-8">
      <h1 className="text-3xl font-semibold">Your FastYoke app</h1>
      <p className="mt-4 text-slate-600">
        This scaffold is wired to a FastYoke tenant's public form +
        PDF endpoints. To render a form, navigate to
        <code className="mx-1 rounded bg-slate-100 px-1">{'/forms/<token>'}</code>
        — the public submission token your admin published.
      </p>
      <p className="mt-4 text-slate-600">
        Edit <code className="rounded bg-slate-100 px-1">src/app/forms/[token]/page.tsx</code>
        and <code className="rounded bg-slate-100 px-1">FormView.tsx</code> to customize.
      </p>
    </main>
  );
}
`;
}

export function formsTokenPageTsx(): string {
  return `import { notFound } from 'next/navigation';
import { fetchPublicFormSchema } from '@/lib/fastyoke';
import { FormView } from './FormView';

interface Props {
  params: Promise<{ token: string }>;
}

export default async function FormPage({ params }: Props) {
  const { token } = await params;
  const result = await fetchPublicFormSchema(token);
  if (!result.ok) {
    return notFound();
  }
  return (
    <main className="mx-auto max-w-2xl p-8">
      <FormView token={token} schema={result.schema} />
    </main>
  );
}
`;
}

export function formViewTsx(): string {
  return `'use client';

import { useState, useTransition } from 'react';
import type { FormSchema } from '@fastyoke/sdk';
import { submitForm } from '@/lib/form-actions';
import { SubmissionResult } from './SubmissionResult';

type SubmitOk = { ok: true; submission_id: string; download_url: string | null };
type SubmitErr = { ok: false; errors?: Record<string, string>; banner?: string };

export function FormView({ token, schema }: { token: string; schema: FormSchema }) {
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [result, setResult] = useState<SubmitOk | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (result) {
    return <SubmissionResult result={result} />;
  }

  function update(key: string, value: unknown) {
    setValues((v) => ({ ...v, [key]: value }));
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    setErrors({});
    startTransition(async () => {
      const r = (await submitForm(token, values)) as SubmitOk | SubmitErr;
      if (r.ok) {
        setResult(r);
      } else {
        if (r.errors) setErrors(r.errors);
        setBanner(r.banner ?? 'Submission failed — please retry.');
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <h1 className="text-2xl font-semibold">{schema.title ?? 'Form'}</h1>
      {banner && <div className="rounded bg-red-50 p-3 text-red-800">{banner}</div>}
      {schema.fields.map((field) => {
        const err = errors[field.key];
        const common = (
          <label className="block text-sm font-medium text-slate-700">
            {field.label}
            {field.required && <span className="ml-1 text-red-600">*</span>}
          </label>
        );
        switch (field.type) {
          case 'text':
          case 'email':
            return (
              <div key={field.key}>
                {common}
                <input
                  type={field.type}
                  className="mt-1 w-full rounded border px-3 py-2"
                  required={field.required}
                  onChange={(e) => update(field.key, e.target.value)}
                />
                {err && <p className="mt-1 text-sm text-red-600">{err}</p>}
              </div>
            );
          case 'textarea':
            return (
              <div key={field.key}>
                {common}
                <textarea
                  className="mt-1 w-full rounded border px-3 py-2"
                  rows={4}
                  required={field.required}
                  onChange={(e) => update(field.key, e.target.value)}
                />
                {err && <p className="mt-1 text-sm text-red-600">{err}</p>}
              </div>
            );
          case 'checkbox':
            return (
              <div key={field.key} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  required={field.required}
                  onChange={(e) => update(field.key, e.target.checked)}
                />
                <label className="text-sm text-slate-700">{field.label}</label>
                {err && <p className="text-sm text-red-600">{err}</p>}
              </div>
            );
          case 'signature':
            return (
              <div key={field.key}>
                {common}
                <p className="text-sm text-slate-500">
                  Signature field — wire your preferred signature pad here and
                  emit a value in the
                  <code className="mx-1 rounded bg-slate-100 px-1">form_signature</code>
                  payload-marker shape.
                </p>
                {err && <p className="mt-1 text-sm text-red-600">{err}</p>}
              </div>
            );
          default:
            return (
              <div key={field.key} className="text-sm text-slate-500">
                Unsupported field type: {field.type}
              </div>
            );
        }
      })}
      <button
        type="submit"
        disabled={isPending}
        className="rounded bg-slate-900 px-4 py-2 text-white disabled:opacity-50"
      >
        {isPending ? 'Submitting…' : 'Submit'}
      </button>
    </form>
  );
}
`;
}

export function submissionResultTsx(): string {
  return `'use client';

export function SubmissionResult({
  result,
}: {
  result: { ok: true; submission_id: string; download_url: string | null };
}) {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Thanks — submitted.</h1>
      <p className="text-sm text-slate-600">
        Reference: <code className="rounded bg-slate-100 px-1">{result.submission_id}</code>
      </p>
      {result.download_url && (
        <a href={result.download_url}
          className="inline-block rounded bg-slate-900 px-4 py-2 text-white"
        >
          Download your signed copy
        </a>
      )}
    </div>
  );
}
`;
}

export function readme({ name }: NextjsTemplateVars): string {
  return `# ${name}

A standalone Next.js app scaffolded by \`fy init --template nextjs\`. It
consumes a FastYoke tenant's public form + signed-URL PDF download
endpoints — no admin token required.

## Quickstart

\`\`\`bash
cp .env.local.example .env.local
# edit .env.local, set FASTYOKE_TENANT_URL to your tenant's base URL
npm install
npm run dev
\`\`\`

Visit http://localhost:3000/forms/<token>, where \`<token>\` is the
public form token your tenant admin published.

## Customizing

- \`src/app/forms/[token]/page.tsx\` — server component that fetches
  the form schema. Calls \`notFound()\` on missing token / parse error.
- \`src/app/forms/[token]/FormView.tsx\` — client component that renders
  the schema. Starter renderer covers text / email / textarea / checkbox /
  signature. Extend it for the field types your forms use.
- \`src/lib/fastyoke.ts\` — env-driven HTTP helper. Fails fast if
  \`FASTYOKE_TENANT_URL\` is unset.
- \`src/lib/form-actions.ts\` — server action that POSTs the submission.
  Returns \`{ ok, submission_id?, download_url?, errors? }\`.

## Note on routes

The form route uses the **public submission token** (not the form slug).
The token is what \`fy\` shows you when you publish a form — keep it
opaque. Don't expose the slug in the URL; it's an internal admin handle.
`;
}

export function fastyokeLibTs(): string {
  return `import { FormSchemaZ, type FormSchema } from '@fastyoke/sdk';

/**
 * Reads FASTYOKE_TENANT_URL at module init. Throws loudly if unset
 * so the dev sees the misconfiguration in Next's request error
 * overlay instead of getting an opaque fetch failure later.
 */
function tenantUrl(): string {
  const v = process.env.FASTYOKE_TENANT_URL;
  if (!v) {
    throw new Error(
      'FASTYOKE_TENANT_URL is not set — copy .env.local.example to ' +
        '.env.local and fill it in.',
    );
  }
  return v.replace(/\\/$/, '');
}

export type FetchSchemaResult =
  | { ok: true; schema: FormSchema }
  | { ok: false; reason: 'not_found' | 'malformed' | 'transport' };

/**
 * GET /api/v1/public/forms/<token> — token-keyed public endpoint.
 * The token is opaque; do not expose the slug instead.
 */
export async function fetchPublicFormSchema(token: string): Promise<FetchSchemaResult> {
  let res: Response;
  try {
    res = await fetch(\`\${tenantUrl()}/api/v1/public/forms/\${token}\`, {
      cache: 'no-store',
    });
  } catch {
    return { ok: false, reason: 'transport' };
  }
  if (res.status === 404) return { ok: false, reason: 'not_found' };
  if (!res.ok) return { ok: false, reason: 'transport' };

  const body: unknown = await res.json().catch(() => null);
  const parsed = FormSchemaZ.safeParse(body);
  if (!parsed.success) {
    if (process.env.NODE_ENV !== 'production') {
      // eslint-disable-next-line no-console
      console.error('FormSchema parse failed:', parsed.error.format());
    }
    return { ok: false, reason: 'malformed' };
  }
  return { ok: true, schema: parsed.data };
}

export { tenantUrl };
`;
}

export function formActionsTs(): string {
  return `'use server';

import { tenantUrl } from './fastyoke';

export type SubmitResult =
  | { ok: true; submission_id: string; download_url: string | null }
  | { ok: false; errors?: Record<string, string>; banner?: string };

/**
 * POST /api/v1/public/forms/<token>/submit — token-keyed.
 * Server-side so the tenant URL never reaches the browser.
 */
export async function submitForm(
  token: string,
  payload: Record<string, unknown>,
): Promise<SubmitResult> {
  let res: Response;
  try {
    res = await fetch(\`\${tenantUrl()}/api/v1/public/forms/\${token}/submit\`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ payload_json: payload }),
    });
  } catch {
    return { ok: false, banner: 'Network error — please retry.' };
  }

  if (res.status === 422) {
    const body = (await res.json().catch(() => ({}))) as {
      errors?: Record<string, string>;
    };
    return { ok: false, errors: body.errors ?? {}, banner: 'Some fields need attention.' };
  }
  if (res.status === 429) {
    return { ok: false, banner: 'Too many submissions — please wait a moment.' };
  }
  if (!res.ok) {
    return { ok: false, banner: 'Submission failed — please retry.' };
  }

  const body = (await res.json().catch(() => null)) as {
    submission_id?: string;
    download_url?: string | null;
  } | null;
  if (!body || typeof body.submission_id !== 'string') {
    return { ok: false, banner: 'Submission succeeded but the response was malformed.' };
  }
  return {
    ok: true,
    submission_id: body.submission_id,
    download_url: body.download_url ?? null,
  };
}
`;
}
