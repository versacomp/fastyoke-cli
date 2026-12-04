import type { FyAppSpec, FyEntity, FyTransition } from '@fastyoke/app-spec';
import { fyAppJsonText, yokeSourceFromSpec } from './lang/fy-app.js';
import { entityNames } from './plural.js';

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Pure scaffold engine. Takes a validated FyAppSpec and returns a map of
 * relative file paths → file contents. Performs no I/O; callers write files.
 */
export function scaffoldApp(spec: FyAppSpec): Record<string, string> {
  const entity = spec.entities[0]; // v1: single entity from wizard
  if (!entity) throw new Error('spec must have at least one entity');
  return {
    'app.yoke':                       yokeSourceFromSpec(spec),
    'fy-app.json':                    fyAppJson(spec),
    'manifest.json':                  manifestJson(spec),
    'package.json':                   packageJson(spec),
    'tsconfig.json':                  tsconfigJson(),
    '.gitignore':                     gitignoreContent(),
    'README.md':                      readmeContent(spec),
    'AGENTS.md':                      agentsMd(spec),
    'src/index.tsx':                  indexTsx(spec),
    [`src/entities/${entity.name}.schema.ts`]: entitySchemaTs(entity),
    [`src/entities/use${entityNames(entity.name).listHook}.ts`]:    entityHookTs(entity),
    [`src/pages/${entity.name}List.tsx`]:      entityListTsx(entity),
    [`src/pages/${entity.name}Detail.tsx`]:    entityDetailTsx(entity),
    [`src/pages/${entity.name}Form.tsx`]:      entityFormTsx(entity),
    'src/pages/Dashboard.tsx':        dashboardTsx(spec),
    'src/components/FsmStatePanel.tsx': fsmStatePanelTsx(),
    'src/components/EventLog.tsx':    eventLogTsx(),
  };
}

/**
 * Add a new entity to an existing app. Returns only the new/updated files.
 * The caller is responsible for not overwriting entity-specific files that
 * already exist on disk.
 */
export function scaffoldAddEntity(
  spec: FyAppSpec,
  entityName: string,
): Record<string, string> {
  const entity = spec.entities.find(e => e.name === entityName);
  if (!entity) throw new Error(`Entity '${entityName}' not found in spec`);
  return {
    // new entity files
    [`src/entities/${entity.name}.schema.ts`]: entitySchemaTs(entity),
    [`src/entities/use${entityNames(entity.name).listHook}.ts`]:    entityHookTs(entity),
    [`src/pages/${entity.name}List.tsx`]:      entityListTsx(entity),
    [`src/pages/${entity.name}Detail.tsx`]:    entityDetailTsx(entity),
    [`src/pages/${entity.name}Form.tsx`]:      entityFormTsx(entity),
    // updated shared files
    'app.yoke':        yokeSourceFromSpec(spec),
    'fy-app.json':     fyAppJson(spec),
    'manifest.json':   manifestJson(spec),
    'AGENTS.md':       agentsMd(spec),
    'src/index.tsx':   indexTsx(spec),
    'src/pages/Dashboard.tsx': dashboardTsx(spec),
  };
}

// ── Config file generators ─────────────────────────────────────────────────

// `fy-app.json` is derived from `app.yoke` (the source of truth) and carries
// a comment saying so; it stays for the generators that still read it and
// is deprecated over two minor releases.
function fyAppJson(spec: FyAppSpec): string {
  return fyAppJsonText(spec);
}

function manifestJson(spec: FyAppSpec): string {
  const pages = spec.entities.flatMap(e => [
    { name: `${e.name}List`,   path: `/${entityNames(e.name).route}`,      host_binding: 'full_page' },
    { name: `${e.name}Detail`, path: `/${entityNames(e.name).route}/:id`,  host_binding: 'full_page' },
    { name: `${e.name}Form`,   path: `/${entityNames(e.name).route}/new`,  host_binding: 'full_page' },
  ]);
  pages.push({ name: 'Dashboard', path: '/', host_binding: 'full_page' });

  return JSON.stringify({
    id:              spec.extension_id,
    version:         '0.1.0',
    components:      [],
    pages,
    required_scopes: ['data:read', 'data:write', 'workflow:read', 'workflow:execute'],
    fastyoke_sdk:    '>=0.1.0 <1.0.0',
  }, null, 2) + '\n';
}

