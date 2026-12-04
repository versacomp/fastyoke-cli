// A saved workflow printed as a tenant app: record-crud's entity and pages,
// the workflow as source, then the board and the per-event actions.
// This module does not call the lifecycle pattern, and it does not install.

import { wordsForEvent } from './names.js';
import { parseWorkflowSchema, type WorkflowSchema, type WorkflowTransition } from './schema.js';
import { nounForms, type NounForms } from '../patterns/names.js';

export interface WorkflowAppFinding {
  rule: string;
  message: string;
}

export interface WorkflowAppOptions {
  /** Display name inside `app … "…"`. */
  appName: string;
  /** The installed slug. A tenant slug is not rewritten to `fastyoke.<name>`. */
  slug: string;
  /** The noun the record is named from (`work order`, `WorkOrder`). */
  entityName: string;
  /** A board on the list page. Default on. */
  board?: boolean;
  /** One detail-page action per event. Default on. */
  actions?: boolean;
  /** Stages the author marked terminal. Default none. */
  terminal?: string[];
}

export type WorkflowAppResult =
  | { ok: true; source: string; entity: string; listSlug: string; detailSlug: string }
  | { ok: false; findings: WorkflowAppFinding[] };

const RESERVED = new Set([
  'and', 'app', 'asc', 'bridge', 'by', 'contribute', 'data', 'desc', 'do', 'else',
  'entity', 'false', 'from', 'guard', 'having', 'in', 'is', 'like', 'limit', 'me',
  'nav', 'not', 'null', 'offset', 'or', 'page', 'query', 'requires', 'rule', 'script',
  'seed', 'select', 'sort', 'this', 'true', 'use', 'view', 'when', 'where', 'workflow',
]);

const COMPARE = new Set(['==', '!=', '>', '>=', '<', '<=']);

function isObj(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object' && !Array.isArray(value);
}

function isIdent(name: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_-]*$/.test(name);
}

function ident(name: string): string {
  if (isIdent(name) && !RESERVED.has(name)) return name;
  return `\`${name}\``;
}

function quote(value: string): string {
  let out = '"';
  for (const char of value) {
    switch (char) {
      case '"':
        out += '\\"';
        break;
      case '\\':
        out += '\\\\';
        break;
      case '\n':
        out += '\\n';
        break;
      case '\r':
        out += '\\r';
        break;
      case '\t':
        out += '\\t';
        break;
      default:
        out += char.charCodeAt(0) < 32 ? `\\u{${char.charCodeAt(0).toString(16)}}` : char;
    }
  }
  return `${out}"`;
}

function key(name: string): string {
  return isIdent(name) ? name : quote(name);
}

function json(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'null';
  if (typeof value === 'string') return quote(value);
  if (Array.isArray(value)) return `[${value.map(json).join(', ')}]`;
  if (isObj(value)) {
    const parts = Object.entries(value).map(([k, v]) => `${key(k)}: ${json(v)}`);
    return parts.length === 0 ? '{}' : `{ ${parts.join(', ')} }`;
  }
  return 'null';
}

function indent(text: string): string {
  return text
    .split('\n')
    .map((line) => (line.length === 0 ? line : `  ${line}`))
    .join('\n');
}

function block(head: string, body: readonly string[]): string {
  if (body.length === 0) return `${head} {}`;
  return `${head} {\n${body.map(indent).join('\n')}\n}`;
}

function hasGuard(guard: unknown): boolean {
  if (guard == null) return false;
  return !(isObj(guard) && Object.keys(guard).length === 0);
}

function varPath(value: unknown): string | null {
  if (!isObj(value) || Object.keys(value).length !== 1 || !('var' in value)) return null;
  const name = value.var;
  if (typeof name !== 'string' || name.length === 0) return null;
  const segments = name.split('.');
  if (!segments.every((segment) => isIdent(segment))) return null;
  return segments.map(ident).join('.');
}

function litSource(value: unknown): string | null {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'string') return quote(value);
  return null;
}

function operand(value: unknown): string | null {
  return varPath(value) ?? litSource(value);
}

/** One `{"!!":[{"var":"field"}]}`. A single-field `and` and `{"!!":x}` are not this. */
function requiredField(value: unknown): string | null {
  if (!isObj(value) || Object.keys(value).length !== 1 || !('!!' in value)) return null;
  const args = value['!!'];
  if (!Array.isArray(args) || args.length !== 1) return null;
  return varPath(args[0]);
}

