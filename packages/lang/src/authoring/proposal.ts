import { z } from 'zod';

import {
  isRuleRefRow,
  jsonLogicToRows,
  rowsToJsonLogic,
  type Combinator,
  type ConditionRow,
} from './guardRows.js';
import { lanesFor, projectWorkflow, stageLabels } from './project.js';
import {
  actionView,
  parseWorkflowSchema,
  type ActionDef,
  type StageProjection,
  type WorkflowSchema,
  type WorkflowTransition,
} from './schema.js';
import {
  FOLLOW_UP_TYPES,
  SLA_ACTION_TYPES,
  disambiguateEvent,
  slugifyEvent,
  wordsForEvent,
} from './names.js';

const STAGE_NAME_MAX = 60;

const OPERATORS = ['==', '!=', '>', '>=', '<', '<=', 'contains', 'empty', 'notEmpty'] as const;

const guardRowZ = z.object({
  field: z.string(),
  operator: z.enum(OPERATORS),
  value: z.unknown().optional(),
});

const ruleRefZ = z.object({
  type: z.literal('ruleRef'),
  name: z.string(),
});

const conditionZ = z.object({
  combinator: z.enum(['ALL', 'ANY']),
  rows: z.array(z.union([ruleRefZ, guardRowZ])),
});

const actionDefZ = z.object({
  action_type: z.string(),
  payload_template: z.record(z.string(), z.unknown()).optional(),
});

const slaZ = z.object({
  threshold_secs: z.number().int().positive(),
  actions: z.array(actionDefZ),
});

export const proposalSchema = z.object({
  base_schema_id: z.string().min(1),
  base_version: z.number().int().nonnegative(),
  summary: z.string(),
  ops: z.array(
    z.discriminatedUnion('op', [
      z.object({
        op: z.literal('add_stage'),
        name: z.string(),
        lane: z.enum(['main', 'side']).optional(),
      }),
      z.object({
        op: z.literal('add_action'),
        from: z.string(),
        words: z.string(),
        to: z.string(),
        condition: conditionZ.nullable().optional(),
        steps: z.array(actionDefZ).optional(),
      }),
      z.object({
        op: z.literal('set_condition'),
        from: z.string(),
        event_type: z.string(),
        condition: conditionZ.nullable(),
      }),
      z.object({
        op: z.literal('set_steps'),
        from: z.string(),
        event_type: z.string(),
        steps: z.array(actionDefZ),
      }),
      z.object({
        op: z.literal('set_sla'),
        stage: z.string(),
        sla: slaZ.nullable(),
      }),
      z.object({ op: z.literal('set_start'), stage: z.string() }),
      z.object({
        op: z.literal('set_lane'),
        name: z.string(),
        lane: z.enum(['main', 'side']),
      }),
      z.object({
        op: z.literal('remove_action'),
        from: z.string(),
        event_type: z.string(),
      }),
      z.object({ op: z.literal('remove_stage'), name: z.string() }),
      z.object({
        op: z.literal('rename_action'),
        from: z.string(),
        event_type: z.string(),
        words: z.string(),
      }),
    ]),
  ),
});

export type Proposal = z.infer<typeof proposalSchema>;

export interface CompileInput {
  /** The active schema row's `schema_json`. */
  schema: unknown;
  storedLanes: { main: string[]; side: string[] } | null;
  proposal: unknown;
  confirmDeletes: boolean;
  confirmEventRename: boolean;
  /** Used only to fill the preview projection. */
  schemaId: string;
  name: string;
  version: number;
}

export interface CompiledProposal {
  ok: true;
  schema_json: WorkflowSchema;
  lanes: { main: string[]; side: string[] };
  projection: StageProjection;
  warnings: string[];
}

export interface RefusedProposal {
  ok: false;
  errors: string[];
  /** Present when the only thing standing in the way is a confirm flag. */
  preview?: StageProjection;
  schema_json?: WorkflowSchema;
  lanes?: { main: string[]; side: string[] };
}

export type CompileResult = CompiledProposal | RefusedProposal;

interface Note {
  kind: 'error' | 'confirm';
  message: string;
}

