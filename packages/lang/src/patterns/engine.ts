// The pattern engine: a pattern is a pure function from a source's model and
// typed parameters to a list of steps, and the steps are the language's own
// formatting-preserving edit ops (plus one insert for a declaration shape no
// op creates). Applying a pattern runs those steps through `edit`, so every
// byte the pattern does not name stays as the author wrote it, and then
// compiles the result: a pattern either lands whole and compiling, or not at
// all, with a stable `template/*` code saying why.
//
// Nothing here reads a clock, draws a random number or calls out: the same
// source, pattern and parameters give the same bytes.

import { compile, edit, outline } from '../index.js';
import { OffsetMap } from '../spans.js';
import type { EditOp } from '../types.js';

// ── the source model ─────────────────────────────────────────────────

/** One transition declaration, as its head line reads. */
export interface TransitionModel {
  event: string;
  from: string[];
  to: string;
  /** The declaration's head line, e.g. `start: New -> Open requires owner`. */
  head: string;
  /** The whole declaration, including a `{ do … }` body. */
  text: string;
}

/** What a pattern needs to know about one entity. */
export interface EntityModel {
  name: string;
  /** Field keys in source order. */
  fields: string[];
  /** Each field's type word (`text`, `money`, `ref`, …). */
  types: Map<string, string>;
  /** Each field's whole declaration line, e.g. `email: text pii label "Email"`. */
  lines: Map<string, string>;
  ledger: boolean;
  rollup: boolean;
  /** The display labels (`entity Deal "Deal" plural "Deals"`), when the head gives them. */
  label?: string;
  pluralLabel?: string;
  hasWorkflow: boolean;
  states: string[];
  initial?: string;
  terminal: string[];
  transitions: TransitionModel[];
}

/** A page's slug, kind and subject entity. */
export interface PageModel {
  slug: string;
  kind: string;
  entity?: string;
}

/** The parts of a source a pattern reads, from the outline and the item heads. */
export interface SourceModel {
  entities: Map<string, EntityModel>;
  pages: Map<string, PageModel>;
  /** The `nav` list, or `null` when the source has none. */
  nav: string[] | null;
  queries: Set<string>;
  /** Each query's whole declaration. */
  queryText: Map<string, string>;
  /** Seed row keys by entity, in source order (`Account acme { … }` → `acme`). */
  seedKeys: Map<string, string[]>;
  /** The source's indent unit (two spaces unless the source says otherwise). */
  indent: string;
}

function list(text: string): string[] {
  return text
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '');
}

function parseTransition(head: string, text: string): TransitionModel | null {
  const m = /^\s*([\w`-]+)\s*:\s*([^>]*?)\s*->\s*([\w`]+)/.exec(head);
  if (!m) return null;
  return { event: m[1] ?? '', from: list(m[2] ?? ''), to: m[3] ?? '', head: head.trim(), text };
}

