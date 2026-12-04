import { describe, it, expect } from 'vitest';
import { scaffoldApp, scaffoldAddEntity } from '../scaffold-engine.js';
import type { FyAppSpec } from '@fastyoke/app-spec';

export const TEST_SPEC: FyAppSpec = {
  fy_app_spec_version: '1',
  name: 'my-widget-app',
  extension_id: 'example.my-widget-app',
  entities: [
    {
      name: 'Widget',
      fields: [
        { name: 'color', type: 'string' },
        { name: 'weight', type: 'number' },
      ],
      fsm: {
        initial_state: 'draft',
        states: ['draft', 'active', 'archived'],
        transitions: [
          { from: 'draft',   to: 'active',   event: 'activate', guard: null },
          { from: 'active',  to: 'archived', event: 'archive',  guard: null },
        ],
      },
    },
  ],
};

describe('scaffoldApp — config files', () => {
  it('returns all 17 expected file paths', () => {
    const files = scaffoldApp(TEST_SPEC);
    const paths = Object.keys(files).sort();
    expect(paths).toEqual([
      '.gitignore',
      'AGENTS.md',
      'README.md',
      'app.yoke',
      'fy-app.json',
      'manifest.json',
      'package.json',
      'src/components/EventLog.tsx',
      'src/components/FsmStatePanel.tsx',
      'src/entities/Widget.schema.ts',
      'src/entities/useWidgets.ts',
      'src/index.tsx',
      'src/pages/Dashboard.tsx',
      'src/pages/WidgetDetail.tsx',
      'src/pages/WidgetForm.tsx',
      'src/pages/WidgetList.tsx',
      'tsconfig.json',
    ]);
  });

  it('package.json has correct name and fastyoke/cli dev dep', () => {
    const files = scaffoldApp(TEST_SPEC);
    const pkg = JSON.parse(files['package.json']!);
    expect(pkg.name).toBe('my-widget-app');
    expect(pkg.devDependencies['@fastyoke/cli']).toBeTruthy();
    expect(pkg.devDependencies['@fastyoke/sdk']).toBeTruthy();
  });

  it('tsconfig.json targets es2020 with react-jsx', () => {
    const files = scaffoldApp(TEST_SPEC);
    const tsconfig = JSON.parse(files['tsconfig.json']!);
    expect(tsconfig.compilerOptions.target).toBe('es2020');
    expect(tsconfig.compilerOptions.jsx).toBe('react-jsx');
  });

  it('manifest.json registers Widget pages with full_page binding', () => {
    const files = scaffoldApp(TEST_SPEC);
    const manifest = JSON.parse(files['manifest.json']!);
    expect(manifest.id).toBe('example.my-widget-app');
    const pageNames = manifest.pages.map((p: { name: string }) => p.name);
    expect(pageNames).toContain('WidgetList');
    expect(pageNames).toContain('WidgetDetail');
    expect(pageNames).toContain('Dashboard');
    const allFullPage = manifest.pages.every(
      (p: { host_binding: string }) => p.host_binding === 'full_page',
    );
    expect(allFullPage).toBe(true);
  });

  it('manifest.json includes required scopes', () => {
    const files = scaffoldApp(TEST_SPEC);
    const manifest = JSON.parse(files['manifest.json']!);
    expect(manifest.required_scopes).toContain('data:read');
    expect(manifest.required_scopes).toContain('data:write');
    expect(manifest.required_scopes).toContain('workflow:read');
    expect(manifest.required_scopes).toContain('workflow:execute');
  });

  it('fy-app.json matches the input spec', () => {
    const files = scaffoldApp(TEST_SPEC);
    const spec = JSON.parse(files['fy-app.json']!);
    expect(spec.fy_app_spec_version).toBe('1');
    expect(spec.entities[0].name).toBe('Widget');
    expect(spec.entities[0].fsm.transitions[0].event).toBe('activate');
  });

  it('.gitignore excludes dist and node_modules', () => {
    const files = scaffoldApp(TEST_SPEC);
    expect(files['.gitignore']!).toContain('dist/');
    expect(files['.gitignore']!).toContain('node_modules/');
  });
});