export function compileProposal(input: CompileInput): CompileResult {
  const sentence = conditionIsSentence(input.proposal);
  if (sentence) {
    return { ok: false, errors: ['A condition is rows, not a sentence.'] };
  }
  const parsed = proposalSchema.safeParse(input.proposal);
  if (!parsed.success) {
    return { ok: false, errors: parsed.error.issues.map((issue) => issue.message) };
  }

  let schema: WorkflowSchema;
  try {
    schema = parseWorkflowSchema(structuredClone(input.schema));
  } catch (err) {
    return { ok: false, errors: [err instanceof Error ? err.message : String(err)] };
  }

  const initial = lanesFor(schema, input.storedLanes);
  const lanes = {
    main: [...initial.lanes.main],
    side: [...initial.lanes.side],
  };
  const notes: Note[] = [];

  for (const op of parsed.data.ops) {
    const note = applyOp(schema, lanes, op, input);
    if (note) notes.push(note);
  }

  const startError = checkStart(schema);
  if (startError) notes.push({ kind: 'error', message: startError });
  for (const name of stageLabels(schema)) {
    const slaError = checkSla(schema, name);
    if (slaError) notes.push({ kind: 'error', message: slaError });
  }

  const hard = notes.filter((note) => note.kind === 'error');
  const placed = lanesFor(schema, lanes);
  if (hard.length > 0) {
    return { ok: false, errors: notes.map((note) => note.message) };
  }

  const projection = projectWorkflow({
    id: input.schemaId,
    name: input.name,
    version: input.version,
    schema,
    storedLanes: placed.lanes,
    inherited: false,
  });

  if (notes.length > 0) {
    return {
      ok: false,
      errors: notes.map((note) => note.message),
      preview: projection,
      schema_json: schema,
      lanes: placed.lanes,
    };
  }

  return {
    ok: true,
    schema_json: schema,
    lanes: placed.lanes,
    projection,
    warnings: projection.warnings,
  };
}

function conditionIsSentence(proposal: unknown): boolean {
  if (!proposal || typeof proposal !== 'object') return false;
  const ops = (proposal as { ops?: unknown }).ops;
  if (!Array.isArray(ops)) return false;
  return ops.some((op) => {
    if (!op || typeof op !== 'object') return false;
    const condition = (op as { condition?: unknown }).condition;
    return typeof condition === 'string';
  });
}

function applyOp(
  schema: WorkflowSchema,
  lanes: { main: string[]; side: string[] },
  op: Proposal['ops'][number],
  flags: { confirmDeletes: boolean; confirmEventRename: boolean },
): Note | null {
  switch (op.op) {
    case 'add_stage':
      return addStage(schema, lanes, op.name, op.lane ?? 'side');
    case 'add_action':
      return addAction(schema, op);
    case 'set_condition':
      return setCondition(schema, op.from, op.event_type, op.condition);
    case 'set_steps':
      return setSteps(schema, op.from, op.event_type, op.steps);
    case 'set_sla':
      return setSla(schema, op.stage, op.sla);
    case 'set_start':
      return setStart(schema, op.stage);
    case 'set_lane':
      return setLane(schema, lanes, op.name, op.lane);
    case 'remove_action':
      return removeAction(schema, op.from, op.event_type, flags.confirmDeletes);
    case 'remove_stage':
      return removeStage(schema, lanes, op.name, flags.confirmDeletes);
    case 'rename_action':
      return renameAction(schema, op.from, op.event_type, op.words, flags.confirmEventRename);
    default:
      return { kind: 'error', message: 'Unknown change.' };
  }
}

function addStage(
  schema: WorkflowSchema,
  lanes: { main: string[]; side: string[] },
  name: string,
  lane: 'main' | 'side',
): Note | null {
  const error = freshStageName(name, stageLabels(schema));
  if (error) return { kind: 'error', message: error };
  const trimmed = name.trim();
  schema.states[trimmed] = { name: trimmed };
  lanes[lane].push(trimmed);
  return null;
}

function addAction(
  schema: WorkflowSchema,
  op: Extract<Proposal['ops'][number], { op: 'add_action' }>,
): Note | null {
  const fromError = requireStage(schema, op.from);
  if (fromError) return { kind: 'error', message: fromError };
  const toError = requireStage(schema, op.to);
  if (toError) return { kind: 'error', message: toError };
  const slug = slugifyEvent(op.words);
  if (!slug) return { kind: 'error', message: 'That action needs a name that can be stored.' };
  const eventType = disambiguateEvent(slug, takenEvents(schema, op.from));
  const compiled = compileCondition(op.condition ?? null);
  if (!compiled.ok) return { kind: 'error', message: compiled.error };
  const steps = normalizeSteps(op.steps ?? []);
  if (!steps.ok) return { kind: 'error', message: steps.error };
  const transition: WorkflowTransition = { from: op.from, to: op.to, event_type: eventType };
  if (compiled.guard !== undefined) transition.guard = compiled.guard;
  if (steps.actions.length > 0) transition.actions = steps.actions;
  schema.transitions.push(transition);
  return null;
}

