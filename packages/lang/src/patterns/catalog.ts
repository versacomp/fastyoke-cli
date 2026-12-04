// The pattern catalogue: each entry adds a set of linked declarations that
// Yoke apps otherwise write by hand, shaped so the result is lint-clean.
// See docs/superpowers/specs/2026-09-24-yoke-templates-snippets-brainstorm.md
// §4.3 for the full list and the app patterns each one captures.

import type { EditOp } from '../types.js';
import {
  TRANSITION_LINE,
  columnsOf,
  fail,
  fieldKey,
  fieldType,
  pageFor,
  type EntityModel,
  type Params,
  type PatternDef,
  type PatternStep,
  type SourceModel,
} from './engine.js';
import { seedRow, takenKeys } from './fixes.js';
import { eventFor, humanize, nounForms, snake, type NounForms } from './names.js';

const op = (o: EditOp): PatternStep => ({ kind: 'edit', op: o });

const str = (params: Params, name: string): string | undefined => {
  const v = params[name];
  return typeof v === 'string' ? v : undefined;
};
const strs = (params: Params, name: string): string[] => {
  const v = params[name];
  return Array.isArray(v) ? v : [];
};
const bool = (params: Params, name: string): boolean => params[name] === true;

function entityOf(model: SourceModel, params: Params, name: string): EntityModel {
  const e = model.entities.get(str(params, name) ?? '');
  if (!e) return fail('not-found', `no entity \`${str(params, name) ?? ''}\``, name);
  return e;
}

function formsOf(params: Params, noun: string, plural: string): NounForms {
  try {
    return nounForms(str(params, noun) ?? '', str(params, plural));
  } catch (err) {
    return fail('bad-param', err instanceof Error ? err.message : String(err), noun);
  }
}

function requireFreeEntity(model: SourceModel, name: string, param: string): void {
  if (model.entities.has(name)) fail('name-collision', `entity \`${name}\` already exists`, param);
}

function requireFreePage(model: SourceModel, slug: string, param: string): void {
  if (model.pages.has(slug)) fail('name-collision', `page \`${slug}\` already exists`, param);
}

/** `section "Details" { field a  field b }` over `fields`. */
function sectionLine(fields: readonly string[]): string {
  return `section "Details" { ${fields.map((f) => `field ${f}`).join('  ')} }`;
}

/** `[a, b]`. */
const bracket = (items: readonly string[]) => `[${items.join(', ')}]`;

/** The keys and types of field lines. */
function lineTypes(lines: readonly string[]): { keys: string[]; types: Map<string, string> } {
  const keys = lines.map(fieldKey);
  return { keys, types: new Map(lines.map((l) => [fieldKey(l), fieldType(l)])) };
}

// ── record-crud ──────────────────────────────────────────────────────

const recordCrud: PatternDef = {
  id: 'record-crud',
  title: 'Record with list and detail pages',
  summary:
    'A new entity with its fields, a searchable list page, a detail template with a Details section, and a nav entry.',
  params: [
    {
      name: 'noun',
      kind: 'noun',
      label: 'What you track',
      required: true,
      help: 'e.g. "work order"',
    },
    {
      name: 'plural',
      kind: 'text',
      label: 'Plural',
      help: 'Only when the default plural is wrong',
    },
    {
      name: 'fields',
      kind: 'field-lines',
      label: 'Fields',
      default: ['name: text required label "Name"'],
    },
    { name: 'nav', kind: 'bool', label: 'Add the list page to the nav', default: true },
    {
      name: 'name',
      kind: 'entity-name',
      label: 'Entity name',
      help: 'Only to keep an existing name (e.g. `opportunity` for a "deal")',
    },
  ],
  expand(model, params) {
    const forms = formsOf(params, 'noun', 'plural');
    const f = { ...forms, entity: str(params, 'name') ?? forms.entity };
    const lines = strs(params, 'fields');
    const detail = `${f.slug}-detail`;
    requireFreeEntity(model, f.entity, 'noun');
    requireFreePage(model, f.pluralSlug, 'noun');
    requireFreePage(model, detail, 'noun');
    const { keys, types } = lineTypes(lines);
    const columns = columnsOf(keys, types, 4);
    const steps: PatternStep[] = [
      op({ op: 'add_entity', name: f.entity }),
      op({ op: 'set_aliases', entity: f.entity, singular: f.singular, plural: f.plural }),
      ...lines.map((line) => op({ op: 'add_field', entity: f.entity, line })),
      op({ op: 'add_page', slug: f.pluralSlug, kind: 'list', title: f.plural, entity: f.entity }),
    ];
    if (columns.length > 0) {
      steps.push(
        op({
          op: 'add_block',
          page: f.pluralSlug,
          line: `list ${f.entity} columns ${bracket(columns)} size 25 search on`,
        }),
      );
    }
    steps.push(
      op({ op: 'add_page', slug: detail, kind: 'detail', title: f.singular, entity: f.entity }),
    );
    if (keys.length > 0) steps.push(op({ op: 'add_block', page: detail, line: sectionLine(keys) }));
    if (bool(params, 'nav'))
      steps.push(op({ op: 'set_nav', slugs: [...(model.nav ?? []), f.pluralSlug] }));
    return steps;
  },
};