/** Read the model of a source that compiles. */
export function readModel(source: string): SourceModel {
  const map = new OffsetMap(source);
  const text = (span: { start: number; end: number }) => {
    const { from, to } = map.toRange(span);
    return source.slice(from, to);
  };
  const model: SourceModel = {
    entities: new Map(),
    pages: new Map(),
    nav: null,
    queries: new Set(),
    queryText: new Map(),
    seedKeys: new Map(),
    indent: /^( +|\t)\S/m.exec(source)?.[1] ?? '  ',
  };
  const entity = (name: string): EntityModel => {
    let e = model.entities.get(name);
    if (!e) {
      e = {
        name,
        fields: [],
        types: new Map(),
        lines: new Map(),
        ledger: false,
        rollup: false,
        hasWorkflow: false,
        states: [],
        terminal: [],
        transitions: [],
      };
      model.entities.set(name, e);
    }
    return e;
  };
  for (const item of outline(source).items) {
    const head = text(item.head);
    switch (item.kind) {
      case 'entity': {
        const e = entity(item.name);
        const plain = head.replace(/"(?:[^"\\]|\\.)*"/g, '""');
        e.ledger = /\bledger\b/.test(plain);
        e.rollup = /\brollup\b/.test(plain);
        const labels =
          /^\s*entity\s+[\w`]+\s+"((?:[^"\\]|\\.)*)"(?:\s+plural\s+"((?:[^"\\]|\\.)*)")?/.exec(
            head,
          );
        if (labels) {
          e.label = labels[1];
          e.pluralLabel = labels[2];
        }
        break;
      }
      case 'field': {
        if (!item.parent) break;
        const e = entity(item.parent);
        e.fields.push(item.name);
        const type = /^\s*[\w`]+\s*:\s*(\w+)/.exec(head)?.[1];
        if (type) e.types.set(item.name, type);
        e.lines.set(item.name, text(item.body).trim());
        break;
      }
      case 'workflow': {
        if (!item.parent) break;
        const e = entity(item.parent);
        e.hasWorkflow = true;
        const body = text(item.body);
        e.initial = /^\s*initial\s+([\w`]+)/m.exec(body)?.[1];
        e.terminal = list(/^\s*terminal\s+([^\n{]*)/m.exec(body)?.[1] ?? '');
        break;
      }
      case 'state':
        if (item.parent && !entity(item.parent).states.includes(item.name)) {
          entity(item.parent).states.push(item.name);
        }
        break;
      case 'transition': {
        if (!item.parent) break;
        const t = parseTransition(head, text(item.body));
        if (t) entity(item.parent).transitions.push(t);
        break;
      }
      case 'page': {
        const words = head
          .replace(/"(?:[^"\\]|\\.)*"/g, ' ')
          .split(/\s+/)
          .filter((w) => w !== '');
        const at = words.findIndex((w, i) => i >= 2 && ['list', 'detail', 'custom'].includes(w));
        const subject = at >= 0 ? words[at + 1] : undefined;
        model.pages.set(item.name, {
          slug: item.name,
          kind: at >= 0 ? (words[at] ?? '') : '',
          entity: subject && /^[A-Za-z_`]/.test(subject) ? subject : undefined,
        });
        break;
      }
      case 'nav':
        model.nav = list(/\[([^\]]*)\]/.exec(head)?.[1] ?? '');
        break;
      case 'seed':
        for (const m of text(item.body).matchAll(
          /^\s*([A-Za-z_][\w]*)\s+([A-Za-z_][\w-]*)\s*\{/gm,
        )) {
          const keys = model.seedKeys.get(m[1] ?? '') ?? [];
          keys.push(m[2] ?? '');
          model.seedKeys.set(m[1] ?? '', keys);
        }
        break;
      case 'query':
        model.queries.add(item.name);
        model.queryText.set(item.name, text(item.body).trim());
        break;
      default:
        break;
    }
  }
  return model;
}

/** The first page of `kind` whose subject is `entity`. */
export function pageFor(model: SourceModel, entity: string, kind: string): PageModel | undefined {
  for (const page of model.pages.values())
    if (page.kind === kind && page.entity === entity) return page;
  return undefined;
}

/** Field types a list column or a summary should not show. */
const NOT_A_COLUMN = new Set(['longtext', 'json', 'file', 'computed']);

/** Up to `n` of an entity's fields worth showing in a column list. */
export function columnsOf(
  fields: readonly string[],
  types: ReadonlyMap<string, string>,
  n: number,
): string[] {
  return fields.filter((f) => !NOT_A_COLUMN.has(types.get(f) ?? '')).slice(0, n);
}

// ── parameters ───────────────────────────────────────────────────────

/** What a parameter holds, and so which widget a form shows for it. */
export type ParamKind =
  /** A new noun; every name the pattern creates derives from it. */
  | 'noun'
  /** Free text (a label, a plural override). */
  | 'text'
  /** An entity the source declares. */
  | 'entity'
  /** A new entity name (PascalCase). */
  | 'entity-name'
  /** A new field key (snake_case). */
  | 'field-name'
  /** An event of the entity named by the `of` parameter. */
  | 'event'
  /** Events of the entity named by the `of` parameter. */
  | 'events'
  /** Entities the source declares. */
  | 'entities'
  /** Plain text items (seed values), in order. */
  | 'values'
  /** Transition lines, e.g. `lose: Proposal, Negotiation -> Lost requires reason`. */
  | 'transition-lines'
  /** New PascalCase state names, in order. */
  | 'states'
  /** Field lines, e.g. `email: text pii label "Email"`. */
  | 'field-lines'
  | 'bool';

/** One parameter of a pattern. */
export interface ParamSpec {
  name: string;
  kind: ParamKind;
  label: string;
  help?: string;
  required?: boolean;
  default?: string | readonly string[] | boolean;
  /** For `event`/`events`: the parameter naming their entity. */
  of?: string;
}

/** A parameter value as validated. */
export type ParamValue = string | string[] | boolean | undefined;

/** Validated parameters, by name. */
export type Params = Readonly<Record<string, ParamValue>>;