function setCondition(
  schema: WorkflowSchema,
  from: string,
  eventType: string,
  condition: { combinator: Combinator; rows: ConditionRow[] } | null,
): Note | null {
  const transition = findTransition(schema, from, eventType);
  if (!transition) return { kind: 'error', message: `No action ${eventType} on ${from}.` };
  const current = actionView(transition).condition;
  if (current && !current.representable) {
    return {
      kind: 'error',
      message: `${from} / ${eventType} has a condition the list cannot draw. Leave it as it is.`,
    };
  }
  const compiled = compileCondition(condition);
  if (!compiled.ok) return { kind: 'error', message: compiled.error };
  if (compiled.guard === undefined) delete transition.guard;
  else transition.guard = compiled.guard;
  return null;
}

function setSteps(
  schema: WorkflowSchema,
  from: string,
  eventType: string,
  steps: { action_type: string; payload_template?: Record<string, unknown> }[],
): Note | null {
  const transition = findTransition(schema, from, eventType);
  if (!transition) return { kind: 'error', message: `No action ${eventType} on ${from}.` };
  const normalized = normalizeSteps(steps);
  if (!normalized.ok) return { kind: 'error', message: normalized.error };
  if (normalized.actions.length === 0) delete transition.actions;
  else transition.actions = normalized.actions;
  return null;
}

function setSla(
  schema: WorkflowSchema,
  stage: string,
  sla: { threshold_secs: number; actions: { action_type: string; payload_template?: Record<string, unknown> }[] } | null,
): Note | null {
  const error = requireStage(schema, stage);
  if (error) return { kind: 'error', message: error };
  const state = schema.states[stage];
  if (!state) return { kind: 'error', message: `No stage named ${stage}.` };
  if (sla === null) {
    delete state.sla;
    return null;
  }
  for (const action of sla.actions) {
    if (!SLA_ACTION_TYPES.includes(action.action_type as (typeof SLA_ACTION_TYPES)[number])) {
      return { kind: 'error', message: `${action.action_type} cannot run on a time limit.` };
    }
  }
  state.sla = {
    threshold_secs: sla.threshold_secs,
    actions: sla.actions.map((action) => ({
      action_type: action.action_type,
      payload_template: action.payload_template ?? {},
    })),
  };
  return null;
}

function setStart(schema: WorkflowSchema, stage: string): Note | null {
  const error = requireStage(schema, stage);
  if (error) return { kind: 'error', message: error };
  schema.initial_state = stage;
  return null;
}

function setLane(
  schema: WorkflowSchema,
  lanes: { main: string[]; side: string[] },
  name: string,
  lane: 'main' | 'side',
): Note | null {
  const error = requireStage(schema, name);
  if (error) return { kind: 'error', message: error };
  lanes.main = lanes.main.filter((label) => label !== name);
  lanes.side = lanes.side.filter((label) => label !== name);
  lanes[lane].push(name);
  return null;
}

function removeAction(
  schema: WorkflowSchema,
  from: string,
  eventType: string,
  confirm: boolean,
): Note | null {
  const index = schema.transitions.findIndex(
    (transition) => transition.from === from && transition.event_type === eventType,
  );
  const transition = schema.transitions[index];
  if (!transition) return { kind: 'error', message: `No action ${eventType} on ${from}.` };
  schema.transitions.splice(index, 1);
  const message = `Remove ${wordsForEvent(eventType)} (${eventType}) from ${from} to ${transition.to}. Confirm with confirm_deletes.`;
  return confirm ? null : { kind: 'confirm', message };
}

function removeStage(
  schema: WorkflowSchema,
  lanes: { main: string[]; side: string[] },
  name: string,
  confirm: boolean,
): Note | null {
  const error = requireStage(schema, name);
  if (error) return { kind: 'error', message: error };
  const gone = schema.transitions.filter(
    (transition) => transition.from === name || transition.to === name,
  );
  schema.transitions = schema.transitions.filter(
    (transition) => transition.from !== name && transition.to !== name,
  );
  delete schema.states[name];
  lanes.main = lanes.main.filter((label) => label !== name);
  lanes.side = lanes.side.filter((label) => label !== name);
  const actions = gone
    .map((transition) => `${wordsForEvent(transition.event_type)} from ${transition.from} to ${transition.to}`)
    .join('; ');
  const message = actions
    ? `Remove stage ${name}. This also removes: ${actions}. Confirm with confirm_deletes.`
    : `Remove stage ${name}. Confirm with confirm_deletes.`;
  return confirm ? null : { kind: 'confirm', message };
}