// ── lifecycle ────────────────────────────────────────────────────────

/** Transition lines as edges, each state checked against the workflow's. */
function explicitEdges(
  lines: readonly string[],
  states: readonly string[],
): { event: string; from: string[]; to: string; requires: string[] }[] {
  const seen = new Set<string>();
  return lines.map((line) => {
    const m = TRANSITION_LINE.exec(line);
    if (!m) return fail('bad-param', `\`${line}\` is not a transition line`, 'transitions');
    const event = m[1] ?? '';
    if (seen.has(event)) {
      fail(
        'bad-param',
        `event \`${event}\` is declared twice; list its sources on one line`,
        'transitions',
      );
    }
    seen.add(event);
    const from = (m[2] ?? '').split(',').map((x) => x.trim());
    const to = m[3] ?? '';
    for (const s of [...from, to]) {
      if (!states.includes(s))
        fail('bad-param', `\`${s}\` in \`${event}\` is not one of the states`, 'transitions');
    }
    const requires = (m[4] ?? '')
      .split(',')
      .map((x) => x.trim())
      .filter((x) => x !== '');
    return { event, from, to, requires };
  });
}

/** The transitions of a lifecycle: a chain through the working states, then an edge into each terminal. */
export function lifecycleEdges(
  states: readonly string[],
  terminal: readonly string[],
): { event: string; from: string; to: string }[] {
  const working = states.filter((s) => !terminal.includes(s));
  const pairs: [string, string][] = [];
  for (let i = 0; i + 1 < working.length; i += 1)
    pairs.push([working[i] ?? '', working[i + 1] ?? '']);
  const last = working[working.length - 1] ?? '';
  for (const t of states.filter((s) => terminal.includes(s))) pairs.push([last, t]);
  const used = new Set<string>();
  return pairs.map(([from, to]) => {
    let event = eventFor(to);
    if (used.has(event)) event = `advance_to_${snake(to)}`;
    for (let n = 2; used.has(event); n += 1) event = `advance_to_${snake(to)}_${n}`;
    used.add(event);
    return { event, from, to };
  });
}

const lifecycle: PatternDef = {
  id: 'lifecycle',
  title: 'Workflow',
  summary:
    'A workflow on an entity: its states, a transition into each, a board on its list page, and the workflow panel with an action per event on its detail page.',
  params: [
    { name: 'entity', kind: 'entity', label: 'Entity', required: true },
    {
      name: 'states',
      kind: 'states',
      label: 'States, in order',
      required: true,
      help: 'The first is the initial state, e.g. Draft, Submitted, Approved, Rejected',
    },
    {
      name: 'transitions',
      kind: 'transition-lines',
      label: 'Transitions',
      help: 'Only to draw the graph yourself, one per line: `lose: Proposal, Negotiation -> Lost`',
    },
    {
      name: 'terminal',
      kind: 'states',
      label: 'Terminal states',
      help: 'Defaults to the last state',
    },
    { name: 'board', kind: 'bool', label: 'Add a board to the list page', default: true },
    {
      name: 'actions',
      kind: 'bool',
      label: 'Add an action per event to the detail page',
      default: true,
    },
  ],
  expand(model, params) {
    const e = entityOf(model, params, 'entity');
    if (e.ledger || e.rollup)
      fail(
        'not-applicable',
        `\`${e.name}\` is a ${e.ledger ? 'ledger' : 'rollup'}; it has no workflow`,
        'entity',
      );
    if (e.hasWorkflow) fail('already-applied', `\`${e.name}\` already has a workflow`, 'entity');
    const states = strs(params, 'states');
    if (states.length < 2) fail('bad-param', 'a workflow needs at least two states', 'states');
    const terminal =
      params.terminal === undefined ? [states[states.length - 1] ?? ''] : strs(params, 'terminal');
    for (const t of terminal) {
      if (!states.includes(t))
        fail('bad-param', `terminal state \`${t}\` is not one of the states`, 'terminal');
    }
    const initial = states[0] ?? '';
    if (terminal.includes(initial))
      fail('bad-param', `the initial state \`${initial}\` cannot be terminal`, 'terminal');
    const edges =
      params.transitions === undefined
        ? lifecycleEdges(states, terminal).map((t) => ({
            ...t,
            from: [t.from],
            requires: [] as string[],
          }))
        : explicitEdges(strs(params, 'transitions'), states);

    const steps: PatternStep[] = [
      op({ op: 'add_workflow', entity: e.name, initial }),
      ...states.slice(1).map((name) => op({ op: 'add_state', board: e.name, name })),
      ...terminal.map((state) => op({ op: 'set_terminal', board: e.name, state, terminal: true })),
      ...edges.map((t) =>
        op({ op: 'add_transition', board: e.name, event: t.event, from: t.from, to: t.to }),
      ),
      ...edges
        .filter((t) => t.requires.length > 0)
        .map((t) =>
          op({
            op: 'set_guard',
            board: e.name,
            event: t.event,
            guard: { kind: 'requires', fields: t.requires },
          }),
        ),
    ];
    const summary = columnsOf(e.fields, e.types, 3);
    const list = pageFor(model, e.name, 'list');
    if (list && bool(params, 'board')) {
      const line =
        summary.length > 0
          ? `board ${e.name} summary ${bracket(summary)} hide terminal`
          : `board ${e.name} hide terminal`;
      steps.push(op({ op: 'add_block', page: list.slug, line }));
    }
    const detail = pageFor(model, e.name, 'detail');
    if (detail) {
      steps.push(op({ op: 'add_block', page: detail.slug, line: 'jobs label "Workflow"' }));
      if (bool(params, 'actions')) {
        const noun = (e.label ?? humanize(e.name)).toLowerCase();
        for (const t of edges) {
          const label = humanize(t.event);
          // "Resolve this ticket?" reads well for a verb from the table; an
          // `advance_to_<state>` event asks where the record goes instead.
          const question = t.event.startsWith('advance_to_')
            ? `Move this ${noun} to ${humanize(t.to).toLowerCase()}?`
            : `${label} this ${noun}?`;
          const confirm = terminal.includes(t.to) ? ` confirm "${question}"` : '';
          steps.push(
            op({
              op: 'add_block',
              page: detail.slug,
              line: `action "${label}" event ${t.event}${confirm}`,
            }),
          );
        }
      }
    }
    return steps;
  },
};

