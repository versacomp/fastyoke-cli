// Fix-its: a mechanical repair for a lint finding, as steps of the pattern
// engine. A fix is `automatic` when there is exactly one sensible repair and
// it needs no decision (add `pii` to an `email` field); otherwise it lists
// its options (which currency a money field is) or, with no options, says
// what the author has to decide. `complete` applies every automatic fix
// until none is left, one at a time with a fresh lint in between, and hands
// back the ones that need a choice.
//
// Like the patterns, fixes are deterministic: the same source gives the same
// fixes and `complete` the same bytes.

import { lint } from '../index.js';
import type { Finding, LintProfile } from '../types.js';
import { CURRENCY_CHOICES } from '../snippets.js';
import {
  columnsOf,
  pageFor,
  readModel,
  runSteps,
  type ApplyPatternResult,
  type EntityModel,
  type PatternDiagnostic,
  type PatternStep,
  type SourceModel,
} from './engine.js';
import { humanize, nounForms, nounWords, snake } from './names.js';

/** One way to repair a finding. */
export interface FixOption {
  label: string;
  steps: PatternStep[];
}

/** The repair of one lint finding. */
export interface Fix {
  rule: string;
  severity: Finding['severity'];
  message: string;
  subject?: { kind: string; id: string };
  /** One option, safe to apply without asking. */
  automatic: boolean;
  /** The repairs to choose from; empty when the author has to decide by hand. */
  options: FixOption[];
  /** What to do by hand, when there is no option. */
  hint?: string;
}

/** A fix `complete` applied. */
export interface AppliedFix {
  rule: string;
  subject?: { kind: string; id: string };
  label: string;
}

/** The result of `complete`. */
export type CompleteResult =
  | { ok: true; source: string; applied: AppliedFix[]; remaining: Fix[] }
  | { ok: false; diagnostics: PatternDiagnostic[] };

const edit = (op: Extract<PatternStep, { kind: 'edit' }>['op']): PatternStep => ({
  kind: 'edit',
  op,
});

/** `Entity:Name` → `[Entity, Name]`; `Entity.key` likewise. */
function split(id: string, sep: string): [string, string] {
  const at = id.indexOf(sep);
  return at < 0 ? [id, ''] : [id.slice(0, at), id.slice(at + 1)];
}

function pascal(name: string): string {
  return nounWords(name)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('');
}

/** A field line with `insert` placed before a trailing `//` comment, if any. */
function appendToLine(line: string, insert: string): string {
  const m = /^(.*?)(\s+\/\/.*)?$/.exec(line);
  return `${(m?.[1] ?? line).trimEnd()}${insert}${m?.[2] ?? ''}`;
}

/** States with no outgoing transition. */
function sinks(e: EntityModel): string[] {
  return e.states.filter((s) => !e.transitions.some((t) => t.from.includes(s) && t.to !== s));
}

/** The first displayable fields of an entity as a list block and a detail section. */
function pageBlocks(e: EntityModel): { list?: string; section?: string } {
  const columns = columnsOf(e.fields, e.types, 4);
  return {
    list:
      columns.length > 0
        ? `list ${e.name} columns [${columns.join(', ')}] size 25 search on`
        : undefined,
    section:
      e.fields.length > 0
        ? `section "Details" { ${e.fields.map((f) => `field ${f}`).join('  ')} }`
        : undefined,
  };
}

// ── seed values ──────────────────────────────────────────────────────

const ANCHOR = Date.UTC(2026, 0, 1);

function isoDay(offset: number): string {
  return new Date(ANCHOR + offset * 86_400_000).toISOString().slice(0, 10);
}

/**
 * A value for field `key` of `e` in lane `n` (1-based), from the field's
 * type alone: no clock, no randomness. `undefined` when there is no safe
 * value (a reference with nothing seeded to point at, a file, json).
 */
