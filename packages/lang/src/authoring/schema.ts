import { z } from 'zod';

import { jsonLogicToRows, type ConditionRow, type ParsedGuard } from './guardRows.js';
import { stepPlainName, wordsForEvent } from './names.js';

/** One stored follow-up. The same shape the designer saves. */
export interface ActionDef {
  action_type: string;
  payload_template: Record<string, unknown>;
}

export interface WorkflowTransition {
  from: string;
  to: string;
  event_type: string;
  guard?: unknown;
  actions?: unknown[];
  requires_signature?: boolean;
  [key: string]: unknown;
}

export interface WorkflowSchema {
  initial_state: string;
  states: Record<string, { name: string; sla?: unknown; [key: string]: unknown }>;
  transitions: WorkflowTransition[];
  ui_aliases?: Record<string, string>;
  [key: string]: unknown;
}

const transitionZ = z
  .object({
    from: z.string(),
    to: z.string(),
    event_type: z.string(),
    guard: z.unknown().optional().nullable(),
    actions: z.array(z.unknown()).optional(),
    requires_signature: z.boolean().optional(),
  })
  .passthrough();

const schemaZ = z
  .object({
    initial_state: z.string(),
    states: z.union([z.record(z.string(), z.unknown()), z.array(z.string())]).optional(),
    transitions: z.array(transitionZ).optional(),
    ui_aliases: z.record(z.string(), z.string()).optional(),
  })
  .passthrough();

export function parseWorkflowSchema(raw: unknown): WorkflowSchema {
  const parsed = schemaZ.safeParse(raw);
  if (!parsed.success) {
    throw new Error('This workflow is not a schema the stage list can read.');
  }
  const value = parsed.data;
  const states: WorkflowSchema['states'] = {};
  if (Array.isArray(value.states)) {
    for (const name of value.states) states[name] = { name };
  } else if (value.states) {
    for (const [key, entry] of Object.entries(value.states)) {
      if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
        const record = entry as Record<string, unknown>;
        const name = typeof record.name === 'string' ? record.name : key;
        states[key] = { ...record, name };
      } else {
        states[key] = { name: key };
      }
    }
  }
  const { states: _states, transitions: _transitions, ...rest } = value;
  return {
    ...rest,
    initial_state: value.initial_state,
    states,
    transitions: (value.transitions ?? []).map((transition) => ({ ...transition })),
  };
}

export type ConditionView =
  | { representable: true; combinator: ParsedGuard['combinator']; rows: ConditionRow[] }
  | { representable: false; guard: unknown };

export type StepView =
  | { action_type: string; plain: string; payload_template: Record<string, unknown> }
  | { choice: true; guard: unknown; steps: StepView[] };

export interface ActionView {
  words: string;
  event_type: string;
  to: string;
  stay: boolean;
  condition: ConditionView | null;
  steps: StepView[];
}

export interface StageView {
  name: string;
  lane: 'main' | 'side';
  inbound: string[];
  sla: unknown | null;
  actions: ActionView[];
}

export interface StageProjection {
  schema_id: string;
  name: string;
  version: number;
  start: string;
  lanes: { main: string[]; side: string[] };
  lanes_source: 'layout' | 'walk';
  inherited: boolean;
  stages: StageView[];
  warnings: string[];
}

export function conditionView(guard: unknown): ConditionView | null {
  if (guard == null) return null;
  const parsed = jsonLogicToRows(guard);
  if (!parsed.representable) return { representable: false, guard };
  return { representable: true, combinator: parsed.combinator, rows: parsed.rows };
}

export function stepsView(actions: unknown[] | undefined): StepView[] {
  if (!actions) return [];
  const steps: StepView[] = [];
  for (const action of actions) {
    if (!action || typeof action !== 'object' || Array.isArray(action)) continue;
    const record = action as Record<string, unknown>;
    if (typeof record.action_type === 'string') {
      const payload = record.payload_template;
      steps.push({
        action_type: record.action_type,
        plain: stepPlainName(record.action_type),
        payload_template:
          payload && typeof payload === 'object' && !Array.isArray(payload)
            ? (payload as Record<string, unknown>)
            : {},
      });
      continue;
    }
    if ('condition' in record && Array.isArray(record.actions)) {
      steps.push({
        choice: true,
        guard: record.condition,
        steps: stepsView(record.actions),
      });
    }
  }
  return steps;
}

export function actionView(transition: WorkflowTransition): ActionView {
  return {
    words: wordsForEvent(transition.event_type),
    event_type: transition.event_type,
    to: transition.to,
    stay: transition.to === transition.from,
    condition: conditionView(transition.guard),
    steps: stepsView(transition.actions),
  };
}