// ── assignment ───────────────────────────────────────────────────────

/** The fields of a transition's `requires` guard; `null` when it has another kind of guard. */
function requiredFields(head: string): string[] | null {
  const after = head.slice(head.indexOf('->') + 2);
  if (/\b(?:when|guard)\b/.test(after)) return null;
  const m = /\brequires\s+(.*)$/.exec(after);
  return m
    ? (m[1] ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s !== '')
    : [];
}

const assignment: PatternDef = {
  id: 'assignment',
  title: 'Assignment',
  summary:
    'An owner on an entity: a nullable reference to the assignee, an optional requirement that it is set before an event, and a "Assigned to me" list.',
  params: [
    { name: 'entity', kind: 'entity', label: 'Entity', required: true },
    { name: 'field', kind: 'field-name', label: 'Field', default: 'owner' },
    { name: 'assignee', kind: 'entity-name', label: 'Assigned to', default: 'User' },
    {
      name: 'event',
      kind: 'event',
      of: 'entity',
      label: 'Require an owner before',
      help: 'An event of the entity',
    },
    { name: 'mine', kind: 'bool', label: 'Add an "Assigned to me" list', default: true },
  ],
  expand(model, params) {
    const e = entityOf(model, params, 'entity');
    const field = str(params, 'field') ?? 'owner';
    const assignee = str(params, 'assignee') ?? 'User';
    if (e.fields.includes(field))
      fail('name-collision', `\`${e.name}\` already has a field \`${field}\``, 'field');
    const steps: PatternStep[] = [
      op({
        op: 'add_field',
        entity: e.name,
        line: `${field}: ref ${assignee} on delete nullify label "${humanize(field)}"`,
      }),
    ];
    const event = str(params, 'event');
    if (event) {
      const declarations = e.transitions.filter((t) => t.event === event);
      const fields = new Set<string>();
      for (const t of declarations) {
        const existing = requiredFields(t.head);
        if (existing === null) {
          fail(
            'guard-conflict',
            `\`${event}\` already has a \`when\` or \`guard\`; add \`${field}\` to it by hand`,
            'event',
          );
        }
        existing.forEach((f) => fields.add(f));
      }
      fields.add(field);
      steps.push(
        op({
          op: 'set_guard',
          board: e.name,
          event,
          guard: { kind: 'requires', fields: [...fields] },
        }),
      );
    }
    if (bool(params, 'mine')) {
      const query = `my_${nounForms(e.name).pluralField}`;
      if (model.queries.has(query))
        fail('name-collision', `query \`${query}\` already exists`, 'mine');
      const columns = columnsOf(e.fields, e.types, 3);
      if (columns.length > 0) {
        steps.push(
          op({
            op: 'add_query',
            source: `query ${query}(who: text) = select ${columns.join(', ')} from ${e.name} where ${field} == who sort ${columns[0] ?? ''} asc limit 50`,
          }),
        );
        const list = pageFor(model, e.name, 'list');
        if (list) {
          steps.push(
            op({
              op: 'add_block',
              page: list.slug,
              line: `list from ${query}(who: me) columns ${bracket(columns)} label "Assigned to me"`,
            }),
          );
        }
      }
    }
    return steps;
  },
};