/** A pattern's diagnostic. Codes are stable: `template/<name>`. */
export interface PatternDiagnostic {
  code: string;
  message: string;
  /** The parameter at fault, when there is one. */
  param?: string;
}

/** Thrown by an expander to refuse; caught and reported by the engine. */
export class PatternFailure extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly param?: string,
  ) {
    super(message);
  }
}

/** Refuse with `template/<code>`. */
export function fail(code: string, message: string, param?: string): never {
  throw new PatternFailure(`template/${code}`, message, param);
}

const PASCAL = /^[A-Z][A-Za-z0-9]*$/;
const SNAKE = /^[a-z][a-z0-9_]*$/;
const ENTITY_NAME = /^[A-Za-z][A-Za-z0-9_]*$/;
/** `event: A, B -> C` with an optional `requires a, b`. */
export const TRANSITION_LINE =
  /^\s*([a-z][a-z0-9_]*)\s*:\s*([A-Z][A-Za-z0-9]*(?:\s*,\s*[A-Z][A-Za-z0-9]*)*)\s*->\s*([A-Z][A-Za-z0-9]*)(?:\s+requires\s+([a-z][a-z0-9_]*(?:\s*,\s*[a-z][a-z0-9_]*)*))?\s*$/;
const FIELD_LINE = /^\s*([a-z][a-z0-9_]*)\s*:\s*\S/;

/** The key of a field line, e.g. `email` of `email: text pii`. */
export function fieldKey(line: string): string {
  return FIELD_LINE.exec(line)?.[1] ?? '';
}

/** The type word of a field line. */
export function fieldType(line: string): string {
  return /^\s*[\w`]+\s*:\s*(\w+)/.exec(line)?.[1] ?? '';
}

function asList(value: unknown, separator: RegExp): string[] | null {
  if (Array.isArray(value))
    return value.every((v) => typeof v === 'string') ? value.map((v) => v.trim()) : null;
  if (typeof value === 'string')
    return value
      .split(separator)
      .map((v) => v.trim())
      .filter((v) => v !== '');
  return null;
}

function validateParams(
  specs: readonly ParamSpec[],
  raw: Readonly<Record<string, unknown>>,
  model: SourceModel,
): { params: Record<string, ParamValue>; diagnostics: PatternDiagnostic[] } {
  const diagnostics: PatternDiagnostic[] = [];
  const params: Record<string, ParamValue> = {};
  const bad = (param: string, message: string) =>
    diagnostics.push({ code: 'template/bad-param', message, param });

  for (const name of Object.keys(raw)) {
    if (!specs.some((s) => s.name === name)) bad(name, `unknown parameter \`${name}\``);
  }
  for (const spec of specs) {
    const given = raw[spec.name];
    const value = given === undefined || given === '' ? spec.default : given;
    if (value === undefined) {
      if (spec.required) bad(spec.name, `\`${spec.name}\` is required`);
      continue;
    }
    switch (spec.kind) {
      case 'bool': {
        if (typeof value === 'boolean') params[spec.name] = value;
        else if (value === 'true' || value === 'false') params[spec.name] = value === 'true';
        else bad(spec.name, `\`${spec.name}\` is true or false`);
        break;
      }
      case 'states':
      case 'events':
      case 'entities':
      case 'values':
      case 'transition-lines':
      case 'field-lines': {
        // Field lines hold commas (`enum a, b`), so a string of them splits on `;`.
        const items = asList(value, spec.kind === 'field-lines' ? /;/ : /,/);
        if (!items) {
          bad(spec.name, `\`${spec.name}\` is a list`);
          break;
        }
        if (spec.required && items.length === 0)
          bad(spec.name, `\`${spec.name}\` needs at least one item`);
        if (new Set(items).size !== items.length)
          bad(spec.name, `\`${spec.name}\` repeats an item`);
        for (const item of items) {
          if (spec.kind === 'states') {
            if (!PASCAL.test(item)) bad(spec.name, `state \`${item}\` is not PascalCase`);
            if (/^cancell?ed$/i.test(item)) {
              bad(
                spec.name,
                `\`${item}\` is not modelled as a state: cancelling a record is the administrative override`,
              );
            }
          } else if (spec.kind === 'entities' && !model.entities.has(item)) {
            diagnostics.push({
              code: 'template/not-found',
              message: `no entity \`${item}\``,
              param: spec.name,
            });
          } else if (spec.kind === 'transition-lines' && !TRANSITION_LINE.test(item)) {
            bad(spec.name, `\`${item}\` is not a transition line (\`event: From -> To\`)`);
          } else if (spec.kind === 'values' && /["\\\n]/.test(item)) {
            bad(spec.name, `\`${item}\`: a value holds no quotes, backslashes or line breaks`);
          } else if (spec.kind === 'field-lines' && !FIELD_LINE.test(item)) {
            bad(spec.name, `\`${item}\` is not a field line (\`name: type …\`)`);
          }
        }
        params[spec.name] = items;
        break;
      }
      default: {
        if (typeof value !== 'string') {
          bad(spec.name, `\`${spec.name}\` is text`);
          break;
        }
        const v = value.trim();
        if (spec.kind === 'entity' && !model.entities.has(v)) {
          diagnostics.push({
            code: 'template/not-found',
            message: `no entity \`${v}\``,
            param: spec.name,
          });
        }
        // PascalCase is the convention; an existing app may name its
        // entities in lowercase (`entity lead`), and a recipe has to be able
        // to reproduce one.
        if (spec.kind === 'entity-name' && !ENTITY_NAME.test(v))
          bad(spec.name, `\`${v}\` is not an entity name (letters, digits and \`_\`)`);
        if (spec.kind === 'field-name' && !SNAKE.test(v))
          bad(spec.name, `\`${v}\` is not a snake_case key`);
        params[spec.name] = v;
      }
    }
  }
  // Events are checked once their entity is known.
  for (const spec of specs) {
    if ((spec.kind !== 'event' && spec.kind !== 'events') || !spec.of) continue;
    const owner = params[spec.of];
    const e = typeof owner === 'string' ? model.entities.get(owner) : undefined;
    const value = params[spec.name];
    if (!e || value === undefined) continue;
    const events = new Set(e.transitions.map((t) => t.event));
    for (const ev of Array.isArray(value) ? value : [String(value)]) {
      if (!events.has(ev)) {
        diagnostics.push({
          code: 'template/not-found',
          message: `\`${e.name}\` has no event \`${ev}\``,
          param: spec.name,
        });
      }
    }
  }
  return { params, diagnostics };
}

