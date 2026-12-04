// `app.yoke` is the scaffold's source of truth; `fy-app.json` is derived
// from the compiled document for the generators that still read it, and is
// deprecated over two minor releases. Both directions live here: the source
// a spec scaffolds to, and the spec a compiled document derives.

import { FyAppSpecSchema, type FyAppSpec, type FyEntity, type FyField } from '@fastyoke/app-spec';
import type { CompiledDoc } from '@fastyoke/lang';

/** The note `fy-app.json` carries so a reader knows which file to edit. */
export const FY_APP_JSON_COMMENT =
  'Derived from app.yoke by the FastYoke CLI. app.yoke is the source of truth: edit it and run ' +
  '`fy app compile` (or `fy app add-entity`), which rewrites this file. fy-app.json is deprecated ' +
  'and will stop being written two minor releases after 0.3.';

/** The field-type vocabulary of `fy-app.json` → the language's. */
export function yokeFieldType(type: FyField['type']): string {
  switch (type) {
    case 'string':
      return 'text';
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'date':
      return 'date';
    default:
      return 'text';
  }
}

/** The language's field-type vocabulary → `fy-app.json`'s closed enum. */
export function fyFieldType(type: string): FyField['type'] {
  switch (type) {
    case 'number':
    case 'money':
    case 'integer':
    case 'float':
    case 'decimal':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'date':
    case 'datetime':
      return 'date';
    default:
      return 'string';
  }
}

/** A name as the language spells it: bare when it is an identifier, backticked otherwise. */
export function yokeName(name: string): string {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : `\`${name.replace(/`/g, '')}\``;
}

/** A project name as a bare kebab-case slug (`My Orders` → `my-orders`). */
export function kebabSlug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'app';
}

/** The extension manifest id a project name derives (`example.<slug>`). */
export function deriveExtensionId(name: string): string {
  return `example.${kebabSlug(name)}`;
}

/** A string literal for the source. */
function str(text: string): string {
  return JSON.stringify(text);
}

/**
 * The `app.yoke` a spec scaffolds to: the app clause (the project's kebab
 * slug as the app's slug — backticked, so it is the slug verbatim rather
 * than the catalogue-prefixed id a bare name compiles to — and the project
 * name as its display name), one entity per spec entity with its fields
 * and workflow. Guards are not carried: the scaffold never writes one, and
 * the transitions it does write are plain.
 */
/**
 * The retry key a scaffolded workflow names: a transition repeated with the
 * same job, event and client key fires once. It is the key the
 * `fsm/idempotency-omitted` lint rule suggests, so a scaffold starts clean.
 */
export const SCAFFOLD_RETRY_KEY = ['job', 'event', 'client_key'] as const;

/**
 * The states a scaffolded workflow declares terminal: those with no
 * transition out, the same rule `@fastyoke/app-spec`'s `parseFsm` uses to
 * draw a workflow. Without the declaration the linter flags every such state
 * as a dead end and the workflow as having no terminal state.
 */
export function scaffoldTerminalStates(fsm: { states: string[]; transitions: { from: string }[] }): string[] {
  const outbound = new Set(fsm.transitions.map((t) => t.from));
  return fsm.states.filter((s) => !outbound.has(s));
}

export function yokeSourceFromSpec(spec: FyAppSpec): string {
  const out: string[] = [];
  out.push(`app \`${kebabSlug(spec.name)}\` ${str(spec.name)} {`);
  out.push(`  tagline ${str(`${spec.name}, scaffolded by fy app create.`)}`);
  out.push(`  category "Custom"`);
  out.push(`  icon box`);
  out.push(`}`);
  for (const entity of spec.entities) {
    out.push('');
    out.push(`entity ${yokeName(entity.name)} {`);
    for (const field of entity.fields) {
      out.push(`  ${yokeName(field.name)}: ${yokeFieldType(field.type)}`);
    }
    if (entity.fields.length > 0) out.push('');
    out.push(`  workflow {`);
    out.push(`    initial ${yokeName(entity.fsm.initial_state)}`);
    out.push(`    states ${entity.fsm.states.map(yokeName).join(', ')}`);
    const terminal = scaffoldTerminalStates(entity.fsm);
    if (terminal.length > 0) out.push(`    terminal ${terminal.map(yokeName).join(', ')}`);
    out.push(`    idempotency ${SCAFFOLD_RETRY_KEY.join(', ')}`);
    if (entity.fsm.transitions.length > 0) out.push('');
    for (const t of entity.fsm.transitions) {
      out.push(`    ${yokeName(t.event)}: ${yokeName(t.from)} -> ${yokeName(t.to)}`);
    }
    out.push(`  }`);
    out.push(`}`);
  }
  out.push('');
  return out.join('\n');
}

/**
 * The `fy-app.json` spec a compiled document derives: one entity per board
 * (the typed `entities[]` supply the fields; a computed field is not a
 * column the generators can bind), the workflow from the board. Entities
 * with no workflow are left out — the spec requires one.
 */
export function fyAppFromCompiled(doc: CompiledDoc, projectName?: string): FyAppSpec {
  const fieldsByEntity = new Map<string, FyField[]>();
  for (const entity of doc.entities ?? []) {
    fieldsByEntity.set(
      entity.name,
      (entity.fields ?? [])
        .filter((f) => f.computed === undefined)
        .map((f) => ({ name: f.key, type: fyFieldType(f.type) })),
    );
  }
  const entities: FyEntity[] = doc.boards.map((board) => {
    const initial =
      board.states.find((s) => s.is_initial)?.name ?? board.states[0]?.name ?? '';
    return {
      name: board.entity_name,
      fields: fieldsByEntity.get(board.entity_name) ?? [],
      fsm: {
        initial_state: initial,
        states: board.states.map((s) => s.name),
        transitions: board.transitions.map((t) => ({
          from: t.from,
          to: t.to,
          event: t.event,
          guard: t.guard ?? null,
        })),
      },
    };
  });
  // A bare kebab slug (the ruleset's shape for a tenant app) derives the
  // manifest id the scaffold always used; a dotted slug is one already.
  const extensionId = doc.meta.slug.includes('.') ? doc.meta.slug : deriveExtensionId(doc.meta.slug);
  return FyAppSpecSchema.parse({
    fy_app_spec_version: '1',
    name: projectName ?? doc.meta.name,
    extension_id: extensionId,
    entities,
  });
}

/** The `fy-app.json` text: the comment first, then the spec. */
export function fyAppJsonText(spec: FyAppSpec): string {
  return `${JSON.stringify({ $comment: FY_APP_JSON_COMMENT, ...spec }, null, 2)}\n`;
}
