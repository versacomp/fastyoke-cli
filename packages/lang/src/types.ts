// The TypeScript shapes of everything that crosses the wasm boundary. They
// mirror the crate's serde types field for field (crates/fastyoke-lang/src:
// `Span`, `Diagnostic`, `Report` in lib.rs, `EditOp`/`GuardOp`/`Splice` in
// edit/mod.rs, `Outline*` in outline.rs, the compiled form in compiled.rs);
// the parity tests hold them to the crate's fixtures. Spans are UTF-8 byte
// offsets everywhere.

/** A half-open byte range `[start, end)` in a source. */
export interface Span {
  start: number;
  end: number;
}

/** A syntax (`syntax/*`) or compile (`compile/*`) diagnostic. */
export interface Diagnostic {
  /** Stable kebab-case code, e.g. `syntax/unterminated-string`. */
  code: string;
  span: Span;
  message: string;
}

/** Why a source did not compile: every error, in source order. */
export interface Report {
  language_version: string;
  errors: Diagnostic[];
}

/** The guard a `set_guard` op sets. */
export type GuardOp =
  | { kind: 'requires'; fields: string[] }
  | { kind: 'when'; expr: string }
  | { kind: 'clear' };

/**
 * One formatting-preserving edit, tagged on `op` exactly as serde spells the
 * crate's `EditOp` (snake_case). Optional fields are the crate's `Option`s.
 */
