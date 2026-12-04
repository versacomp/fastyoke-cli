import { FyAppSpecSchema, type FyAppSpec } from './schema.js';

export const FSM_MAX_STATES = 50;
export const GUARD_TYPES = ['jsonlogic'] as const;

export interface SpecDiagnostic {
  severity: 'error' | 'warning' | 'info';
  code:
    | 'invalid-shape' | 'unsupported-version' | 'unknown-state'
    | 'initial-not-in-states' | 'unreachable-state' | 'duplicate-transition'
    | 'no-terminal' | 'too-many-states' | 'bad-guard-type';
  message: string;
  path: (string | number)[];
  didYouMean?: string;
}

function nearest(target: string, candidates: string[]): string | undefined {
  const lc = target.toLowerCase();
  const ci = candidates.find(c => c.toLowerCase() === lc && c !== target);
  if (ci) return ci;
  let best: string | undefined; let bestD = Infinity;
  for (const c of candidates) {
    const d = editDistance(target, c);
    if (d < bestD) { bestD = d; best = c; }
  }
  return bestD <= 2 ? best : undefined;
}
function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}

export function validateSpecSemantics(spec: unknown): SpecDiagnostic[] {
  if (spec && typeof spec === 'object' && 'fy_app_spec_version' in spec
      && (spec as { fy_app_spec_version?: unknown }).fy_app_spec_version !== '1') {
    return [{ severity: 'info', code: 'unsupported-version', path: ['fy_app_spec_version'],
      message: `Unsupported fy_app_spec_version — this extension supports "1".` }];
  }

  const parsed = FyAppSpecSchema.safeParse(spec);
  if (!parsed.success) {
    // The FyFsmSchema-level `.refine()` (initial_state must be a member of
    // states) is a cross-field structural check that duplicates the
    // semantic 'initial-not-in-states' diagnostic below. Don't let it
    // short-circuit the richer semantic pass: strip issues produced by
    // that refine and, if nothing else is wrong structurally, fall
    // through to semantic validation using the raw (still well-typed
    // enough) input.
    const structuralIssues = parsed.error.issues.filter(
      iss => iss.message !== 'initial_state must be a member of states',
    );
    if (structuralIssues.length > 0) {
      return structuralIssues.map(iss => ({
        severity: 'error' as const, code: 'invalid-shape' as const,
        path: iss.path, message: iss.message,
      }));
    }
  }

  const out: SpecDiagnostic[] = [];
  const app: FyAppSpec = parsed.success ? parsed.data : (spec as FyAppSpec);

  app.entities.forEach((entity, ei) => {
    const fsm = entity.fsm;
    const stateSet = new Set(fsm.states);
    const base = ['entities', ei, 'fsm'] as (string | number)[];

    if (fsm.states.length > FSM_MAX_STATES) {
      out.push({ severity: 'error', code: 'too-many-states', path: [...base, 'states'],
        message: `Entity "${entity.name}" has ${fsm.states.length} states (max ${FSM_MAX_STATES}).` });
    }
    if (!stateSet.has(fsm.initial_state)) {
      out.push({ severity: 'error', code: 'initial-not-in-states', path: [...base, 'initial_state'],
        message: `initial_state "${fsm.initial_state}" is not listed in states.`,
        didYouMean: nearest(fsm.initial_state, fsm.states) });
    }

    const seen = new Set<string>();
    const inbound = new Set<string>();
    const outbound = new Set<string>();
    fsm.transitions.forEach((t, ti) => {
      const tbase = [...base, 'transitions', ti] as (string | number)[];
      if (!stateSet.has(t.from)) out.push({ severity: 'error', code: 'unknown-state',
        path: [...tbase, 'from'], message: `Unknown state "${t.from}" is not in states.`,
        didYouMean: nearest(t.from, fsm.states) });
      if (!stateSet.has(t.to)) out.push({ severity: 'error', code: 'unknown-state',
        path: [...tbase, 'to'], message: `Unknown state "${t.to}" is not in states.`,
        didYouMean: nearest(t.to, fsm.states) });
      const key = `${t.from} ${t.event}`;
      if (seen.has(key)) out.push({ severity: 'error', code: 'duplicate-transition',
        path: [...tbase, 'event'], message: `Duplicate transition: (from "${t.from}", event "${t.event}").` });
      seen.add(key);
      inbound.add(t.to); outbound.add(t.from);
      if (t.guard && typeof t.guard === 'object' && 'type' in t.guard
          && !(GUARD_TYPES as readonly string[]).includes((t.guard as { type: unknown }).type as string)) {
        out.push({ severity: 'error', code: 'bad-guard-type', path: [...tbase, 'guard'],
          message: `Guard type must be one of: ${GUARD_TYPES.join(', ')}.` });
      }
    });

    fsm.states.forEach((s, si) => {
      if (s !== fsm.initial_state && !inbound.has(s))
        out.push({ severity: 'warning', code: 'unreachable-state', path: [...base, 'states', si],
          message: `State "${s}" is unreachable (no transition targets it).` });
    });
    const hasTerminal = fsm.states.some(s => !outbound.has(s));
    if (!hasTerminal)
      out.push({ severity: 'warning', code: 'no-terminal', path: [...base, 'states'],
        message: `Entity "${entity.name}" has no terminal state (every state has an outbound transition).` });
  });

  return out;
}