// ── patterns and steps ───────────────────────────────────────────────

/** One step of an expansion. */
export type PatternStep =
  | { kind: 'edit'; op: EditOp }
  /**
   * Insert a declaration right after an entity's. For shapes no edit op
   * creates (an entity with a `ledger` head); `text` is the declaration.
   */
  | { kind: 'insert-after-entity'; entity: string; text: string }
  /**
   * Replace one outline item's whole text (a field line, a query). For
   * changes inside a line no edit op makes (a `pii` modifier, a `limit`).
   */
  | { kind: 'replace-item'; item: 'field' | 'query'; name: string; parent?: string; text: string }
  /** Point `home` at a page: replace the `home` line, or add one after `nav` (or at the end). */
  | { kind: 'set-home'; page: string }
  /**
   * Add rows to the `seed <class> { … }` block, creating it at the end when
   * there is none. `add_seed_row` writes to the first seed, whatever its
   * class; reference data belongs in `starter`, which uninstall keeps.
   */
  | { kind: 'seed-rows'; seedClass: string; rows: string[] };

/** A pattern: parameters, and the expander that turns them into steps. */
export interface PatternDef {
  id: string;
  title: string;
  summary: string;
  params: readonly ParamSpec[];
  expand(model: SourceModel, params: Params): PatternStep[];
}

/** A pattern's public description (what a form or `fy app pattern list` shows). */
export interface PatternInfo {
  id: string;
  title: string;
  summary: string;
  params: readonly ParamSpec[];
}

/** The result of planning a pattern. */
export type PlanPatternResult =
  { ok: true; steps: PatternStep[] } | { ok: false; diagnostics: PatternDiagnostic[] };

/** The result of applying a pattern. */
export type ApplyPatternResult =
  | { ok: true; source: string; steps: PatternStep[] }
  | { ok: false; diagnostics: PatternDiagnostic[] };

/** The steps `def` takes on `source` with `raw` parameters, without applying them. */
export function planWith(
  def: PatternDef,
  source: string,
  raw: Readonly<Record<string, unknown>>,
): PlanPatternResult {
  const compiled = compile(source);
  if (!compiled.ok) {
    return {
      ok: false,
      diagnostics: [
        {
          code: 'template/source-invalid',
          message: `the source does not compile (${compiled.report.errors[0]?.message ?? 'unknown error'}); fix it before adding a pattern`,
        },
      ],
    };
  }
  const model = readModel(source);
  const { params, diagnostics } = validateParams(def.params, raw, model);
  if (diagnostics.length > 0) return { ok: false, diagnostics };
  try {
    return { ok: true, steps: def.expand(model, params) };
  } catch (err) {
    if (err instanceof PatternFailure) {
      return {
        ok: false,
        diagnostics: [{ code: err.code, message: err.message, param: err.param }],
      };
    }
    throw err;
  }
}