function requiresFields(guard: unknown): string[] | null {
  const one = requiredField(guard);
  if (one) return [one];
  if (!isObj(guard) || Object.keys(guard).length !== 1 || !Array.isArray(guard.and)) return null;
  if (guard.and.length < 2) return null;
  const fields: string[] = [];
  for (const item of guard.and) {
    const field = requiredField(item);
    if (!field) return null;
    fields.push(field);
  }
  return fields;
}

function comparisonExpr(guard: unknown): string | null {
  if (!isObj(guard) || Object.keys(guard).length !== 1) return null;
  const op = Object.keys(guard)[0];
  if (!op || !COMPARE.has(op)) return null;
  const args = guard[op];
  if (!Array.isArray(args) || args.length !== 2) return null;
  const left = operand(args[0]);
  const right = operand(args[1]);
  if (left == null || right == null) return null;
  if (args[1] === null && op === '==') return `${left} is null`;
  if (args[1] === null && op === '!=') return `${left} is not null`;
  return `${left} ${op} ${right}`;
}

function negatedField(guard: unknown): string | null {
  if (!isObj(guard) || Object.keys(guard).length !== 1 || !('!' in guard)) return null;
  const args = guard['!'];
  if (!Array.isArray(args) || args.length !== 1) return null;
  return varPath(args[0]);
}

/** A comparison, an and/or of comparisons, or `not field`. Anything else is a literal. */
function whenSource(guard: unknown): string | null {
  const negated = negatedField(guard);
  if (negated) return `not ${negated}`;
  const one = comparisonExpr(guard);
  if (one) return one;
  if (!isObj(guard) || Object.keys(guard).length !== 1) return null;
  const op = Object.keys(guard)[0];
  if (op !== 'and' && op !== 'or') return null;
  const args = guard[op];
  if (!Array.isArray(args) || args.length < 2) return null;
  const parts: string[] = [];
  for (const arg of args) {
    const part = comparisonExpr(arg);
    if (!part) return null;
    parts.push(part);
  }
  return parts.join(` ${op} `);
}

function guardClause(guard: unknown): string {
  const required = requiresFields(guard);
  if (required) return `requires ${required.map(ident).join(', ')}`;
  const when = whenSource(guard);
  if (when) return `when ${when}`;
  return `guard jsonlogic ${json(guard)}`;
}

function soleString(payload: Record<string, unknown>, name: string): string | null {
  const keys = Object.keys(payload);
  if (keys.length !== 1 || keys[0] !== name) return null;
  const value = payload[name];
  return typeof value === 'string' ? value : null;
}

function actionSugar(type: string, payload: Record<string, unknown>): string | null {
  if (type === 'WEBHOOK') {
    const url = soleString(payload, 'webhook');
    return url == null ? null : `do webhook ${quote(url)}`;
  }
  if (type === 'WASM_EXECUTE') {
    const script = soleString(payload, 'script');
    return script == null ? null : `do run script ${ident(script)}`;
  }
  if (type === 'ALGORITHM_EXECUTE') {
    const algorithm = soleString(payload, 'algorithm');
    return algorithm == null ? null : `do algorithm ${ident(algorithm)}`;
  }
  if (type === 'ROLLUP_RECOMPUTE') {
    const rollup = soleString(payload, 'rollup');
    return rollup == null ? null : `do recompute ${ident(rollup)}`;
  }
  if (type === 'BATCH_SPAWN') {
    const keys = Object.keys(payload).sort();
    if (keys.join(',') !== 'from,schema_id,schema_name') return null;
    if (payload.schema_id !== '') return null;
    if (typeof payload.schema_name !== 'string') return null;
    const entity = ident(payload.schema_name);
    if (payload.from === null) return `do spawn ${entity}`;
    if (payload.from === 'this') return `do spawn ${entity} from this`;
  }
  return null;
}

function isChoice(action: unknown): boolean {
  return isObj(action) && typeof action.action_type !== 'string' && 'condition' in action && Array.isArray(action.actions);
}

/** A `do` line, or null when the step has no source form. */
function actionLine(action: unknown): string | null {
  if (isChoice(action)) return null;
  if (!isObj(action)) return null;
  const keys = Object.keys(action);
  if (keys.length !== 2 || typeof action.action_type !== 'string' || !isObj(action.payload_template)) {
    return null;
  }
  const sugar = actionSugar(action.action_type, action.payload_template);
  if (sugar) return sugar;
  return `do raw ${json({ action_type: action.action_type, payload_template: action.payload_template })}`;
}

function duration(secs: number): string | null {
  if (!Number.isInteger(secs) || secs <= 0) return null;
  for (const [unit, size] of [
    ['d', 86_400],
    ['h', 3_600],
    ['m', 60],
  ] as const) {
    if (secs >= size && secs % size === 0) return `${secs / size}${unit}`;
  }
  return `${secs}s`;
}