function packageJson(spec: FyAppSpec): string {
  return JSON.stringify({
    name:    spec.name,
    version: '0.1.0',
    private: true,
    type:    'module',
    scripts: {
      build: 'fy build',
      dev:   'fy dev',
    },
    devDependencies: {
      '@fastyoke/cli':      '^0.2.0',
      '@fastyoke/sdk':      '^0.1.0',
      '@hookform/resolvers': '^3.3.4',
      '@types/react':       '^18.3.0',
      react:                '^18.3.0',
      'react-hook-form':    '^7.51.0',
      zod:                  '^3.23.0',
      typescript:           '^5.5.0',
    },
  }, null, 2) + '\n';
}

function tsconfigJson(): string {
  return JSON.stringify({
    compilerOptions: {
      target:           'es2020',
      module:           'esnext',
      moduleResolution: 'bundler',
      jsx:              'react-jsx',
      strict:           true,
      esModuleInterop:  true,
      skipLibCheck:     true,
      isolatedModules:  true,
      resolveJsonModule: true,
      noEmit:           true,
    },
    include: ['src/**/*'],
  }, null, 2) + '\n';
}

function gitignoreContent(): string {
  return 'dist/\nnode_modules/\n*.log\n';
}

function readmeContent(spec: FyAppSpec): string {
  const entity = spec.entities[0];
  if (!entity) throw new Error('spec must have at least one entity');
  return `# ${spec.name}

FastYoke app extension scaffolded with \`fy app create\`.

## Entities

- **${entity.name}** — ${entity.fsm.states.length} FSM states: ${entity.fsm.states.join(', ')}

## Develop

\`\`\`bash
npm install
npm run dev    # esbuild --watch
\`\`\`

## Build & Publish

\`\`\`bash
npm run build
fy publish --tenant https://<your-instance> --token "$FASTYOKE_TOKEN"
\`\`\`

## Add another entity

\`\`\`bash
fy app add-entity <Name> --fields "field:type" --states "a,b,c" --initial a
\`\`\`
`;
}

// ── AGENTS.md generator ────────────────────────────────────────────────────

function agentsMd(spec: FyAppSpec): string {
  const entitySections = spec.entities.map(e => {
    const fields = e.fields.map(f => `- \`${f.name}: ${f.type}\``).join('\n');
    const transitions = e.fsm.transitions
      .map((t: FyTransition) => `| \`${t.event}\` | ${t.from} | ${t.to} | ${t.guard ? 'yes' : 'none'} |`)
      .join('\n');
    return `## Entity: ${e.name}

**Fields:**
${fields}
- \`current_state: string\` (managed by FSM)
- \`id: string\`, \`created_at: string\`, \`updated_at: string\`

**Zod schema:** \`src/entities/${e.name}.schema.ts\` → exports \`${e.name}Schema\` and \`${e.name}\` type
**Hook:** \`src/entities/use${entityNames(e.name).listHook}.ts\` → exports \`use${entityNames(e.name).listHook}()\`, \`use${e.name}(id)\`, \`useCreate${e.name}()\`, \`useTransition${e.name}()\`

**FSM States:** ${e.fsm.initial_state} (initial) · ${e.fsm.states.filter(s => s !== e.fsm.initial_state).join(' · ')}

**Transitions:**
| Event | From | To | Guard |
|-------|------|----|-------|
${transitions}

**Pages:**
- \`src/pages/${e.name}List.tsx\` — paginated list with state filter
- \`src/pages/${e.name}Detail.tsx\` — detail view with FSM state panel and event log
- \`src/pages/${e.name}Form.tsx\` — create/edit form (zod-validated)`;
  }).join('\n\n');

  return `# ${spec.name} — FastYoke App Extension

> Auto-generated by \`fy app create\`. Do not edit this file by hand — regenerate with \`fy app add-entity\`.

This project is a FastYoke extension that registers React pages for ${spec.entities.length === 1 ? `the **${spec.entities[0]!.name}** entity` : `${spec.entities.length} entities`} with FSM workflow support.

**Extension ID:** \`${spec.extension_id}\`

${entitySections}

## Shared Components

- \`src/components/FsmStatePanel.tsx\` — displays current FSM state, available transition buttons, and handles optimistic updates with revert on 409/422
- \`src/components/EventLog.tsx\` — append-only event feed for a job/entity record

## Dashboard

\`src/pages/Dashboard.tsx\` — summary page with entity counts broken down by FSM state for all entities.

## How to Extend

**Add a guard to a transition:** Edit the transition in \`app.yoke\` (\`event: From -> To requires field\` or \`when <expr>\`), run \`fy app compile app.yoke\` to check it, then update the guard comment in the hook's transition call. \`fy-app.json\` is derived from \`app.yoke\` — edit the source, not the JSON.

**Add another entity:**
\`\`\`bash
fy app add-entity <Name> --fields "field:type" --states "a,b,c" --initial a --transitions "a:b:event"
\`\`\`

**Build and publish:**
\`\`\`bash
npm run build && fy publish --tenant <url> --token <jwt>
\`\`\`
`;
}