function insertAfterEntity(source: string, entity: string, text: string): string | null {
  const item = outline(source).items.find((i) => i.kind === 'entity' && i.name === entity);
  if (!item) return null;
  const at = new OffsetMap(source).toRange(item.body).to;
  return `${source.slice(0, at)}\n\n${text}${source.slice(at)}`;
}

/** `source` with `home <page>`: the existing `home` line replaced, or one added after `nav`. */
function setHome(source: string, page: string): string {
  const items = outline(source).items;
  const map = new OffsetMap(source);
  const home = items.find((i) => i.kind === 'home');
  if (home) {
    const { from, to } = map.toRange(home.body);
    return `${source.slice(0, from)}home ${page}${source.slice(to)}`;
  }
  const nav = items.find((i) => i.kind === 'nav');
  if (nav) {
    const at = map.toRange(nav.body).to;
    return `${source.slice(0, at)}\nhome ${page}${source.slice(at)}`;
  }
  return `${source.trimEnd()}\n\nhome ${page}\n`;
}

/** `source` with `rows` added to its `seed <seedClass>` block (created at the end if absent). */
function seedRows(source: string, seedClass: string, rows: readonly string[]): string {
  const indent = /^( +|\t)\S/m.exec(source)?.[1] ?? '  ';
  const map = new OffsetMap(source);
  const seed = outline(source).items.find(
    (i) =>
      i.kind === 'seed' &&
      new RegExp(`^\\s*seed\\s+${seedClass}\\b`).test(
        source.slice(map.toRange(i.head).from, map.toRange(i.head).to),
      ),
  );
  const lines = rows.map((r) => `${indent}${r}`).join('\n');
  if (!seed) return `${source.trimEnd()}\n\nseed ${seedClass} {\n${lines}\n}\n`;
  const { to } = map.toRange(seed.body);
  // Before the block's closing brace, on a line of its own.
  const close = source.lastIndexOf('}', to);
  const before = source.slice(0, close).replace(/[ \t]*$/, '');
  const sep = before.endsWith('\n') ? '' : '\n';
  return `${before}${sep}${lines}\n${source.slice(close)}`;
}

/** Run planned steps over `source`, then require the result to compile. */
export function runSteps(source: string, steps: readonly PatternStep[]): ApplyPatternResult {
  let current = source;
  for (const step of steps) {
    if (step.kind === 'set-home') {
      current = setHome(current, step.page);
      continue;
    }
    if (step.kind === 'seed-rows') {
      current = seedRows(current, step.seedClass, step.rows);
      continue;
    }
    if (step.kind === 'replace-item') {
      const target = outline(current).items.find(
        (i) =>
          i.kind === step.item &&
          i.name === step.name &&
          (step.parent === undefined || i.parent === step.parent),
      );
      if (!target) {
        return {
          ok: false,
          diagnostics: [
            { code: 'template/edit-failed', message: `${step.item} \`${step.name}\` not found` },
          ],
        };
      }
      const { from, to } = new OffsetMap(current).toRange(target.body);
      current = `${current.slice(0, from)}${step.text}${current.slice(to)}`;
      continue;
    }
    if (step.kind === 'insert-after-entity') {
      const next = insertAfterEntity(current, step.entity, step.text);
      if (next === null) {
        return {
          ok: false,
          diagnostics: [
            { code: 'template/edit-failed', message: `entity \`${step.entity}\` not found` },
          ],
        };
      }
      current = next;
      continue;
    }
    const result = edit(current, step.op);
    if (!result.ok) {
      return {
        ok: false,
        diagnostics: [
          { code: 'template/edit-failed', message: `${step.op.op}: ${result.error.message}` },
        ],
      };
    }
    current = result.source;
  }
  const compiled = compile(current);
  if (!compiled.ok) {
    return {
      ok: false,
      diagnostics: compiled.report.errors.map((e) => ({
        code: 'template/compile-failed',
        message: `${e.code}: ${e.message}`,
      })),
    };
  }
  return { ok: true, source: current, steps: [...steps] };
}