function appToken(slug: string): string {
  // A bare name compiles to `fastyoke.<name>`. The author confirmed this slug,
  // so it is written in backticks and installed as itself.
  return `\`${slug}\``;
}

function stateNames(schema: WorkflowSchema): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  const add = (name: string) => {
    if (name.length === 0 || seen.has(name)) return;
    seen.add(name);
    names.push(name);
  };
  add(schema.initial_state);
  for (const [key, state] of Object.entries(schema.states)) add(state.name || key);
  return names;
}

function badName(name: string): boolean {
  return name.includes('`') || name.includes('\n') || name.includes('\r');
}

/**
 * Print `schema` as one app. A stage named Cancelled, an unguarded stay, or a
 * step with no source form is a finding and no source is returned.
 */
export function workflowApp(raw: unknown, options: WorkflowAppOptions): WorkflowAppResult {
  const findings: WorkflowAppFinding[] = [];
  let schema: WorkflowSchema;
  try {
    schema = parseWorkflowSchema(raw);
  } catch (err) {
    return {
      ok: false,
      findings: [
        {
          rule: 'workflow-app/schema',
          message: err instanceof Error ? err.message : 'This workflow is not a schema the stage list can read.',
        },
      ],
    };
  }

  const appName = options.appName.trim();
  const slug = options.slug.trim();
  if (appName.length === 0) {
    findings.push({ rule: 'workflow-app/app-name', message: 'Enter an app name.' });
  }
  if (
    slug.length === 0 ||
    badName(slug) ||
    slug.includes(' ') ||
    slug.includes('"') ||
    slug.startsWith('fastyoke.') ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
  ) {
    findings.push({
      rule: 'workflow-app/slug',
      message: 'Enter a slug of lowercase letters, digits, and single hyphens.',
    });
  }

  let forms: NounForms | null = null;
  try {
    forms = nounForms(options.entityName);
  } catch (err) {
    findings.push({
      rule: 'workflow-app/entity-name',
      message: err instanceof Error ? err.message : 'Enter a record name.',
    });
  }

  const names = stateNames(schema);
  for (const name of names) {
    if (name === 'Cancelled') {
      findings.push({
        rule: 'fsm/cancelled-state',
        message: 'Cancelled is reserved. Cancellation is an administrative override, not a stage.',
      });
    }
    if (badName(name)) {
      findings.push({ rule: 'workflow-app/stage-name', message: `${name} cannot be printed as a stage.` });
    }
  }

  const known = new Set(names);
  const terminal: string[] = [];
  for (const name of options.terminal ?? []) {
    if (!known.has(name)) {
      findings.push({ rule: 'workflow-app/terminal', message: `${name} is not a stage of this workflow.` });
      continue;
    }
    if (name === schema.initial_state) {
      findings.push({
        rule: 'workflow-app/terminal',
        message: `${name} is where work starts, so it cannot be a final stage.`,
      });
      continue;
    }
    if (!terminal.includes(name)) terminal.push(name);
  }

  const transitions = schema.transitions ?? [];
  for (const transition of transitions) {
    if (transition.from === transition.to && !hasGuard(transition.guard)) {
      findings.push({
        rule: 'fsm/unbounded-self-loop',
        message: `Add a condition on ${transition.event_type} from ${transition.from}. An unguarded stay keeps running.`,
      });
    }
    for (const end of [transition.from, transition.to]) {
      if (!known.has(end)) {
        findings.push({
          rule: 'workflow-app/unknown-stage',
          message: `${transition.event_type} mentions ${end}, which is not a stage.`,
        });
      }
    }
  }

  const printed: string[] = [];
  if (findings.length === 0) {
    for (const transition of transitions) {
      const line = printTransition(transition);
      if (!line) {
        findings.push({
          rule: 'workflow-app/unprintable-step',
          message: `${transition.event_type} from ${transition.from} has a step that cannot be printed. Nothing was dropped.`,
        });
        break;
      }
      printed.push(line);
    }
  }

  const decorations: string[] = [];
  if (findings.length === 0) {
    for (const name of names) {
      const state =
        schema.states[name] ?? Object.values(schema.states).find((entry) => entry.name === name);
      const line = state ? printDecoration(name, state, findings) : null;
      if (line) decorations.push(line);
    }
  }

  if (findings.length > 0 || !forms) return { ok: false, findings };

  const entity = forms.entity;
  const alias = forms.singular !== entity || forms.plural !== `${entity}s`
    ? ` ${quote(forms.singular)} plural ${quote(forms.plural)}`
    : '';
  const workflowBody: string[] = [`initial ${ident(schema.initial_state)}`, `states ${names.map(ident).join(', ')}`];
  if (terminal.length > 0) workflowBody.push(`terminal ${terminal.map(ident).join(', ')}`);
  const aliasLines = Object.entries(schema.ui_aliases ?? {})
    .filter(([state, label]) => known.has(state) && typeof label === 'string')
    .map(([state, label]) => `${ident(state)} ${quote(label)}`);
  if (aliasLines.length > 0) workflowBody.push(block('aliases', aliasLines));
  workflowBody.push(...decorations);
  if (printed.length > 0) workflowBody.push('', ...printed);

  const listBlocks = [`list ${ident(entity)} columns [name] size 25 search on`];
  if (options.board !== false) {
    listBlocks.push(`board ${ident(entity)} summary [name] hide terminal`);
  }
  const detailBlocks = ['section "Details" { field name }', 'jobs label "Workflow"'];
  if (options.actions !== false) {
    const seen = new Set<string>();
    const noun = forms.singular.toLowerCase();
    for (const transition of transitions) {
      if (seen.has(transition.event_type)) continue;
      seen.add(transition.event_type);
      const words = wordsForEvent(transition.event_type);
      const confirm = terminal.includes(transition.to) ? ` confirm ${quote(`${words} this ${noun}?`)}` : '';
      detailBlocks.push(`action ${quote(words)} event ${ident(transition.event_type)}${confirm}`);
    }
  }

  const source = [
    `app ${appToken(slug)} ${quote(appName)} {}`,
    '',
    block(`entity ${ident(entity)}${alias}`, [
      'name: text required label "Name"',
      '',
      block('workflow', workflowBody),
    ]),
    '',
    block(`page ${ident(forms.pluralSlug)} ${quote(forms.plural)} list ${ident(entity)}`, listBlocks),
    '',
    block(`page ${ident(`${forms.slug}-detail`)} ${quote(forms.singular)} detail ${ident(entity)}`, detailBlocks),
    '',
    `nav [${ident(forms.pluralSlug)}]`,
    '',
  ].join('\n');

  return {
    ok: true,
    source,
    entity,
    listSlug: forms.pluralSlug,
    detailSlug: `${forms.slug}-detail`,
  };
}