// ── index.tsx generator ────────────────────────────────────────────────────

function indexTsx(spec: FyAppSpec): string {
  const imports = spec.entities.flatMap(e => [
    `import { ${e.name}List }   from './pages/${e.name}List.js';`,
    `import { ${e.name}Detail } from './pages/${e.name}Detail.js';`,
    `import { ${e.name}Form }   from './pages/${e.name}Form.js';`,
  ]);
  imports.push(`import { Dashboard } from './pages/Dashboard.js';`);

  const pageEntries = spec.entities.flatMap(e => [
    `  '/${entityNames(e.name).route}':      ${e.name}List,`,
    `  '/${entityNames(e.name).route}/:id':  ${e.name}Detail,`,
    `  '/${entityNames(e.name).route}/new':  ${e.name}Form,`,
  ]);
  pageEntries.push(`  '/':                    Dashboard,`);

  return `import * as React from 'react';
${imports.join('\n')}

export default {
  components: {},
  pages: {
${pageEntries.join('\n')}
  },
};
`;
}

// ── Entity schema generator ────────────────────────────────────────────────

function zodType(type: string): string {
  switch (type) {
    case 'string':  return 'z.string()';
    case 'number':  return 'z.number()';
    case 'boolean': return 'z.boolean()';
    case 'date':    return 'z.string()'; // ISO string on wire
    default:        return 'z.string()';
  }
}

function entitySchemaTs(entity: FyEntity): string {
  const fields = entity.fields.map(f => `  ${f.name}: ${zodType(f.type)},`).join('\n');
  return `import { z } from 'zod';

export const ${entity.name}Schema = z.object({
  id:            z.string(),
${fields}
  current_state: z.string(),
  created_at:    z.string(),
  updated_at:    z.string(),
});

export type ${entity.name} = z.infer<typeof ${entity.name}Schema>;
`;
}

// ── Entity hook generator ──────────────────────────────────────────────────