// ── line-items ───────────────────────────────────────────────────────

const lineItems: PatternDef = {
  id: 'line-items',
  title: 'Line items',
  summary:
    'Child records that belong to a parent: the child entity with a cascading reference, its detail template, and a related list (with an optional total) on the parent.',
  params: [
    { name: 'parent', kind: 'entity', label: 'Parent entity', required: true },
    { name: 'noun', kind: 'noun', label: 'Child record', required: true, help: 'e.g. "line item"' },
    {
      name: 'plural',
      kind: 'text',
      label: 'Plural',
      help: 'Only when the default plural is wrong',
    },
    {
      name: 'fields',
      kind: 'field-lines',
      label: 'Fields',
      default: [
        'description: text required label "Description"',
        'quantity: number validate quantity >= 0 "Quantity cannot be negative."',
      ],
    },
    {
      name: 'sum',
      kind: 'field-name',
      label: 'Total of',
      help: 'A number or money field of the child',
    },
  ],
  expand(model, params) {
    const parent = entityOf(model, params, 'parent');
    const f = formsOf(params, 'noun', 'plural');
    const lines = strs(params, 'fields');
    const detail = `${f.slug}-detail`;
    requireFreeEntity(model, f.entity, 'noun');
    requireFreePage(model, detail, 'noun');
    const key = nounForms(parent.name).field;
    const { keys, types } = lineTypes(lines);
    if (keys.includes(key))
      fail(
        'name-collision',
        `\`${key}\` is the reference to the parent; drop it from the fields`,
        'fields',
      );
    const sum = str(params, 'sum');
    if (sum && !['number', 'money'].includes(types.get(sum) ?? '')) {
      fail('bad-param', `\`${sum}\` is not a number or money field of the child`, 'sum');
    }
    const columns = columnsOf(keys, types, 4);
    const steps: PatternStep[] = [
      op({ op: 'add_entity', name: f.entity, after: parent.name }),
      op({ op: 'set_aliases', entity: f.entity, singular: f.singular, plural: f.plural }),
      op({
        op: 'add_field',
        entity: f.entity,
        line: `${key}: ref ${parent.name} on delete cascade label "${humanize(parent.name)}"`,
      }),
      ...lines.map((line) => op({ op: 'add_field', entity: f.entity, line })),
      op({ op: 'add_page', slug: detail, kind: 'detail', title: f.singular, entity: f.entity }),
      op({ op: 'add_block', page: detail, line: sectionLine([key, ...keys]) }),
    ];
    const related =
      `related ${f.entity} where ${key} = this columns ${bracket(columns)}` +
      `${sum ? ` sum ${sum}` : ''} label "${f.plural}" empty "No ${f.plural.toLowerCase()} yet."`;
    const parentDetail = pageFor(model, parent.name, 'detail');
    if (parentDetail) {
      steps.push(op({ op: 'add_block', page: parentDetail.slug, line: related }));
    } else {
      const slug = `${nounForms(parent.name).slug}-detail`;
      requireFreePage(model, slug, 'parent');
      steps.push(
        op({
          op: 'add_page',
          slug,
          kind: 'detail',
          title: humanize(parent.name),
          entity: parent.name,
        }),
        op({ op: 'add_block', page: slug, line: related }),
      );
    }
    return steps;
  },
};

// ── audit-trail ──────────────────────────────────────────────────────

const auditTrail: PatternDef = {
  id: 'audit-trail',
  title: 'Audit trail',
  summary:
    "An append-only ledger of an entity's transitions: who fired which event, appended inside each transition, and a History list on its detail page.",
  params: [
    { name: 'entity', kind: 'entity', label: 'Entity', required: true },
    {
      name: 'ledger',
      kind: 'entity-name',
      label: 'Ledger entity',
      help: "Defaults to the entity's name followed by Audit",
    },
    {
      name: 'events',
      kind: 'events',
      of: 'entity',
      label: 'Events to record',
      help: 'Defaults to every event',
    },
  ],
  expand(model, params) {
    const e = entityOf(model, params, 'entity');
    if (!e.hasWorkflow || e.transitions.length === 0) {
      fail(
        'not-applicable',
        `\`${e.name}\` has no transitions to record; add a workflow first`,
        'entity',
      );
    }
    const ledger = str(params, 'ledger') ?? `${e.name}Audit`;
    if (model.entities.has(ledger))
      fail('already-applied', `entity \`${ledger}\` already exists`, 'ledger');
    const events =
      params.events === undefined
        ? [...new Set(e.transitions.map((t) => t.event))]
        : strs(params, 'events');
    const i = model.indent;
    const label = humanize(e.name);
    const steps: PatternStep[] = [
      {
        kind: 'insert-after-entity',
        entity: e.name,
        text: [
          `entity ${ledger} "${label} audit entry" plural "${label} audit entries" ledger {`,
          `${i}record: ref ${e.name} on delete restrict label "${label}"`,
          `${i}event: text required label "Event"`,
          `${i}actor: text label "By"`,
          '}',
        ].join('\n'),
      },
      ...events.map((event) =>
        op({
          op: 'add_effect',
          board: e.name,
          event,
          line: `do append ${ledger} { record: this, event: "${event}", actor: me }`,
        }),
      ),
    ];
    const detail = pageFor(model, e.name, 'detail');
    if (detail) {
      steps.push(
        op({
          op: 'add_block',
          page: detail.slug,
          line: `related ${ledger} where record = this columns [event, actor] label "History" empty "No history yet."`,
        }),
      );
    }
    return steps;
  },
};