export type EditOp =
  | { op: 'add_state'; board: string; name: string; after?: string }
  | { op: 'rename_state'; board: string; from: string; to: string }
  | { op: 'delete_state'; board: string; name: string }
  | { op: 'add_transition'; board: string; event: string; from: string[]; to: string; after?: string }
  | { op: 'repoint_transition'; board: string; event: string; from?: string[]; to?: string }
  | { op: 'delete_transition'; board: string; event: string }
  | { op: 'set_guard'; board: string; event: string; guard: GuardOp }
  | { op: 'add_effect'; board: string; event: string; line: string }
  | { op: 'remove_effect'; board: string; event: string; index: number }
  | { op: 'move_effect'; board: string; event: string; from: number; to: number }
  | { op: 'add_script'; name: string; kind: string; grants?: string[]; source: string }
  | { op: 'add_entity'; name: string; after?: string }
  | { op: 'rename_entity'; from: string; to: string }
  | { op: 'delete_entity'; name: string }
  | { op: 'add_field'; entity: string; line: string; after?: string }
  // `boards` names the boards that belong to this entity. A page writes
  // `board bid_lifecycle summary [ … ]`, and that is a schema name the
  // install binds to an entity — the source never says so, so the caller
  // supplies it or the op refuses rather than leave a dangling column.
  | { op: 'rename_field'; entity: string; from: string; to: string; boards?: string[] }
  | { op: 'delete_field'; entity: string; name: string; boards?: string[] }
  | { op: 'add_page'; slug: string; kind: string; title?: string; entity?: string }
  | { op: 'move_page'; slug: string; before?: string }
  | { op: 'delete_page'; slug: string }
  | { op: 'add_block'; page: string; line: string; index?: number }
  | { op: 'set_block_config_key'; page: string; index: number; key: string; value: unknown }
  | { op: 'move_block'; page: string; from: number; to: number }
  | { op: 'delete_block'; page: string; index: number }
  | { op: 'set_nav'; slugs: string[] }
  | { op: 'add_seed_row'; line: string }
  | { op: 'add_query'; source: string }
  | { op: 'rename_query'; from: string; to: string }
  | { op: 'delete_query'; name: string }
  | { op: 'set_script_grants'; script: string; grants: string[] }
  | { op: 'add_workflow'; entity: string; initial: string }
  | { op: 'set_initial'; board: string; state: string }
  | { op: 'set_guarantee'; board: string; states: string[] }
  | { op: 'set_idempotency'; board: string; event?: string; parts: string[] }
  | { op: 'toggle_aside'; board: string; event: string; aside: boolean }
  | { op: 'set_place'; entity: string; place: string; conflict: string }
  | { op: 'set_mask'; entity: string; field: string; roles: string[] }
  | { op: 'set_allow'; entity: string; field: string; roles: string[] }
  | { op: 'set_fail'; board: string; event: string; state: string }
  | { op: 'set_terminal'; board: string; state: string; terminal: boolean }
  | { op: 'rename_transition'; board: string; event: string; from?: string[]; new_event: string }
  | { op: 'set_aliases'; entity: string; singular?: string; plural?: string }
  | { op: 'set_app_field'; key: string; value: unknown }
  | { op: 'set_page_blocks'; slug: string; blocks: unknown[] }
  | { op: 'add_custom_page'; slug: string; title: string; ext_id: string; path: string }
  | { op: 'set_page_title'; slug: string; title: string }
  | { op: 'set_bindings'; bindings: unknown[] }
  // Declaration-level ops for the code lane: components, SPA pages, views
  // and the arguments of a `use` mount.
  | { op: 'add_component'; name: string; props?: ScriptProp[]; grant?: string[]; path: string }
  | { op: 'set_component_props'; name: string; props: ScriptProp[] }
  | { op: 'set_component_grant'; name: string; grant: string[] }
  | { op: 'set_component_path'; name: string; path: string }
  | { op: 'rename_component'; from: string; to: string }
  | { op: 'delete_component'; name: string }
  | { op: 'add_spa_page'; slug: string; title: string; dir: string; grant?: string[] }
  | { op: 'set_spa_dir'; slug: string; dir: string }
  | { op: 'set_page_grant'; slug: string; grant: string[] }
  | { op: 'add_view'; name: string; params?: string[]; body?: string }
  | { op: 'rename_view'; from: string; to: string }
  | { op: 'delete_view'; name: string }
  /** `value` is the argument text as written (`this`, `order`, `"front"`, `compact`, `7`). */
  | { op: 'set_use_arg'; scope: string; path: number[]; name: string; value: string }
  // Element-grained ops over a scope (a page slug, `contribute:<Entity>` or
  // `view:<name>`) and an index path into its sugar bodies.
  | { op: 'add_element'; scope: string; parent?: number[]; index?: number; line: string }
  | { op: 'move_element'; scope: string; from: number[]; to: number[] }
  | { op: 'delete_element'; scope: string; path: number[] }
  | {
      op: 'set_element_prop';
      scope: string;
      path: number[];
      /** The schema's `config_key`. */
      key: string;
      /** `null` removes the property. */
      value: unknown;
      /** Allow the sugar-to-generic rewrite when the head cannot print `key`. */
      convert?: boolean;
    }
  | { op: 'set_element_gate'; scope: string; path: number[]; expr?: string }
  | { op: 'wrap_element'; scope: string; path: number[]; head: string }
  | { op: 'unwrap_element'; scope: string; path: number[] }
  | { op: 'pin_element_id'; scope: string; path: number[]; id: string }
  | { op: 'extract_view'; scope: string; path: number[]; name: string }
  | { op: 'inline_view'; scope: string; path: number[] }
  | { op: 'replace_body'; scope: string; parent?: number[]; text: string }
  | { op: 'batch'; ops: EditOp[] };

/** One `do` line of a transition, in source order. */
export interface EffectLine {
  index: number;
  verb: string;
  /** The line without indentation, e.g. `do webhook "a"`. */
  line: string;
}

/** The tag of an `EditOp`. */
export type EditOpName = EditOp['op'];

/** Why an edit could not apply. */
export type EditError =
  | {
      /** `invalid_op`: the op did not deserialize; the others are the crate's `EditError`. */
      kind: 'invalid_op' | 'invalid' | 'unsupported' | 'other';
      message: string;
    }
  | { kind: 'not_found'; message: string; target: string }
  | { kind: 'syntax'; message: string; errors: Diagnostic[] }
  /** `set_element_prop` on a key the sugar head cannot print: re-issue with `convert: true`. */
  | { kind: 'needs_generic_form'; message: string; key: string };