function seedValue(model: SourceModel, e: EntityModel, key: string, n: number): string | undefined {
  const line = e.lines.get(key) ?? '';
  switch (e.types.get(key)) {
    case 'text':
    case 'longtext': {
      if (/\bpii\b/.test(line) && /email/.test(key)) return `"person${n}@example.com"`;
      if (/\bpii\b/.test(line) && /phone/.test(key)) return `"555-01${String(n).padStart(2, '0')}"`;
      // The first text field names the record; any other says which field it is.
      const first = e.fields.find((f) => ['text', 'longtext'].includes(e.types.get(f) ?? ''));
      return `"${key === first ? humanize(e.name) : humanize(key)} ${n}"`;
    }
    case 'number':
      return String(n);
    case 'money':
      return String(n * 100);
    case 'boolean':
      return n % 2 === 1 ? 'true' : 'false';
    case 'date':
      return `"${isoDay(n)}"`;
    case 'datetime':
      return `"${isoDay(n)}T09:00:00Z"`;
    case 'enum': {
      const values = (
        /\benum\s+([^\n]*?)(?=\s+(?:required|pii|hidden|label|help|validate)\b|$)/.exec(
          line,
        )?.[1] ?? ''
      )
        .split(',')
        .map((v) => v.trim())
        .filter((v) => v !== '');
      return values.length > 0 ? `"${values[(n - 1) % values.length]}"` : undefined;
    }
    case 'ref': {
      const target = /\bref\s+([\w`]+)/.exec(line)?.[1] ?? '';
      const keys = model.seedKeys.get(target) ?? [];
      return keys.length > 0 ? keys[(n - 1) % keys.length] : undefined;
    }
    default:
      return undefined;
  }
}

/**
 * A seed row for record `n` (1-based) of `e`, placed on `state` when given.
 * With `all`, every field that has a safe value is filled; otherwise the
 * required ones and the first text field. The key is `<entity>_<state>` (or
 * `<entity>_<n>`), suffixed until it is not in `taken`, which gains it.
 * `undefined` when a required field has no safe value.
 */
export function seedRow(
  model: SourceModel,
  e: EntityModel,
  n: number,
  state: string | undefined,
  taken: Set<string>,
  all = false,
): string | undefined {
  const firstText = e.fields.find((f) => ['text', 'longtext'].includes(e.types.get(f) ?? ''));
  const required = (f: string) => /\brequired\b/.test(e.lines.get(f) ?? '');
  const wanted = all ? e.fields : e.fields.filter((f) => f === firstText || required(f));
  const values: string[] = [];
  for (const key of wanted) {
    const v = seedValue(model, e, key, n);
    if (v === undefined) {
      if (required(key)) return undefined;
      continue;
    }
    values.push(`${key}: ${v}`);
  }
  const base = `${snake(e.name)}_${state ? snake(state) : String(n)}`;
  let key = base;
  for (let i = 2; taken.has(key); i += 1) key = `${base}_${i}`;
  taken.add(key);
  return `${e.name} ${key} { ${values.join(', ')} }${state ? ` state ${state}` : ''}`;
}

/** Every seed key the source declares. */
export function takenKeys(model: SourceModel): Set<string> {
  return new Set([...model.seedKeys.values()].flat());
}

// ── the fixers ───────────────────────────────────────────────────────

type Fixer = (
  model: SourceModel,
  finding: Finding,
) => Omit<Fix, 'rule' | 'severity' | 'message' | 'subject'> | null;

/** The retry key `fsm/idempotency-omitted` suggests. */
const RETRY_KEY = ['job', 'event', 'client_key'] as const;

const one = (label: string, steps: PatternStep[]) => ({
  automatic: true,
  options: [{ label, steps }],
});

const FIXERS: Readonly<Record<string, Fixer>> = {
  'fsm/non-pascal-state': (model, f) => {
    const [entity, state] = split(f.subject?.id ?? '', ':');
    const e = model.entities.get(entity);
    const to = pascal(state);
    if (!e || !to || e.states.includes(to)) return null;
    return one(`Rename \`${state}\` to \`${to}\``, [
      edit({ op: 'rename_state', board: entity, from: state, to }),
    ]);
  },

  'fsm/no-terminal': (model, f) => {
    const e = model.entities.get(f.subject?.id ?? '');
    if (!e) return null;
    const candidates = sinks(e).filter((s) => s !== e.initial);
    const options = (
      candidates.length > 0 ? candidates : e.states.filter((s) => s !== e.initial)
    ).map((state) => ({
      label: `Make \`${state}\` terminal`,
      steps: [edit({ op: 'set_terminal', board: e.name, state, terminal: true })],
    }));
    // One state with no way out is the end of the workflow; more is a decision.
    return { automatic: candidates.length === 1, options };
  },

  'fsm/dead-end-state': (model, f) => {
    const [entity, state] = split(f.subject?.id ?? '', ':');
    const e = model.entities.get(entity);
    if (!e || !e.initial) return null;
    const events = new Set(e.transitions.map((t) => t.event));
    let event = `return_to_${snake(e.initial)}`;
    for (let i = 2; events.has(event); i += 1) event = `return_to_${snake(e.initial)}_${i}`;
    return {
      automatic: false,
      options: [
        {
          label: `Make \`${state}\` terminal`,
          steps: [edit({ op: 'set_terminal', board: entity, state, terminal: true })],
        },
        {
          label: `Send \`${state}\` back to \`${e.initial}\` (\`${event}\`)`,
          steps: [
            edit({ op: 'add_transition', board: entity, event, from: [state], to: e.initial }),
          ],
        },
      ],
    };
  },

  // The rule names one key, the one most retries need: the same job, event
  // and client key fire once. A workflow that wants another writes it.
  'fsm/idempotency-omitted': (model, f) => {
    const board = f.subject?.id ?? '';
    if (!model.entities.has(board)) return null;
    return one(`Name the retry key \`${RETRY_KEY.join(', ')}\``, [
      edit({ op: 'set_idempotency', board, parts: [...RETRY_KEY] }),
    ]);
  },

  'fsm/unbounded-self-loop': () => ({
    automatic: false,
    options: [],
    hint: 'Give the self-loop a guard that stops it (`when retry_count < 3`, with the count kept by whatever fires it), or fire it only on a schedule.',
  }),

  'page/detail-template-in-nav': (model, f) => {
    const slug = f.subject?.id ?? '';
    if (!model.nav) return null;
    return one(`Take \`${slug}\` out of the nav`, [
      edit({ op: 'set_nav', slugs: model.nav.filter((s) => s !== slug) }),
    ]);
  },

  'page/entity-without-page': (model, f) => {
    const e = model.entities.get(f.subject?.id ?? '');
    if (!e) return null;
    const { list, section } = pageBlocks(e);
    if (!list || !section) return null;
    const forms = nounForms(e.name);
    const listSlug = forms.pluralSlug;
    const detailSlug = `${forms.slug}-detail`;
    const steps: PatternStep[] = [];
    if (!pageFor(model, e.name, 'list')) {
      if (model.pages.has(listSlug)) return null;
      steps.push(
        edit({ op: 'add_page', slug: listSlug, kind: 'list', title: forms.plural, entity: e.name }),
        edit({ op: 'add_block', page: listSlug, line: list }),
      );
      if (model.nav) steps.push(edit({ op: 'set_nav', slugs: [...model.nav, listSlug] }));
    }
    if (!pageFor(model, e.name, 'detail')) {
      if (model.pages.has(detailSlug)) return null;
      steps.push(
        edit({
          op: 'add_page',
          slug: detailSlug,
          kind: 'detail',
          title: forms.singular,
          entity: e.name,
        }),
        edit({ op: 'add_block', page: detailSlug, line: section }),
      );
    }
    return steps.length > 0 ? one(`Add pages for \`${e.name}\``, steps) : null;
  },

  'page/empty-page': (model, f) => {
    const page = model.pages.get(f.subject?.id ?? '');
    const e = page?.entity ? model.entities.get(page.entity) : undefined;
    if (!page || !e) return null;
    const line =
      page.kind === 'list'
        ? pageBlocks(e).list
        : page.kind === 'detail'
          ? pageBlocks(e).section
          : undefined;
    return line
      ? one(`Add a starter block to \`${page.slug}\``, [
          edit({ op: 'add_block', page: page.slug, line }),
        ])
      : null;
  },

  'query/unbounded-select': (model, f) => {
    const name = f.subject?.id ?? '';
    const text = model.queryText.get(name);
    // A raw `dal { … }` statement is left to its author.
    if (!text || /=\s*dal\s*\{/.test(text)) return null;
    // Clause order is `… sort … limit … offset …`.
    const limited = /\boffset\b/.test(text)
      ? text.replace(/\s+offset\b/, ' limit 50 offset')
      : appendToLine(text, ' limit 50');
    return one(`Limit \`${name}\` to 50 rows`, [
      { kind: 'replace-item', item: 'query', name, text: limited },
    ]);
  },

  'entity/pii-unmarked': (model, f) => {
    const [entity, key] = split(f.subject?.id ?? '', '.');
    const line = model.entities.get(entity)?.lines.get(key);
    if (!line) return null;
    return one(`Mark \`${entity}.${key}\` as personal data`, [
      {
        kind: 'replace-item',
        item: 'field',
        name: key,
        parent: entity,
        text: appendToLine(line, ' pii'),
      },
    ]);
  },

  'entity/money-as-number': (model, f) => {
    const [entity, key] = split(f.subject?.id ?? '', '.');
    const line = model.entities.get(entity)?.lines.get(key);
    if (!line || !/:\s*number\b/.test(line)) return null;
    return {
      automatic: false,
      options: CURRENCY_CHOICES.map((ccy) => ({
        label: `Type \`${entity}.${key}\` as money ${ccy}`,
        steps: [
          {
            kind: 'replace-item' as const,
            item: 'field' as const,
            name: key,
            parent: entity,
            text: line.replace(/:\s*number\b/, `: money ${ccy}`),
          },
        ],
      })),
    };
  },

  'seed/empty-lane': (model, f) => {
    const [entity, state] = split(f.subject?.id ?? '', ':');
    const e = model.entities.get(entity);
    const row = e
      ? seedRow(model, e, e.states.indexOf(state) + 1, state, takenKeys(model))
      : undefined;
    if (!e || !row) return null;
    const fix = one(`Seed \`${entity}\` in \`${state}\``, [
      { kind: 'seed-rows', seedClass: 'demo', rows: [row] },
    ]);
    // A state with no way out is a dead end still to be decided (terminal,
    // or sent back); seeding it would presume the answer.
    return sinks(e).includes(state) ? { ...fix, automatic: false } : fix;
  },
};

/** The rules a fix exists for, in the order `complete` applies them. */
export const FIXABLE_RULES: readonly string[] = [
  'fsm/non-pascal-state',
  'fsm/no-terminal',
  'fsm/dead-end-state',
  'fsm/idempotency-omitted',
  'fsm/unbounded-self-loop',
  'page/detail-template-in-nav',
  'page/entity-without-page',
  'page/empty-page',
  'query/unbounded-select',
  'entity/pii-unmarked',
  'entity/money-as-number',
  'seed/empty-lane',
];

/**
 * Every finding of `source` under `profile` that has a fix, in the order
 * `complete` would apply them. `source` must compile (a source that does not
 * compile has no findings, only a report).
 */
export function fixesFor(source: string, profile: LintProfile = 'draft'): Fix[] {
  const result = lint(source, profile);
  if (!result.ok) return [];
  const model = readModel(source);
  const fixes: Fix[] = [];
  const findings = [...result.findings].sort(
    (a, b) => FIXABLE_RULES.indexOf(a.rule) - FIXABLE_RULES.indexOf(b.rule),
  );
  for (const finding of findings) {
    const fixer = FIXERS[finding.rule];
    if (!fixer) continue;
    const fix = fixer(model, finding);
    if (!fix) continue;
    fixes.push({
      rule: finding.rule,
      severity: finding.severity,
      message: finding.message,
      subject: finding.subject,
      ...fix,
    });
  }
  return fixes;
}

/** Apply option `option` (default the first) of `fix` to `source`. */
export function applyFix(source: string, fix: Fix, option = 0): ApplyPatternResult {
  const chosen = fix.options[option];
  if (!chosen) {
    return {
      ok: false,
      diagnostics: [
        { code: 'template/no-fix', message: fix.hint ?? `no option ${option} for ${fix.rule}` },
      ],
    };
  }
  return runSteps(source, chosen.steps);
}

const key = (f: { rule: string; subject?: { kind: string; id: string } }) =>
  `${f.rule}|${f.subject?.kind ?? ''}|${f.subject?.id ?? ''}`;

/**
 * Apply every automatic fix until none is left: one at a time, re-linting
 * in between, since one fix can settle another's finding (a state made
 * terminal needs no seeded lane). A fix that fails to apply, or whose
 * finding survives it, is not tried again, so the loop always ends. The
 * fixes that need a choice come back in `remaining`.
 */
export function complete(source: string, profile: LintProfile = 'draft'): CompleteResult {
  const first = lint(source, profile);
  if (!first.ok) {
    return {
      ok: false,
      diagnostics: [
        {
          code: 'template/source-invalid',
          message: 'the source does not compile; fix it before completing it',
        },
      ],
    };
  }
  let current = source;
  const applied: AppliedFix[] = [];
  const tried = new Set<string>();
  for (;;) {
    const next = fixesFor(current, profile).find((f) => f.automatic && !tried.has(key(f)));
    if (!next) break;
    tried.add(key(next));
    const result = applyFix(current, next);
    if (!result.ok) continue;
    current = result.source;
    applied.push({ rule: next.rule, subject: next.subject, label: next.options[0]?.label ?? '' });
  }
  return {
    ok: true,
    source: current,
    applied,
    remaining: fixesFor(current, profile).filter((f) => !f.automatic),
  };
}