// ── seed-lanes ───────────────────────────────────────────────────────

const seedLanes: PatternDef = {
  id: 'seed-lanes',
  title: 'Demo rows',
  summary:
    'Demo rows for an entity: one on each state of its workflow, so every lane of its board shows a record, or a few plain rows when it has no workflow. Values come from the field types; references point at rows already seeded.',
  params: [
    { name: 'entity', kind: 'entity', label: 'Entity', required: true },
    { name: 'count', kind: 'text', label: 'Rows, without a workflow', default: '3' },
  ],
  expand(model, params) {
    const e = entityOf(model, params, 'entity');
    if (e.ledger || e.rollup) {
      fail(
        'not-applicable',
        `\`${e.name}\` is a ${e.ledger ? 'ledger' : 'rollup'}; its rows are written by transitions`,
        'entity',
      );
    }
    if ((model.seedKeys.get(e.name) ?? []).length > 0) {
      fail('already-applied', `\`${e.name}\` already has seed rows`, 'entity');
    }
    const count = Number(str(params, 'count') ?? '3');
    if (!Number.isInteger(count) || count < 1 || count > 50)
      fail('bad-param', '`count` is a whole number from 1 to 50', 'count');
    const taken = takenKeys(model);
    const rows =
      e.states.length > 0
        ? e.states.map((state, i) => seedRow(model, e, i + 1, state, taken, true))
        : Array.from({ length: count }, (_, i) => seedRow(model, e, i + 1, undefined, taken, true));
    if (rows.some((r) => r === undefined)) {
      fail(
        'not-applicable',
        `a required field of \`${e.name}\` has no value to seed (a reference to an entity with no rows yet?)`,
        'entity',
      );
    }
    // Demo rows go to `seed demo` by name: the first seed may be `starter`,
    // which uninstall keeps.
    return [{ kind: 'seed-rows', seedClass: 'demo', rows: rows.map((r) => r ?? '') }];
  },
};

// ── approval ─────────────────────────────────────────────────────────

const approval: PatternDef = {
  id: 'approval',
  title: 'Approval',
  summary:
    'A sign-off workflow on an entity: Draft → Submitted → Approved or Rejected, an approver required before approving, and (by default) a way to revise a rejected one and submit it again.',
  params: [
    { name: 'entity', kind: 'entity', label: 'Entity', required: true },
    { name: 'approver', kind: 'field-name', label: 'Approver field', default: 'approver' },
    { name: 'rework', kind: 'bool', label: 'A rejected one can be revised', default: true },
  ],
  expand(model, params) {
    const e = entityOf(model, params, 'entity');
    const field = str(params, 'approver') ?? 'approver';
    if (e.fields.includes(field))
      fail('name-collision', `\`${e.name}\` already has a field \`${field}\``, 'approver');
    const steps = lifecycle.expand(model, {
      entity: e.name,
      states: ['Draft', 'Submitted', 'Approved', 'Rejected'],
      terminal: ['Approved', 'Rejected'],
      board: true,
      actions: true,
    });
    steps.push(
      op({
        op: 'add_field',
        entity: e.name,
        line: `${field}: ref User on delete nullify label "${humanize(field)}"`,
      }),
      op({
        op: 'set_guard',
        board: e.name,
        event: 'approve',
        guard: { kind: 'requires', fields: [field] },
      }),
    );
    if (bool(params, 'rework')) {
      steps.push(
        op({ op: 'set_terminal', board: e.name, state: 'Rejected', terminal: false }),
        op({
          op: 'add_transition',
          board: e.name,
          event: 'revise',
          from: ['Rejected'],
          to: 'Draft',
        }),
      );
      const detail = pageFor(model, e.name, 'detail');
      if (detail)
        steps.push(
          op({ op: 'add_block', page: detail.slug, line: 'action "Revise" event revise' }),
        );
    }
    return steps;
  },
};

// ── ledger-balance ───────────────────────────────────────────────────