describe('scaffoldApp — entity schema', () => {
  it('schema file exports named Zod schema and type', () => {
    const files = scaffoldApp(TEST_SPEC);
    const schema = files['src/entities/Widget.schema.ts']!;
    expect(schema).toContain('export const WidgetSchema');
    expect(schema).toContain('export type Widget');
    expect(schema).toContain("color: z.string()");
    expect(schema).toContain("weight: z.number()");
    expect(schema).toContain("current_state: z.string()");
  });

  it('hook file exports all four hooks', () => {
    const files = scaffoldApp(TEST_SPEC);
    const hook = files['src/entities/useWidgets.ts']!;
    expect(hook).toContain('export function useWidgets(');
    expect(hook).toContain('export function useWidget(');
    expect(hook).toContain('export function useCreateWidget(');
    expect(hook).toContain('export function useTransitionWidget(');
  });

  it('hook uses optimistic pattern — reverts on 409/422', () => {
    const files = scaffoldApp(TEST_SPEC);
    const hook = files['src/entities/useWidgets.ts']!;
    expect(hook).toContain('r.status === 409');
    expect(hook).toContain('r.status === 422');
  });

  it('hook refetch increments a counter to trigger effect re-run', () => {
    const files = scaffoldApp(TEST_SPEC);
    const hook = files['src/entities/useWidgets.ts']!;
    expect(hook).toContain('refetchKey');
    expect(hook).toContain('setRefetchKey');
  });
});

describe('scaffoldApp — pages', () => {
  it('list page filters by current_state', () => {
    const files = scaffoldApp(TEST_SPEC);
    const list = files['src/pages/WidgetList.tsx']!;
    expect(list).toContain('current_state');
    expect(list).toContain('stateFilter');
  });

  it('detail page hardcodes transitions from spec', () => {
    const files = scaffoldApp(TEST_SPEC);
    const detail = files['src/pages/WidgetDetail.tsx']!;
    expect(detail).toContain('"activate"');
    expect(detail).toContain('"archive"');
    expect(detail).toContain('FsmStatePanel');
    expect(detail).toContain('EventLog');
  });

  it('form page uses zod resolver and has field inputs', () => {
    const files = scaffoldApp(TEST_SPEC);
    const form = files['src/pages/WidgetForm.tsx']!;
    expect(form).toContain("zodResolver");
    expect(form).toContain("register('color'");
    expect(form).toContain("register('weight'");
  });

  it('dashboard has state breakdown for each FSM state', () => {
    const files = scaffoldApp(TEST_SPEC);
    const dash = files['src/pages/Dashboard.tsx']!;
    expect(dash).toContain("'draft'");
    expect(dash).toContain("'active'");
    expect(dash).toContain("'archived'");
  });
});

describe('scaffoldApp — shared components', () => {
  it('FsmStatePanel handles optimistic update with revert', () => {
    const files = scaffoldApp(TEST_SPEC);
    const panel = files['src/components/FsmStatePanel.tsx']!;
    expect(panel).toContain('setOptimisticState(prev)');
    expect(panel).toContain('r.status === 409');
    expect(panel).toContain('r.status === 422');
  });

  it('FsmStatePanel shows terminal-state message when no transitions available', () => {
    const files = scaffoldApp(TEST_SPEC);
    const panel = files['src/components/FsmStatePanel.tsx']!;
    expect(panel).toContain('Terminal state');
  });

  it('FsmStatePanel uses apiFetch from useFastYoke SDK', () => {
    const files = scaffoldApp(TEST_SPEC);
    const panel = files['src/components/FsmStatePanel.tsx']!;
    expect(panel).toContain('useFastYoke');
    expect(panel).toContain('apiFetch');
  });

  it('EventLog uses apiFetch from useFastYoke SDK', () => {
    const files = scaffoldApp(TEST_SPEC);
    const log = files['src/components/EventLog.tsx']!;
    expect(log).toContain('useFastYoke');
    expect(log).toContain('apiFetch');
  });
});

describe('scaffoldApp — AGENTS.md', () => {
  it('AGENTS.md contains entity name and all FSM states', () => {
    const files = scaffoldApp(TEST_SPEC);
    const agents = files['AGENTS.md']!;
    expect(agents).toContain('Widget');
    expect(agents).toContain('draft');
    expect(agents).toContain('active');
    expect(agents).toContain('archived');
  });

  it('AGENTS.md lists all four hook exports', () => {
    const files = scaffoldApp(TEST_SPEC);
    const agents = files['AGENTS.md']!;
    expect(agents).toContain('useWidgets()');
    expect(agents).toContain('useWidget(id)');
    expect(agents).toContain('useCreateWidget()');
    expect(agents).toContain('useTransitionWidget()');
  });

  it('AGENTS.md contains fy app add-entity command', () => {
    const files = scaffoldApp(TEST_SPEC);
    const agents = files['AGENTS.md']!;
    expect(agents).toContain('fy app add-entity');
  });
});