function entityHookTs(entity: FyEntity): string {
  const E = entity.name;
  const e = E.toLowerCase();
  const { plural: Es, route: es, listHook: L } = entityNames(E);
  return `import { useState, useEffect, useCallback } from 'react';
import { useFastYoke } from '@fastyoke/sdk';
import { ${E}Schema, type ${E} } from './${E}.schema.js';

export function use${L}(filter?: { state?: string }) {
  const { apiFetch } = useFastYoke();
  const [items, setItems] = useState<${E}[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refetchKey, setRefetchKey] = useState(0);

  useEffect(() => {
    setLoading(true);
    const qs = filter?.state ? \`?current_state=\${filter.state}\` : '';
    apiFetch(\`/api/v1/entities/${e}\${qs}\`)
      .then(r => r.json())
      .then((data: unknown[]) => {
        setItems(data.map(d => ${E}Schema.parse(d)));
        setError(null);
      })
      .catch((err: unknown) => setError(String(err)))
      .finally(() => setLoading(false));
  }, [apiFetch, filter?.state, refetchKey]);

  return { items, loading, error, refetch: () => setRefetchKey(k => k + 1) };
}

export function use${E}(id: string) {
  const { apiFetch } = useFastYoke();
  const [item, setItem] = useState<${E} | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiFetch(\`/api/v1/entities/${e}/\${id}\`)
      .then(r => r.json())
      .then((data: unknown) => {
        setItem(${E}Schema.parse(data));
        setError(null);
      })
      .catch((err: unknown) => setError(String(err)))
      .finally(() => setLoading(false));
  }, [apiFetch, id]);

  return { item, loading, error };
}

export function useCreate${E}() {
  const { apiFetch } = useFastYoke();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = useCallback(
    async (data: Omit<${E}, 'id' | 'current_state' | 'created_at' | 'updated_at'>) => {
      setLoading(true);
      setError(null);
      try {
        const r = await apiFetch('/api/v1/entities/${e}', {
          method:  'POST',
          headers: { 'Content-Type': 'application/json' },
          body:    JSON.stringify(data),
        });
        if (!r.ok) throw new Error(await r.text());
        return ${E}Schema.parse(await r.json());
      } catch (err: unknown) {
        const msg = String(err);
        setError(msg);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [apiFetch],
  );

  return { create, loading, error };
}

export function useTransition${E}() {
  const { apiFetch } = useFastYoke();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const transition = useCallback(
    async (id: string, event: string) => {
      setLoading(true);
      setError(null);
      try {
        const r = await apiFetch(\`/api/v1/jobs/\${id}/transition\`, {
          method:  'POST',
          headers: { 'Content-Type': 'application/json' },
          body:    JSON.stringify({ event }),
        });
        if (r.status === 409 || r.status === 422) {
          const body = await r.json().catch(() => ({ message: 'Transition failed' })) as { message?: string };
          throw new Error(body.message ?? 'Transition failed');
        }
        if (!r.ok) throw new Error(await r.text());
        return ${E}Schema.parse(await r.json());
      } catch (err: unknown) {
        setError(String(err));
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [apiFetch],
  );

  return { transition, loading, error };
}
`;
}

// ── Page component generators ──────────────────────────────────────────────