/** One replacement: the bytes of `span` become `text` (an insertion has an empty span). */
export interface Splice {
  span: Span;
  text: string;
}

/** What an outline item is. */
export type OutlineKind =
  | 'app'
  | 'entity'
  | 'field'
  | 'workflow'
  | 'state'
  | 'transition'
  | 'page'
  | 'block'
  | 'nav'
  | 'home'
  | 'rule'
  | 'script'
  | 'query'
  | 'seed'
  | 'bridge'
  | 'contribute'
  | 'use'
  | 'data'
  /** A `view` declaration. */
  | 'view'
  /** One parameter of a view: `parent` is the view name, `id` what it binds. */
  | 'view_param'
  /** A block as the tree editor addresses it: `parent` is `<scope>/<parent path>`, `path` its index path. */
  | 'element'
  /** One option word of a sugar element: `parent` is `<scope>/<path>`, `name` the word. */
  | 'prop';

/** One declaration or canvas-selectable item of a source. */
export interface OutlineItem {
  kind: OutlineKind;
  /** The app's compiled slug; an entity, field, state, event or page name; a block's compiled type; … */
  name: string;
  /** The entity of a field, workflow, state or transition; the page slug or `contribute:<Entity>` scope of a block. */
  parent?: string;
  /** A block's compiled id (its `#pin`, else the implicit id of its position). */
  id?: string;
  /** The item's text up to its body brace (the whole item when it has none). */
  head: Span;
  /** The whole item, leading comments and blank lines excluded. */
  body: Span;
  /** An element's (or its prop's) index path within its scope. */
  path?: number[];
}

/** The outline of a source: its items in source order, a nested item after its parent. */
export interface Outline {
  items: OutlineItem[];
}

// ── the property schema ──────────────────────────────────────────────

/** The value shape of an element's subject or option word (crate `tables::PropKind`). */
export type PropKindName =
  | 'string'
  | 'number'
  | 'boolean'
  | 'enum'
  | 'word'
  | 'expr'
  | 'value'
  | 'set-expr'
  | 'field-ref'
  | 'field-list'
  | 'entity-ref'
  | 'page-ref'
  | 'view-ref'
  | 'query-ref'
  | 'event-ref'
  | 'schema-ref'
  | 'permission'
  | 'inputs'
  | 'json'
  | 'sort';

/** One option word (or the subject) of an element: the inspector switches on `kind` only. */
export interface PropSpec {
  /** The option word, e.g. `columns`; `subject` for the head's argument. */
  name: string;
  /** The compiled config key it writes (the first, for `sort`). */
  config_key: string;
  /** Every key it writes, when more than one (`sort`). */
  config_keys?: string[];
  kind: PropKindName;
  /** For `enum` the closed word list; for `boolean` `['on', 'off']`. */
  options?: string[];
  doc: string;
}

/** A container slot of an element. */
export interface SlotSpec {
  key: string;
  shape: 'array' | 'array2d' | 'tabs';
}

/** One element head: a block sugar, or `block` (the generic form). */
export interface ElementSpec {
  head: string;
  /** The compiled block `type`; `null` for the generic `block` (its subject is the type). */
  block_type: string | null;
  placement: 'list' | 'detail' | 'both' | 'view';
  subject?: PropSpec;
  /** The option words, in canonical print order. */
  props: PropSpec[];
  slots?: SlotSpec[];
  /** Whether the element accepts a trailing `when` gate. */
  gate: boolean;
  doc: string;
}

/** A top-level declaration head. */
export interface DeclSpec {
  head: string;
  doc: string;
}

/** An effect verb after `do`. */
export interface EffectSpec {
  verb: string;
  target: { action_type: string } | { primitive: string };
  statement_shaped: boolean;
}

/** The property schema (`docs/yoke-language/schema.json`): what the Studio's palette and inspector are generated from. */
export interface LangSchema {
  version: string;
  elements: Record<string, ElementSpec>;
  declarations: Record<string, DeclSpec>;
  effects: Record<string, EffectSpec>;
  /** The field-type vocabulary. */
  types: string[];
}