function renameAction(
  schema: WorkflowSchema,
  from: string,
  eventType: string,
  words: string,
  confirm: boolean,
): Note | null {
  const transition = findTransition(schema, from, eventType);
  if (!transition) return { kind: 'error', message: `No action ${eventType} on ${from}.` };
  const slug = slugifyEvent(words);
  if (!slug) return { kind: 'error', message: 'That action needs a name that can be stored.' };
  if (slug === eventType) return null;
  const taken = takenEvents(schema, from);
  taken.delete(eventType);
  const next = disambiguateEvent(slug, taken);
  transition.event_type = next;
  const message = `Rename ${eventType} on ${from} to ${next}. Confirm with confirm_event_rename.`;
  return confirm ? null : { kind: 'confirm', message };
}

function compileCondition(
  condition: { combinator: Combinator; rows: ConditionRow[] } | null,
): { ok: true; guard: unknown | undefined } | { ok: false; error: string } {
  if (condition === null) return { ok: true, guard: undefined };
  if (condition.rows.length === 0) {
    return { ok: false, error: 'A condition needs at least one row.' };
  }
  for (const row of condition.rows) {
    if (isRuleRefRow(row)) {
      if (row.name.trim() === '') return { ok: false, error: 'A condition row needs a rule name.' };
      continue;
    }
    if (row.field.trim() === '') return { ok: false, error: 'A condition row needs a field.' };
  }
  const logic = rowsToJsonLogic(condition.combinator, condition.rows);
  if (!logic) return { ok: false, error: 'A condition needs at least one row.' };
  const back = jsonLogicToRows(logic);
  if (!back.representable) return { ok: false, error: 'That condition cannot be stored as rows.' };
  return { ok: true, guard: logic };
}

function normalizeSteps(
  steps: { action_type: string; payload_template?: Record<string, unknown> }[],
): { ok: true; actions: ActionDef[] } | { ok: false; error: string } {
  const actions: ActionDef[] = [];
  for (const step of steps) {
    if (!FOLLOW_UP_TYPES.includes(step.action_type)) {
      return { ok: false, error: `${step.action_type} is not a follow-up step.` };
    }
    actions.push({
      action_type: step.action_type,
      payload_template: step.payload_template ?? {},
    });
  }
  return { ok: true, actions };
}

function findTransition(
  schema: WorkflowSchema,
  from: string,
  eventType: string,
): WorkflowTransition | undefined {
  return schema.transitions.find(
    (transition) => transition.from === from && transition.event_type === eventType,
  );
}

function takenEvents(schema: WorkflowSchema, from: string): Set<string> {
  return new Set(
    schema.transitions
      .filter((transition) => transition.from === from)
      .map((transition) => transition.event_type),
  );
}

function requireStage(schema: WorkflowSchema, name: string): string | null {
  if (!stageLabels(schema).includes(name)) return `No stage named ${name}.`;
  return null;
}

function freshStageName(name: string, existing: readonly string[]): string | null {
  const trimmed = name.trim();
  if (trimmed.length === 0) return 'A stage needs a name.';
  if (trimmed.length > STAGE_NAME_MAX) return 'Stage names can be at most 60 characters.';
  if (trimmed.toLowerCase() === 'cancelled') {
    return 'Cancelled is not a stage. Stop a job with the administrative override.';
  }
  if (trimmed === 'SYS_ORPHANED') return 'SYS_ORPHANED is reserved.';
  if (existing.some((label) => label.toLowerCase() === trimmed.toLowerCase())) {
    return `A stage named ${trimmed} already exists.`;
  }
  return null;
}

function checkStart(schema: WorkflowSchema): string | null {
  if (!schema.initial_state || !stageLabels(schema).includes(schema.initial_state)) {
    return 'The start stage is missing. Set another start.';
  }
  return null;
}

function checkSla(schema: WorkflowSchema, name: string): string | null {
  const state = schema.states[name];
  if (!state || state.sla == null) return null;
  const leaves = schema.transitions.some(
    (transition) => transition.from === name && transition.to !== name,
  );
  if (!leaves) return `${name} has a time limit and no action that leaves it.`;
  return null;
}