function entityListTsx(entity: FyEntity): string {
  const E = entity.name;
  const e = E.toLowerCase();
  const { plural: Es, route: es, listHook: L } = entityNames(E);
  const firstField = entity.fields[0]?.name ?? 'id';
  return `import * as React from 'react';
import { useState } from 'react';
import { use${L} } from '../entities/use${L}.js';

export function ${E}List() {
  const [stateFilter, setStateFilter] = useState<string | undefined>(undefined);
  const { items, loading, error } = use${L}(stateFilter ? { state: stateFilter } : undefined);

  if (loading) return <div>Loading...</div>;
  if (error)   return <div style={{ color: 'red' }}>Error: {error}</div>;

  return (
    <div style={{ padding: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <h1>${Es}</h1>
        <a href="/${es}/new" style={{ padding: '8px 16px', background: '#0071e3', color: '#fff', borderRadius: 6, textDecoration: 'none' }}>
          + New ${E}
        </a>
      </div>

      <select
        value={stateFilter ?? ''}
        onChange={e => setStateFilter(e.target.value || undefined)}
        style={{ marginBottom: 16, padding: '6px 10px', borderRadius: 4 }}
      >
        <option value="">All states</option>
        {${JSON.stringify(entity.fsm.states)}.map(s => (
          <option key={s} value={s}>{s}</option>
        ))}
      </select>

      {items.length === 0 ? (
        <p style={{ color: '#888' }}>No ${Es.toLowerCase()} found.</p>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '2px solid #e5e5e7' }}>
              <th style={{ textAlign: 'left', padding: '8px 12px' }}>${firstField}</th>
              <th style={{ textAlign: 'left', padding: '8px 12px' }}>State</th>
              <th style={{ textAlign: 'left', padding: '8px 12px' }}>Created</th>
              <th style={{ padding: '8px 12px' }}></th>
            </tr>
          </thead>
          <tbody>
            {items.map(item => (
              <tr key={item.id} style={{ borderBottom: '1px solid #f0f0f0' }}>
                <td style={{ padding: '8px 12px' }}>{String(item.${firstField})}</td>
                <td style={{ padding: '8px 12px' }}>
                  <span style={{ background: '#e8f4fd', color: '#0071e3', borderRadius: 12, padding: '2px 10px', fontSize: 12 }}>
                    {item.current_state}
                  </span>
                </td>
                <td style={{ padding: '8px 12px', color: '#888', fontSize: 13 }}>
                  {new Date(item.created_at).toLocaleDateString()}
                </td>
                <td style={{ padding: '8px 12px' }}>
                  <a href={\`/${es}/\${item.id}\`} style={{ color: '#0071e3' }}>View</a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
`;
}

function entityDetailTsx(entity: FyEntity): string {
  const E = entity.name;
  const e = E.toLowerCase();
  const { plural: Es, route: es, listHook: L } = entityNames(E);
  const fieldRows = entity.fields.map(f =>
    `          <tr><td style={{ color: '#888', paddingRight: 16 }}>${f.name}</td><td>{String(item.${f.name})}</td></tr>`,
  ).join('\n');

  return `import * as React from 'react';
import { use${E} } from '../entities/use${L}.js';
import { FsmStatePanel } from '../components/FsmStatePanel.js';
import { EventLog } from '../components/EventLog.js';

// Transitions baked in from fy-app.json at scaffold time.
const TRANSITIONS: Array<{ from: string; to: string; event: string }> = ${JSON.stringify(
    entity.fsm.transitions.map((t: FyTransition) => ({ from: t.from, to: t.to, event: t.event })), null, 2)};

interface Props { id: string }

export function ${E}Detail({ id }: Props) {
  const { item, loading, error } = use${E}(id);

  if (loading) return <div>Loading...</div>;
  if (error)   return <div style={{ color: 'red' }}>Error: {error}</div>;
  if (!item)   return <div>Not found.</div>;

  return (
    <div style={{ padding: 24, maxWidth: 720 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <h1>${E} Detail</h1>
        <a href="/${es}" style={{ color: '#0071e3' }}>← Back to list</a>
      </div>

      <table style={{ marginBottom: 24 }}>
        <tbody>
${fieldRows}
        </tbody>
      </table>

      <FsmStatePanel
        entityId={item.id}
        currentState={item.current_state}
        transitions={TRANSITIONS}
      />

      <div style={{ marginTop: 24 }}>
        <EventLog entityId={item.id} />
      </div>
    </div>
  );
}
`;
}

