import { classifyLanes } from './lanes.js';
import { actionView, parseWorkflowSchema, type StageProjection, type StageView, type WorkflowSchema } from './schema.js';

export interface ProjectInput {
  id: string;
  name: string;
  version: number;
  schema: unknown;
  /** Lanes from a stored layout. Null when the layout has none. */
  storedLanes: { main: string[]; side: string[] } | null;
  inherited?: boolean;
}

export function stageLabels(schema: WorkflowSchema): string[] {
  return Object.keys(schema.states);
}

export function lanesFor(
  schema: WorkflowSchema,
  storedLanes: { main: string[]; side: string[] } | null,
): { lanes: { main: string[]; side: string[] }; source: 'layout' | 'walk' } {
  const lanes = classifyLanes({
    initialLabel: schema.initial_state || null,
    stateLabels: stageLabels(schema),
    transitions: schema.transitions.map((transition) => ({
      from: transition.from,
      to: transition.to,
      eventType: transition.event_type,
    })),
    stored: storedLanes,
  });
  return { lanes, source: storedLanes === null ? 'walk' : 'layout' };
}

/** The stage list an assistant reads. One view of `schema_json`, not a second document. */
export function projectWorkflow(input: ProjectInput): StageProjection {
  const schema = parseWorkflowSchema(input.schema);
  const { lanes, source } = lanesFor(schema, input.storedLanes);
  const laneOf = new Map<string, 'main' | 'side'>();
  for (const name of lanes.main) laneOf.set(name, 'main');
  for (const name of lanes.side) laneOf.set(name, 'side');

  const ordered = [...lanes.main, ...lanes.side];
  const warnings: string[] = [];
  const stages: StageView[] = ordered.map((name) => {
    const outbound = schema.transitions.filter((transition) => transition.from === name);
    for (const transition of outbound) {
      const condition = actionView(transition).condition;
      if (condition && !condition.representable) {
        warnings.push(
          `${name} / ${transition.event_type} has a condition the list cannot draw. Leave it as it is.`,
        );
      }
    }
    const inbound: string[] = [];
    for (const transition of schema.transitions) {
      if (transition.to !== name || transition.from === name) continue;
      if (!inbound.includes(transition.from)) inbound.push(transition.from);
    }
    const state = schema.states[name];
    return {
      name,
      lane: laneOf.get(name) ?? 'side',
      inbound,
      sla: state && 'sla' in state && state.sla != null ? state.sla : null,
      actions: outbound.map(actionView),
    };
  });

  return {
    schema_id: input.id,
    name: input.name,
    version: input.version,
    start: schema.initial_state,
    lanes,
    lanes_source: source,
    inherited: input.inherited === true,
    stages,
    warnings,
  };
}