/** A transition's source-to-target line on an entity, or a refusal naming the event. */
function eventOf(e: EntityModel, params: Params, name: string): string {
  const event = str(params, name) ?? '';
  if (!e.transitions.some((t) => t.event === event))
    fail('not-found', `\`${e.name}\` has no event \`${event}\``, name);
  return event;
}

const ledgerBalance: PatternDef = {
  id: 'ledger-balance',
  title: 'Ledger and balance',
  summary:
    'An append-only ledger of amounts against an entity (payments against an invoice), a row appended inside an event, a related list with the total on its detail page, and optionally a rollup of the balance.',
  params: [
    { name: 'entity', kind: 'entity', label: 'Entity', required: true },
    { name: 'event', kind: 'event', of: 'entity', label: 'Append a row when', required: true },
    { name: 'noun', kind: 'noun', label: 'Ledger row', default: 'payment' },
    {
      name: 'from',
      kind: 'field-name',
      label: 'Amount from',
      help: 'A number or money field of the entity; defaults to its first money field',
    },
    {
      name: 'currency',
      kind: 'text',
      label: 'Currency',
      help: 'Taken from the amount field when it is money',
    },
    { name: 'rollup', kind: 'bool', label: 'Add a balance rollup', default: false },
  ],
  expand(model, params) {
    const e = entityOf(model, params, 'entity');
    const event = eventOf(e, params, 'event');
    const f = formsOf(params, 'noun', 'plural');
    requireFreeEntity(model, f.entity, 'noun');
    const from = str(params, 'from') ?? e.fields.find((k) => e.types.get(k) === 'money');
    if (!from)
      fail('bad-param', `\`${e.name}\` has no money field; name the amount with \`from\``, 'from');
    if (!['number', 'money'].includes(e.types.get(from) ?? '')) {
      fail('bad-param', `\`${from}\` is not a number or money field of \`${e.name}\``, 'from');
    }
    const currency =
      str(params, 'currency') ?? /\bmoney\s+([A-Z]{3})\b/.exec(e.lines.get(from) ?? '')?.[1];
    if (!currency || !/^[A-Z]{3}$/.test(currency)) {
      fail(
        'bad-param',
        'a ledger of amounts needs its currency (an ISO code such as USD)',
        'currency',
      );
    }
    const key = nounForms(e.name).field;
    const i = model.indent;
    const steps: PatternStep[] = [
      {
        kind: 'insert-after-entity',
        entity: e.name,
        text: [
          `entity ${f.entity} "${f.singular}" plural "${f.plural}" ledger {`,
          `${i}${key}: ref ${e.name} on delete restrict label "${humanize(e.name)}"`,
          `${i}amount: money ${currency} required label "Amount"`,
          '}',
        ].join('\n'),
      },
      op({
        op: 'add_effect',
        board: e.name,
        event,
        line: `do append ${f.entity} { ${key}: this, amount: ${from} }`,
      }),
    ];
    let detail = pageFor(model, e.name, 'detail')?.slug;
    if (!detail) {
      detail = `${nounForms(e.name).slug}-detail`;
      requireFreePage(model, detail, 'entity');
      steps.push(
        op({
          op: 'add_page',
          slug: detail,
          kind: 'detail',
          title: humanize(e.name),
          entity: e.name,
        }),
      );
    }
    steps.push(
      op({
        op: 'add_block',
        page: detail,
        line: `related ${f.entity} where ${key} = this columns [amount] sum amount label "${f.plural}" empty "No ${f.plural.toLowerCase()} yet."`,
      }),
    );
    if (bool(params, 'rollup')) {
      const rollup = `${e.name}Balance`;
      requireFreeEntity(model, rollup, 'rollup');
      steps.push(
        {
          kind: 'insert-after-entity',
          entity: f.entity,
          text: `entity ${rollup} rollup over ${f.entity} sum amount by ${key}`,
        },
        op({ op: 'add_effect', board: e.name, event, line: `do recompute ${rollup}` }),
        op({
          op: 'add_block',
          page: detail,
          line: `related ${rollup} where ${key} = this label "Balance"`,
        }),
      );
    }
    return steps;
  },
};

// ── evidence-gate ────────────────────────────────────────────────────