function entityFormTsx(entity: FyEntity): string {
  const E = entity.name;
  const e = E.toLowerCase();
  const { plural: Es, route: es, listHook: L } = entityNames(E);
  const formFields = entity.fields.map(f => `
      <div style={{ marginBottom: 16 }}>
        <label style={{ display: 'block', marginBottom: 4, fontWeight: 500 }}>
          ${f.name}${f.type === 'string' ? '' : ` (${f.type})`}
        </label>
        <input
          type="${f.type === 'number' ? 'number' : 'text'}"
          {...register('${f.name}', { required: true${f.type === 'number' ? ', valueAsNumber: true' : ''} })}
          style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #d1d1d6' }}
        />
        {errors.${f.name} && <span style={{ color: 'red', fontSize: 12 }}>Required</span>}
      </div>`).join('');

  const zodFields = entity.fields
    .map(f => `  ${f.name}: ${f.type === 'number' ? 'z.number()' : 'z.string().min(1)'},`)
    .join('\n');

  return `import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useCreate${E} } from '../entities/use${L}.js';

const FormSchema = z.object({
${zodFields}
});
type FormValues = z.infer<typeof FormSchema>;

export function ${E}Form() {
  const { create, loading, error } = useCreate${E}();
  const { register, handleSubmit, formState: { errors } } = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
  });

  const onSubmit = async (data: FormValues) => {
    try {
      await create(data);
      window.location.href = '/${es}';
    } catch {
      // error shown via hook state
    }
  };

  return (
    <div style={{ padding: 24, maxWidth: 480 }}>
      <h1>New ${E}</h1>
      <form onSubmit={handleSubmit(onSubmit)} style={{ marginTop: 24 }}>
${formFields}
        {error && <p style={{ color: 'red', marginBottom: 16 }}>{error}</p>}
        <button
          type="submit"
          disabled={loading}
          style={{ padding: '10px 24px', background: '#0071e3', color: '#fff', border: 'none', borderRadius: 6, cursor: loading ? 'not-allowed' : 'pointer' }}
        >
          {loading ? 'Creating…' : 'Create ${E}'}
        </button>
      </form>
    </div>
  );
}
`;
}

// ── Dashboard generator ────────────────────────────────────────────────────

function dashboardTsx(spec: FyAppSpec): string {
  const imports = spec.entities.map(
    e => `import { use${entityNames(e.name).listHook} } from '../entities/use${entityNames(e.name).listHook}.js';`,
  );

  const sections = spec.entities.map(e => {
    const states = e.fsm.states;
    const stateCounts = states.map(s =>
      `        <div key="${s}" style={{ background: '#f5f5f7', borderRadius: 8, padding: '12px 16px', minWidth: 100 }}>
          <div style={{ fontSize: 24, fontWeight: 700 }}>{${e.name.toLowerCase()}Items.filter(i => i.current_state === '${s}').length}</div>
          <div style={{ fontSize: 12, color: '#888', marginTop: 4 }}>${s}</div>
        </div>`,
    ).join('\n');

    return `      <section style={{ marginBottom: 32 }}>
        <h2 style={{ marginBottom: 12 }}>${entityNames(e.name).plural}</h2>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
${stateCounts}
        </div>
      </section>`;
  });

  const hooks = spec.entities.map(e =>
    `  const { items: ${e.name.toLowerCase()}Items } = use${entityNames(e.name).listHook}();`,
  );

  return `import * as React from 'react';
${imports.join('\n')}

export function Dashboard() {
${hooks.join('\n')}

  return (
    <div style={{ padding: 24 }}>
      <h1 style={{ marginBottom: 24 }}>Dashboard</h1>
${sections.join('\n')}
    </div>
  );
}
`;
}

// ── Shared component generators ────────────────────────────────────────────