/** A ruleset profile: which rules run and which severities are lowered. */
export type LintProfile =
  | 'tenant'
  | 'internal'
  | 'reconstructed'
  | 'legacy-asset'
  | 'cli'
  | 'draft'
  | 'schema'
  | 'clinical';

/** What a finding is about, so a surface can select it. */
export interface FindingSubject {
  /** `board`, `state`, `transition`, `page`, `block`, `entity`, `field`, `query`, `script`, `seed`, `nav`, `app`. */
  kind: string;
  id: string;
}

/** A repair an agent applies as edit operations. Absent when the finding has no single safe edit. */
export interface Suggestion {
  /** Why this repair is the one the finding allows. */
  because: string;
  /** `EditOp` JSON. Apply these and lint again. Do not invent a second syntax. */
  ops: EditOp[];
}

/** One finding of one ruleset rule (`fastyoke-rules`). */
export interface Finding {
  /** The rule id, `family/name`. */
  rule: string;
  severity: 'error' | 'warning' | 'info';
  /** A JSON pointer into the compiled document. */
  path: string;
  subject?: FindingSubject;
  message: string;
  fix?: string;
  /** Where it sits in the source, in UTF-8 bytes, when the outline names its subject. */
  span?: Span;
  /** A mechanical repair, when one exists. */
  suggestion?: Suggestion;
}

/** The ruleset's report over a source that compiles. */
export interface LintOk {
  ok: true;
  engine: 'fastyoke-rules';
  ruleset_version: string;
  profile: LintProfile;
  findings: Finding[];
}

/** `lint` over a source that does not compile: the compiler's report. */
export interface LintErr {
  ok: false;
  report: Report;
}

export type LintResult = LintOk | LintErr;

/** `lintDoc` over a compiled document: the ruleset's report, never a compiler report. */
export type LintDocResult = LintOk;

// ── the compiled form ────────────────────────────────────────────────

export type Classification = 'pure_declarative' | 'engine_backed';

export interface Meta {
  slug: string;
  name: string;
  tagline: string;
  category: string;
  industries: string[];
  icon: string;
  classification: Classification;
  authors: string[];
  version: number;
  spec_version: string;
}

export interface Branding {
  primary: string;
  accent: string | null;
  mode: 'light' | 'dark' | 'system';
}

export type Tier =
  | { kind: 'free' }
  | { kind: 'pro_trial'; days: number }
  | { kind: 'paid'; stripe_price: string };

export interface UiAliases {
  singular: string;
  plural: string;
}

export interface State {
  name: string;
  is_initial: boolean;
  /** The lane colour (`state X color #f59e0b`), absent when undecorated. */
  color?: string;
  /** The state's escalation timer (`state X sla 48h { do … }`). */
  sla?: Sla;
}

/** A state's escalation timer, in the engine's shape. */
export interface Sla {
  threshold_secs: number;
  actions?: unknown[];
}

/** One compiled transition row; a multi-source declaration is one row per source state. */
export interface Transition {
  event: string;
  from: string;
  to: string;
  guard: unknown;
  actions?: unknown[];
  /** Whether the edge demands an electronic signature (`… signature`). */
  requires_signature?: boolean;
  /** A side trip off the legal path. Omitted when false. */
  aside?: boolean;
  /** This event's retry key. Absent means the workflow clause applies. */
  idempotency?: { parts: string[] } | null;
  /** Where the job goes when inference does not produce the schema. */
  fail_state?: string | null;
  /** Roles that may fire the event (`by Role`). Empty when the transition names no actor. */
  actors?: string[];
}

export interface Board {
  entity_name: string;
  ui_aliases: UiAliases;
  states: State[];
  transitions: Transition[];
  terminal_states: string[];
  /** Legal path, initial state first. Omitted when the workflow names none. */
  guarantee?: string[];
  /** Workflow-wide retry key. Omitted when the workflow names none. */
  idempotency?: { parts: string[] };
  /** Contracts written inside the workflow. Each value is the record-local expression. */
  invariants?: unknown[];
}