describe('scaffoldAddEntity', () => {
  it('returns 5 new entity files + 5 updated shared files', () => {
    const specWith2: FyAppSpec = {
      ...TEST_SPEC,
      entities: [
        ...TEST_SPEC.entities,
        {
          name: 'Driver',
          fields: [{ name: 'license', type: 'string' as const }],
          fsm: {
            initial_state: 'available',
            states: ['available', 'on_route'],
            transitions: [{ from: 'available', to: 'on_route', event: 'assign', guard: null }],
          },
        },
      ],
    };
    const files = scaffoldAddEntity(specWith2, 'Driver');
    expect(Object.keys(files)).toContain('src/entities/Driver.schema.ts');
    expect(Object.keys(files)).toContain('src/entities/useDrivers.ts');
    expect(Object.keys(files)).toContain('src/pages/DriverList.tsx');
    expect(Object.keys(files)).toContain('src/pages/DriverDetail.tsx');
    expect(Object.keys(files)).toContain('src/pages/DriverForm.tsx');
    // updated shared files
    expect(Object.keys(files)).toContain('app.yoke');
    expect(Object.keys(files)).toContain('fy-app.json');
    expect(Object.keys(files)).toContain('manifest.json');
    expect(Object.keys(files)).toContain('AGENTS.md');
    expect(Object.keys(files)).toContain('src/index.tsx');
    expect(Object.keys(files)).toContain('src/pages/Dashboard.tsx');
    expect(Object.keys(files)).toHaveLength(11);
  });

  it('shared components (FsmStatePanel, EventLog) are NOT returned by scaffoldAddEntity', () => {
    const specWith2: FyAppSpec = {
      ...TEST_SPEC,
      entities: [
        ...TEST_SPEC.entities,
        {
          name: 'Driver',
          fields: [{ name: 'license', type: 'string' as const }],
          fsm: {
            initial_state: 'available',
            states: ['available', 'on_route'],
            transitions: [{ from: 'available', to: 'on_route', event: 'assign', guard: null }],
          },
        },
      ],
    };
    const files = scaffoldAddEntity(specWith2, 'Driver');
    expect(Object.keys(files)).not.toContain('src/components/FsmStatePanel.tsx');
    expect(Object.keys(files)).not.toContain('src/components/EventLog.tsx');
  });

  it('throws when entity name is not in spec', () => {
    expect(() => scaffoldAddEntity(TEST_SPEC, 'Ghost')).toThrow("Entity 'Ghost' not found");
  });

  it('updated AGENTS.md mentions both entities', () => {
    const specWith2: FyAppSpec = {
      ...TEST_SPEC,
      entities: [
        ...TEST_SPEC.entities,
        {
          name: 'Driver',
          fields: [{ name: 'license', type: 'string' as const }],
          fsm: {
            initial_state: 'available',
            states: ['available', 'on_route'],
            transitions: [{ from: 'available', to: 'on_route', event: 'assign', guard: null }],
          },
        },
      ],
    };
    const files = scaffoldAddEntity(specWith2, 'Driver');
    const agents = files['AGENTS.md']!;
    expect(agents).toContain('Widget');
    expect(agents).toContain('Driver');
  });
});

describe('scaffold — plural names', () => {
  const specFor = (name: string): FyAppSpec => ({
    ...TEST_SPEC,
    entities: [{ ...TEST_SPEC.entities[0]!, name }],
  });

  it('uses the English plural for the hook, routes, headings and empty state', () => {
    const files = scaffoldApp(specFor('Delivery'));
    const all = Object.entries(files).map(([p, c]) => `${p}\n${c}`).join('\n');
    expect(Object.keys(files)).toContain('src/entities/useDeliveries.ts');
    expect(files['src/entities/useDeliveries.ts']).toContain('export function useDeliveries(');
    expect(files['src/index.tsx']).toContain("'/deliveries/:id'");
    expect(JSON.parse(files['manifest.json']!).pages.map((p: { path: string }) => p.path))
      .toEqual(['/deliveries', '/deliveries/:id', '/deliveries/new', '/']);
    expect(files['src/pages/DeliveryList.tsx']).toContain('<h1>Deliveries</h1>');
    expect(files['src/pages/DeliveryList.tsx']).toContain('No deliveries found.');
    expect(files['src/pages/Dashboard.tsx']).toContain('useDeliveries()');
    expect(files['AGENTS.md']).toContain('useDeliveries()');
    expect(all).not.toMatch(/deliverys\b/i);
  });

  it('keeps the list hook distinct from the single-record hook for uncountable nouns', () => {
    const files = scaffoldApp(specFor('Equipment'));
    const hook = files['src/entities/useEquipmentList.ts']!;
    expect(hook).toContain('export function useEquipmentList(');
    expect(hook).toContain('export function useEquipment(id: string)');
    expect(files['src/pages/EquipmentList.tsx']).toContain("import { useEquipmentList } from '../entities/useEquipmentList.js';");
  });
});