function fsmStatePanelTsx(): string {
  return `import * as React from 'react';
import { useState, useEffect } from 'react';
import { useFastYoke } from '@fastyoke/sdk';

interface Transition {
  from:  string;
  to:    string;
  event: string;
}

interface Props {
  entityId:    string;
  currentState: string;
  transitions:  Transition[];
  onTransitioned?: (newState: string) => void;
}

export function FsmStatePanel({ entityId, currentState, transitions, onTransitioned }: Props) {
  const { apiFetch } = useFastYoke();
  const [optimisticState, setOptimisticState] = useState(currentState);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFired, setLastFired] = useState<string | null>(null);

  // Keep optimistic state in sync when parent refreshes.
  useEffect(() => { setOptimisticState(currentState); }, [currentState]);

  const available = transitions.filter(t => t.from === optimisticState);

  const handleTransition = async (t: Transition) => {
    const prev = optimisticState;
    const isSelfLoop = t.from === t.to;
    setOptimisticState(t.to);  // optimistic update (no-op for self-loops)
    setError(null);
    setLastFired(null);
    setLoading(true);
    try {
      const r = await apiFetch(\`/api/v1/jobs/\${entityId}/transition\`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ event: t.event }),
      });
      if (r.status === 409 || r.status === 422) {
        setOptimisticState(prev);  // revert
        const body = await r.json().catch(() => ({ message: 'Transition failed' })) as { message?: string };
        setError(body.message ?? 'Transition failed');
        return;
      }
      if (!r.ok) {
        setOptimisticState(prev);
        setError(await r.text());
        return;
      }
      // Self-loops: state badge won't change, so show a transient fired confirmation.
      if (isSelfLoop) setLastFired(t.event);
      onTransitioned?.(t.to);
    } catch (err: unknown) {
      setOptimisticState(prev);
      setError(String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ background: '#f5f5f7', borderRadius: 8, padding: 16 }}>
      <div style={{ marginBottom: 12 }}>
        <span style={{ fontSize: 12, color: '#888', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          Current State
        </span>
        <div style={{ marginTop: 4 }}>
          <span style={{ background: '#0071e3', color: '#fff', borderRadius: 20, padding: '4px 14px', fontSize: 13, fontWeight: 600 }}>
            {optimisticState}
          </span>
          {lastFired && (
            <span style={{ marginLeft: 8, fontSize: 12, color: '#34c759' }}>
              ✓ {lastFired.replace(/_/g, ' ')} fired
            </span>
          )}
        </div>
      </div>

      {available.length > 0 && (
        <div>
          <span style={{ fontSize: 12, color: '#888', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Actions
          </span>
          <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
            {available.map(t => (
              <button
                key={\`\${t.from}-\${t.event}-\${t.to}\`}
                onClick={() => handleTransition(t)}
                disabled={loading}
                style={{
                  padding: '6px 14px',
                  background: '#34c759',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 6,
                  cursor: loading ? 'not-allowed' : 'pointer',
                  fontSize: 13,
                }}
              >
                {t.event.replace(/_/g, ' ')}
              </button>
            ))}
          </div>
        </div>
      )}

      {available.length === 0 && (
        <p style={{ fontSize: 12, color: '#888', margin: 0 }}>Terminal state — no further transitions.</p>
      )}

      {error && (
        <p style={{ color: 'red', fontSize: 13, marginTop: 8 }}>{error}</p>
      )}
    </div>
  );
}
`;
}

function eventLogTsx(): string {
  return `import * as React from 'react';
import { useState, useEffect } from 'react';
import { useFastYoke } from '@fastyoke/sdk';

interface EventRow {
  id:         string;
  event_type: string;
  actor:      string | null;
  created_at: string;
}

interface Props {
  entityId: string;
}

export function EventLog({ entityId }: Props) {
  const { apiFetch } = useFastYoke();
  const [events, setEvents] = useState<EventRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch(\`/api/v1/jobs/\${entityId}/events\`)
      .then(r => r.json())
      .then((data: EventRow[]) => {
        setEvents(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [apiFetch, entityId]);

  if (loading) return <div style={{ fontSize: 13, color: '#888' }}>Loading events…</div>;
  if (events.length === 0) return <div style={{ fontSize: 13, color: '#888' }}>No events yet.</div>;

  return (
    <div>
      <h3 style={{ marginBottom: 12, fontSize: 14, color: '#555', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        Event Log
      </h3>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {events.map(ev => (
          <div key={ev.id} style={{ display: 'flex', gap: 12, alignItems: 'center', fontSize: 13 }}>
            <span style={{ color: '#888', minWidth: 140 }}>
              {new Date(ev.created_at).toLocaleString()}
            </span>
            <span style={{ background: '#ede9fe', color: '#6d28d9', borderRadius: 4, padding: '1px 8px' }}>
              {ev.event_type}
            </span>
            {ev.actor && <span style={{ color: '#888' }}>{ev.actor}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
`;
}