/** A page block as compiled: `{ id, type, config }` for the language's blocks, anything for a `json` block. */
export interface Block {
  id?: string;
  type?: string;
  config?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface Page {
  slug: string;
  /** `list_page`, `detail_template`, `custom`, `spa`, or `dashboard`. */
  kind: string;
  entity_name: string | null;
  blocks: Block[];
  ext_id?: string;
  ext_page_path?: string;
  /** An `spa` page's directory relative to the source, with a trailing `/`. */
  spa_dir?: string;
  /** An `spa` page's `using sdk …` grant, `sdk:`-prefixed. */
  grant?: string[];
  /** An `spa` page's sources by path, inlined by the tools before install. */
  spa_files?: Record<string, string>;
  title?: string;
  _comment?: string;
}

/** The scoping of a `sequence` field; absent means one counter per entity. */
export interface Sequence {
  scope: string;
}

export interface Field {
  key: string;
  type: string;
  currency?: string;
  options?: string[];
  entity?: string;
  on_delete?: string;
  computed?: unknown;
  sequence?: Sequence;
  required?: boolean;
  is_pii?: boolean;
  /** `mask except Role, …`. Empty means every role sees the value. */
  mask_except?: string[];
  /** `allow Role, …`. Empty means every role may read and write the field. */
  allow_roles?: string[];
  hidden?: boolean;
  label?: string;
  help?: string;
  validate?: unknown;
  [key: string]: unknown;
}

/** `place edge|replicated conflict lww|fsm|reject`. */
export interface Locality {
  place: string;
  conflict: string;
}

export interface Entity {
  name: string;
  kind?: string;
  fields?: Field[];
  /** Where a device may keep a copy, and how a reconnect merges it. */
  locality?: Locality | null;
  /** Contracts written on the entity. Each value is the record-local expression. */
  invariants?: unknown[];
  rollup?: unknown;
  _comment?: string;
}

export interface Query {
  name: string;
  params?: { name: string; type: string }[];
  stmt: unknown;
  _comment?: string;
}

export interface ScriptProp {
  name: string;
  type: string;
  entity?: string;
  options?: string[];
  currency?: string;
  required?: boolean;
  label?: string;
}

export interface Script {
  name: string;
  /** `guard`, `action`, `compute`, `process` or `component`. */
  kind: string;
  /** `read`/`write`/`fsm` (`using db`), or `sdk:read` … on a component. */
  grants?: string[];
  /** A component's typed props. */
  props?: ScriptProp[];
  path?: string;
  source?: string;
  bundle_hash?: string | null;
  _comment?: string;
}

export interface Rule {
  name: string;
  kind: string;
  body: unknown;
  _comment?: string;
}

/**
 * A compiled document in the crate's canonical form: the `YokeDoc` the
 * platform runs plus the language's additions. The parts the Studio reads
 * are typed; the rest is carried as `unknown` and round-trips untouched.
 */
/** One parameter of a view: an entity's record or a query's row. */
export interface ViewParam {
  name: string;
  kind: 'entity' | 'query';
  of: string;
}

/** A `view` declaration: a parameterised element tree mounted with `use`. */
export interface View {
  name: string;
  params: ViewParam[];
  /** Elements in the page-block shape (`{ id, type, config }`). */
  root: unknown[];
  _comment?: string;
}

export interface CompiledDoc {
  meta: Meta;
  branding: Branding;
  tier: Tier;
  boards: Board[];
  pages: Page[];
  bridges: unknown[];
  seed: unknown;
  extensions: unknown[];
  engine: unknown;
  primitive_bindings?: unknown[];
  data_io?: unknown;
  entities?: Entity[];
  contributions?: unknown[];
  navigation?: string[];
  home?: string;
  rules?: Rule[];
  scripts?: Script[];
  queries?: Query[];
  views?: View[];
  catalog?: unknown;
  recipe?: string;
  _comment?: string;
  [key: string]: unknown;
}