function printTransition(transition: WorkflowTransition): string | null {
  if (transition.event_type.length === 0 || badName(transition.event_type)) return null;
  let head = `${ident(transition.event_type)}: ${ident(transition.from)} -> ${ident(transition.to)}`;
  if (hasGuard(transition.guard)) head += ` ${guardClause(transition.guard)}`;
  if (transition.requires_signature === true) head += ' signature';
  const actions = transition.actions ?? [];
  if (actions.length === 0) return head;
  const lines: string[] = [];
  for (const action of actions) {
    const line = actionLine(action);
    if (!line) return null;
    lines.push(line);
  }
  return block(head, lines);
}

function printDecoration(
  name: string,
  state: { sla?: unknown; color?: unknown; [key: string]: unknown },
  findings: WorkflowAppFinding[],
): string | null {
  const parts: string[] = [];
  if (typeof state.color === 'string' && state.color.length > 0) {
    const hex = /^#[0-9A-Fa-f]{6}$/.test(state.color);
    parts.push(`color ${hex ? state.color : quote(state.color)}`);
  }
  let slaActions: string[] | null = null;
  if (state.sla != null) {
    if (!isObj(state.sla) || typeof state.sla.threshold_secs !== 'number') {
      findings.push({ rule: 'workflow-app/sla', message: `${name} has a time limit that cannot be printed.` });
      return null;
    }
    const printed = duration(state.sla.threshold_secs);
    if (!printed) {
      findings.push({ rule: 'workflow-app/sla', message: `${name} has a time limit that cannot be printed.` });
      return null;
    }
    parts.push(`sla ${printed}`);
    const actions = Array.isArray(state.sla.actions) ? state.sla.actions : [];
    if (actions.length > 0) {
      slaActions = [];
      for (const action of actions) {
        const line = actionLine(action);
        if (!line) {
          findings.push({
            rule: 'workflow-app/unprintable-step',
            message: `${name} has a time-limit step that cannot be printed. Nothing was dropped.`,
          });
          return null;
        }
        slaActions.push(line);
      }
    }
  }
  if (parts.length === 0) return null;
  const head = `state ${ident(name)} ${parts.join(' ')}`;
  return slaActions ? block(head, slaActions) : head;
}