const evidenceGate: PatternDef = {
  id: 'evidence-gate',
  title: 'Evidence before an event',
  summary:
    'Records that must exist before an event can fire (a receipt before paying, a photo before closing): the child entity, its related list, and a guard counting them.',
  params: [
    { name: 'entity', kind: 'entity', label: 'Entity', required: true },
    { name: 'event', kind: 'event', of: 'entity', label: 'Before', required: true },
    { name: 'noun', kind: 'noun', label: 'Evidence', default: 'evidence' },
    {
      name: 'fields',
      kind: 'field-lines',
      label: 'Fields',
      default: ['note: text required label "Note"', 'attachment: file label "Attachment"'],
    },
    { name: 'min', kind: 'text', label: 'At least', default: '1' },
  ],
  expand(model, params) {
    const e = entityOf(model, params, 'entity');
    const event = eventOf(e, params, 'event');
    const min = Number(str(params, 'min') ?? '1');
    if (!Number.isInteger(min) || min < 1)
      fail('bad-param', '`min` is a whole number of at least 1', 'min');
    for (const t of e.transitions.filter((x) => x.event === event)) {
      if (/->[^]*\b(?:requires|when|guard)\b/.test(t.head)) {
        fail(
          'guard-conflict',
          `\`${event}\` already has a guard; add the count to it by hand`,
          'event',
        );
      }
    }
    const f = formsOf(params, 'noun', 'plural');
    const steps = lineItems.expand(model, {
      parent: e.name,
      noun: str(params, 'noun') ?? 'evidence',
      plural: str(params, 'plural'),
      fields: strs(params, 'fields'),
    });
    const key = nounForms(e.name).field;
    steps.push(
      op({
        op: 'set_guard',
        board: e.name,
        event,
        guard: { kind: 'when', expr: `count(${f.entity} where ${key} == this) >= ${min}` },
      }),
    );
    return steps;
  },
};

// ── conversion ───────────────────────────────────────────────────────

const conversion: PatternDef = {
  id: 'conversion',
  title: 'Conversion',
  summary:
    'An event that creates a record of another entity from this one (a lead becomes a deal), inside the same transaction, and stamps when it happened.',
  params: [
    { name: 'entity', kind: 'entity', label: 'Convert', required: true },
    { name: 'event', kind: 'event', of: 'entity', label: 'On', required: true },
    { name: 'target', kind: 'entity', label: 'Into', required: true },
    { name: 'stamp', kind: 'bool', label: 'Record when it converted', default: true },
  ],
  expand(model, params) {
    const e = entityOf(model, params, 'entity');
    const event = eventOf(e, params, 'event');
    const target = entityOf(model, params, 'target');
    if (target.name === e.name)
      fail('bad-param', 'a record converts into another entity', 'target');
    const spawn = `do spawn ${target.name} from this`;
    if (e.transitions.some((t) => t.event === event && t.text.includes(spawn))) {
      fail('already-applied', `\`${event}\` already spawns a \`${target.name}\``, 'event');
    }
    const steps: PatternStep[] = [op({ op: 'add_effect', board: e.name, event, line: spawn })];
    if (bool(params, 'stamp')) {
      if (!e.fields.includes('converted_at')) {
        steps.push(
          op({ op: 'add_field', entity: e.name, line: 'converted_at: datetime label "Converted"' }),
        );
      }
      steps.push(
        op({
          op: 'add_effect',
          board: e.name,
          event,
          line: `do update ${e.name} set converted_at = now where id == this.id`,
        }),
      );
    }
    return steps;
  },
};

// ── aging ────────────────────────────────────────────────────────────

const aging: PatternDef = {
  id: 'aging',
  title: 'Due dates and overdue',
  summary:
    'A due date on an entity, an overdue query, and an Overdue count with the overdue list on its list page.',
  params: [
    { name: 'entity', kind: 'entity', label: 'Entity', required: true },
    { name: 'field', kind: 'field-name', label: 'Due date field', default: 'due' },
  ],
  expand(model, params) {
    const e = entityOf(model, params, 'entity');
    const field = str(params, 'field') ?? 'due';
    const steps: PatternStep[] = [];
    if (e.fields.includes(field)) {
      if (!['date', 'datetime'].includes(e.types.get(field) ?? '')) {
        fail('bad-param', `\`${field}\` is not a date field of \`${e.name}\``, 'field');
      }
    } else {
      steps.push(
        op({ op: 'add_field', entity: e.name, line: `${field}: date label "${humanize(field)}"` }),
      );
    }
    const query = `overdue_${nounForms(e.name).pluralField}`;
    if (model.queries.has(query))
      fail('already-applied', `query \`${query}\` already exists`, 'entity');
    const columns = [
      ...columnsOf(
        e.fields.filter((k) => k !== field),
        e.types,
        2,
      ),
      field,
    ];
    steps.push(
      op({
        op: 'add_query',
        source: `query ${query} = select ${columns.join(', ')} from ${e.name} where ${field} < today sort ${field} asc limit 50`,
      }),
    );
    const list = pageFor(model, e.name, 'list');
    if (list) {
      steps.push(
        op({
          op: 'add_block',
          page: list.slug,
          line: `stat "Overdue" = count(${e.name} where ${field} < today)`,
        }),
        op({
          op: 'add_block',
          page: list.slug,
          line: `list from ${query}() columns ${bracket(columns)} label "Overdue"`,
        }),
      );
    }
    return steps;
  },
};

// ── dashboard ────────────────────────────────────────────────────────

const dashboard: PatternDef = {
  id: 'dashboard',
  title: 'Dashboard',
  summary:
    'A landing page with a count of each entity and the board of each workflow, first in the nav and set as home.',
  params: [
    {
      name: 'entities',
      kind: 'entities',
      label: 'Entities',
      help: 'Defaults to every record entity',
    },
    { name: 'slug', kind: 'field-name', label: 'Page', default: 'dashboard' },
  ],
  expand(model, params) {
    const slug = (str(params, 'slug') ?? 'dashboard').replace(/_/g, '-');
    requireFreePage(model, slug, 'slug');
    const chosen =
      params.entities === undefined
        ? [...model.entities.values()].filter((e) => !e.ledger && !e.rollup)
        : strs(params, 'entities').map((n) => model.entities.get(n) as EntityModel);
    if (chosen.length === 0)
      fail('not-applicable', 'there is no entity to put on a dashboard', 'entities');
    const steps: PatternStep[] = [
      op({ op: 'add_page', slug, kind: 'list', title: humanize(slug) }),
    ];
    for (const e of chosen) {
      steps.push(
        op({
          op: 'add_block',
          page: slug,
          line: `stat "${e.pluralLabel ?? nounForms(e.name).plural}" = count(${e.name})`,
        }),
      );
    }
    for (const e of chosen.filter((x) => x.hasWorkflow)) {
      const summary = columnsOf(e.fields, e.types, 3);
      steps.push(
        op({
          op: 'add_block',
          page: slug,
          line:
            summary.length > 0
              ? `board ${e.name} summary ${bracket(summary)} hide terminal`
              : `board ${e.name} hide terminal`,
        }),
      );
    }
    steps.push(
      op({ op: 'set_nav', slugs: [slug, ...(model.nav ?? []).filter((s) => s !== slug)] }),
      {
        kind: 'set-home',
        page: slug,
      },
    );
    return steps;
  },
};

// ── reference-data ───────────────────────────────────────────────────

const referenceData: PatternDef = {
  id: 'reference-data',
  title: 'Reference data',
  summary:
    'A lookup list (categories, regions, product lines) seeded as starter rows that a tenant keeps, with a page to maintain it and, optionally, a reference to it from another entity.',
  params: [
    {
      name: 'noun',
      kind: 'noun',
      label: 'What the list holds',
      required: true,
      help: 'e.g. "category"',
    },
    {
      name: 'plural',
      kind: 'text',
      label: 'Plural',
      help: 'Only when the default plural is wrong',
    },
    {
      name: 'values',
      kind: 'values',
      label: 'Values',
      required: true,
      help: 'e.g. Hardware, Software, Services',
    },
    {
      name: 'entity',
      kind: 'entity',
      label: 'Referenced from',
      help: 'An entity that gains a reference to it',
    },
  ],
  expand(model, params) {
    const f = formsOf(params, 'noun', 'plural');
    requireFreeEntity(model, f.entity, 'noun');
    requireFreePage(model, f.pluralSlug, 'noun');
    const values = strs(params, 'values');
    const keys = new Set<string>();
    const rows = values.map((v, n) => {
      let key = `${f.field}_${snake(v) || String(n + 1)}`;
      for (let i = 2; keys.has(key); i += 1) key = `${f.field}_${snake(v) || String(n + 1)}_${i}`;
      keys.add(key);
      return `${f.entity} ${key} { name: "${v}" }`;
    });
    const steps: PatternStep[] = [
      op({ op: 'add_entity', name: f.entity }),
      op({ op: 'set_aliases', entity: f.entity, singular: f.singular, plural: f.plural }),
      op({ op: 'add_field', entity: f.entity, line: 'name: text required label "Name"' }),
      op({ op: 'add_page', slug: f.pluralSlug, kind: 'list', title: f.plural, entity: f.entity }),
      op({
        op: 'add_block',
        page: f.pluralSlug,
        line: `list ${f.entity} columns [name] size 50 search on`,
      }),
      { kind: 'seed-rows', seedClass: 'starter', rows },
    ];
    const target = str(params, 'entity');
    if (target) {
      const e = entityOf(model, params, 'entity');
      if (e.fields.includes(f.field))
        fail('name-collision', `\`${e.name}\` already has a field \`${f.field}\``, 'entity');
      steps.push(
        op({
          op: 'add_field',
          entity: e.name,
          line: `${f.field}: ref ${f.entity} on delete restrict label "${f.singular}"`,
        }),
      );
    }
    return steps;
  },
};

/** Every pattern, in catalogue order. */
export const PATTERNS: readonly PatternDef[] = [
  recordCrud,
  lifecycle,
  assignment,
  lineItems,
  auditTrail,
  seedLanes,
  approval,
  ledgerBalance,
  evidenceGate,
  conversion,
  aging,
  dashboard,
  referenceData,
];
