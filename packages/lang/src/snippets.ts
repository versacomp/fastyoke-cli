// The snippet table: the editor's deterministic helpers for writing Yoke.
//
// Every entry is plain data, so the same table can feed CodeMirror (see
// `yokeCompletion` in codemirror.ts), an LSP/TextMate export, or a CLI. A
// template uses CodeMirror's field syntax: `${n:placeholder}` is tab stop
// `n` (stops that share a number are linked, so typing one edits all), `${n}`
// is an empty stop, `${}` is where the cursor rests last, and `\t` is one
// indent level relative to the line the snippet is inserted on.
//
// Two rules keep the table honest (test/snippets.test.ts checks both):
//
// - A snippet is offered only in the clause position its text is valid in
//   (`contexts`), so what it inserts parses there.
// - Filled in, a snippet compiles and does not trip any rule it lists in
//   `preempts`: the lints are designed out rather than reported after.
//
// Where the language refuses to pick a default (a `ref`'s `on delete`, a
// `money` currency) the stop is empty and lists its `choices`; the editor
// opens the choice list when the cursor lands on it instead of preselecting
// one.

/** A clause position a snippet can be inserted at (the start of an item). */
export type SnippetContext =
  /** The file level, between declarations. */
  | 'top'
  /** The body of `app`. */
  | 'app'
  /** The body of `entity`. */
  | 'entity'
  /** The body of `workflow`. */
  | 'workflow'
  /** The body of a transition (`event: A -> B { … }`), where `do` lines go. */
  | 'transition'
  /** The body of a `list` page. */
  | 'page-list'
  /** The body of a `detail` page. */
  | 'page-detail'
  /** The body of a detail page's `section`. */
  | 'section'
  /** The body of `seed`. */
  | 'seed';

/** One snippet. */
export interface YokeSnippet {
  /** The trigger word, e.g. `f.ref`; what the completion list matches on. */
  label: string;
  /** A short description shown beside the label. */
  detail: string;
  /** The positions it is offered in. */
  contexts: readonly SnippetContext[];
  /** The template, in CodeMirror's snippet syntax. */
  template: string;
  /** Empty stops that must be chosen from a closed set, by stop number. */
  choices?: Readonly<Record<number, readonly string[]>>;
  /** The lint rule ids this snippet is shaped to avoid. */
  preempts?: readonly string[];
}

/** The `on delete` policies; a `ref` has no default. */
export const ON_DELETE_CHOICES = ['restrict', 'nullify', 'cascade'] as const;

/** Currencies offered for `money`; any ISO 4217 code is accepted by the compiler. */
export const CURRENCY_CHOICES = [
  'USD',
  'EUR',
  'GBP',
  'CAD',
  'AUD',
  'NZD',
  'JPY',
  'CHF',
  'MXN',
  'INR',
] as const;

/** The field types, in the order the reference lists them. */
export const FIELD_TYPES = [
  'text',
  'longtext',
  'number',
  'money',
  'boolean',
  'date',
  'datetime',
  'file',
  'json',
  'enum',
  'ref',
  'computed',
] as const;

/** The effect verbs a `do` line starts with. */
export const EFFECT_VERBS = [
  'append',
  'update',
  'delete',
  'transition',
  'spawn',
  'webhook',
  'run',
  'algorithm',
  'recompute',
  'notify',
  'schedule',
  'raw',
] as const;

const LIST_OR_DETAIL: readonly SnippetContext[] = ['page-list', 'page-detail'];

/** Every snippet, grouped by where it goes. */
export const YOKE_SNIPPETS: readonly YokeSnippet[] = [
  // ── declarations ────────────────────────────────────────────────────
  {
    label: 'app',
    detail: 'app identity and listing',
    contexts: ['top'],
    template:
      'app ${1:slug} "${2:Title}" {\n\ttagline "${3:One line about the app.}"\n\tcategory "${4:Operations}"\n\ticon ${5:box}\n\ttier ${6:free}\n}',
  },
  {
    label: 'entity',
    detail: 'record kind with one field',
    contexts: ['top'],
    template:
      'entity ${1:Thing} "${2:Thing}" plural "${3:Things}" {\n\t${4:name}: text required label "${5:Name}"${}\n}',
  },
  {
    label: 'entity.wf',
    detail: 'record kind with a three-state workflow',
    contexts: ['top'],
    template:
      'entity ${1:Thing} "${2:Thing}" plural "${3:Things}" {\n\t${4:name}: text required label "${5:Name}"\n\n\tworkflow {\n\t\tinitial ${6:New}\n\t\tstates ${6:New}, ${7:InProgress}, ${8:Done}\n\t\tterminal ${8:Done}\n\n\t\t${9:start}: ${6:New} -> ${7:InProgress}\n\t\t${10:finish}: ${7:InProgress} -> ${8:Done}${}\n\t}\n}',
    preempts: [
      'fsm/initial-state-count',
      'fsm/no-terminal',
      'fsm/unreachable-state',
      'fsm/dead-end-state',
      'fsm/orphan-state',
      'fsm/non-pascal-state',
      'fsm/event-not-verb',
    ],
  },
  {
    label: 'ledger',
    detail: 'append-only entity',
    contexts: ['top'],
    template: 'entity ${1:Entry} ledger {\n\t${2:amount}: money ${3}\n\t${4:reason}: text${}\n}',
    choices: { 3: CURRENCY_CHOICES },
    preempts: ['entity/money-as-number'],
  },
  {
    label: 'rollup',
    detail: 'derived total over another entity',
    contexts: ['top'],
    template: 'entity ${1:Total} rollup over ${2:Entry} sum ${3:amount} by ${4:owner}',
  },
  {
    label: 'query',
    detail: 'named, bounded read with a parameter',
    contexts: ['top'],
    template:
      'query ${1:name}(${2:who}: ${3:text}) = select ${4:id} from ${5:Thing}\n\twhere ${6:owner} == ${2:who} sort ${4:id} asc limit ${7:50}',
    preempts: ['query/unbounded-select', 'query/param-unbound'],
  },
  {
    label: 'rule.pred',
    detail: 'named predicate',
    contexts: ['top'],
    template: 'rule ${1:is_big} predicate ${2:amount > 100}',
  },
  {
    label: 'rule.dt',
    detail: 'decision table with its else row',
    contexts: ['top'],
    template:
      'rule ${1:route} decision (${2:weight}) {\n\t${3:weight > 10} -> "${4:heavy}"\n\telse "${5:standard}"\n}',
  },
  {
    label: 'page.list',
    detail: 'list page with a searchable list',
    contexts: ['top'],
    template:
      'page ${1:things} "${2:Things}" list ${3:Thing} {\n\tlist ${3:Thing} columns [${4:name}] size 25 search on${}\n}',
    preempts: ['page/empty-page'],
  },
  {
    label: 'page.detail',
    detail: 'detail template with a section',
    contexts: ['top'],
    template:
      'page ${1:thing-detail} "${2:Thing}" detail ${3:Thing} {\n\tsection "${4:Details}" {\n\t\tfield ${5:name}\n\t}${}\n}',
    preempts: ['page/empty-page'],
  },
  {
    label: 'seed',
    detail: 'demo rows',
    contexts: ['top'],
    template:
      'seed demo {\n\t${1:Thing} ${2:thing1} { ${3:name}: "${4:Example}" } state ${5:New}${}\n}',
  },
  {
    label: 'nav',
    detail: 'sidebar order',
    contexts: ['top'],
    template: 'nav [${1:things}]',
    preempts: ['page/detail-template-in-nav'],
  },
  {
    label: 'home',
    detail: 'landing page',
    contexts: ['top'],
    template: 'home ${1:things}',
  },

  // ── app ─────────────────────────────────────────────────────────────
  {
    label: 'tagline',
    detail: 'one-line summary',
    contexts: ['app'],
    template: 'tagline "${1:One line about the app.}"',
  },
  {
    label: 'category',
    detail: 'catalog category',
    contexts: ['app'],
    template: 'category "${1:Operations}"',
  },
  { label: 'icon', detail: 'icon name', contexts: ['app'], template: 'icon ${1:box}' },
  {
    label: 'brand',
    detail: 'colors and theme mode',
    contexts: ['app'],
    template: 'brand primary ${1:#0891b2} accent ${2:#f59e0b} mode ${3:system}',
  },

  // ── fields ──────────────────────────────────────────────────────────
  {
    label: 'f.text',
    detail: 'single-line text',
    contexts: ['entity'],
    template: '${1:name}: text',
  },
  {
    label: 'f.long',
    detail: 'multi-line text',
    contexts: ['entity'],
    template: '${1:notes}: longtext',
  },
  { label: 'f.num', detail: 'number', contexts: ['entity'], template: '${1:quantity}: number' },
  {
    label: 'f.num.valid',
    detail: 'non-negative number',
    contexts: ['entity'],
    template: '${1:quantity}: number validate ${1:quantity} >= 0 "${2:Must not be negative.}"',
  },
  {
    label: 'f.money',
    detail: 'amount with its currency',
    contexts: ['entity'],
    template: '${1:amount}: money ${2}',
    choices: { 2: CURRENCY_CHOICES },
    preempts: ['entity/money-as-number'],
  },
  {
    label: 'f.bool',
    detail: 'true or false',
    contexts: ['entity'],
    template: '${1:active}: boolean',
  },
  { label: 'f.date', detail: 'calendar date', contexts: ['entity'], template: '${1:due}: date' },
  { label: 'f.datetime', detail: 'instant', contexts: ['entity'], template: '${1:at}: datetime' },
  {
    label: 'f.file',
    detail: 'attachment',
    contexts: ['entity'],
    template: '${1:attachment}: file',
  },
  {
    label: 'f.json',
    detail: 'arbitrary payload',
    contexts: ['entity'],
    template: '${1:meta}: json',
  },
  {
    label: 'f.enum',
    detail: 'one of a fixed set',
    contexts: ['entity'],
    template: '${1:priority}: enum ${2:low}, ${3:normal}, ${4:high}',
  },
  {
    label: 'f.ref',
    detail: 'relationship; choose its delete policy',
    contexts: ['entity'],
    template: '${1:owner}: ref ${2:User} on delete ${3}',
    choices: { 3: ON_DELETE_CHOICES },
    preempts: ['entity/name-keyed-relationship'],
  },
  {
    label: 'f.email',
    detail: 'email address (personal data)',
    contexts: ['entity'],
    template: '${1:email}: text pii label "${2:Email}"',
    preempts: ['entity/pii-unmarked'],
  },
  {
    label: 'f.phone',
    detail: 'phone number (personal data)',
    contexts: ['entity'],
    template: '${1:phone}: text pii label "${2:Phone}"',
    preempts: ['entity/pii-unmarked'],
  },
  {
    label: 'f.calc',
    detail: 'computed from other fields',
    contexts: ['entity'],
    template: '${1:score}: computed number = ${2:quantity * weight}',
  },

  // ── workflows ───────────────────────────────────────────────────────
  {
    label: 'wf',
    detail: 'workflow with initial, terminal and two transitions',
    contexts: ['entity'],
    template:
      'workflow {\n\tinitial ${1:New}\n\tstates ${1:New}, ${2:InProgress}, ${3:Done}\n\tterminal ${3:Done}\n\n\t${4:start}: ${1:New} -> ${2:InProgress}\n\t${5:finish}: ${2:InProgress} -> ${3:Done}${}\n}',
    preempts: [
      'fsm/initial-state-count',
      'fsm/no-terminal',
      'fsm/unreachable-state',
      'fsm/dead-end-state',
      'fsm/orphan-state',
      'fsm/non-pascal-state',
      'fsm/event-not-verb',
    ],
  },
  {
    label: 'tr',
    detail: 'transition',
    contexts: ['workflow'],
    template: '${1:event}: ${2:From} -> ${3:To}',
  },
  {
    label: 'tr.req',
    detail: 'transition requiring fields',
    contexts: ['workflow'],
    template: '${1:event}: ${2:From} -> ${3:To} requires ${4:owner}',
  },
  {
    label: 'tr.when',
    detail: 'transition with a record-local guard',
    contexts: ['workflow'],
    template: '${1:event}: ${2:From} -> ${3:To} when ${4:amount > 0}',
  },
  {
    label: 'tr.count',
    detail: 'transition gated on related records',
    contexts: ['workflow'],
    template:
      '${1:event}: ${2:From} -> ${3:To} when count(${4:Note} where ${5:parent} == this) >= ${6:1}',
  },
  {
    label: 'tr.jl',
    detail: 'transition with a literal JSONLogic guard',
    contexts: ['workflow'],
    template:
      '${1:event}: ${2:From} -> ${3:To} guard jsonlogic { "!!": [{ "var": "${4:owner}" }] }',
    preempts: ['fsm/malformed-guard'],
  },
  {
    label: 'tr.loop',
    detail: 'bounded self-loop',
    contexts: ['workflow'],
    template: '${1:retry}: ${2:Waiting} -> ${2:Waiting} when ${3:retry_count} < ${4:3}',
    preempts: ['fsm/unbounded-self-loop'],
  },
  {
    label: 'tr.rework',
    detail: 'send back for rework',
    contexts: ['workflow'],
    template: '${1:revise}: ${2:Rejected} -> ${3:Draft}',
    preempts: ['fsm/dead-end-state'],
  },
  {
    label: 'tr.do',
    detail: 'transition with effects',
    contexts: ['workflow'],
    template: '${1:event}: ${2:From} -> ${3:To} {\n\t${}\n}',
  },

  // ── effects ─────────────────────────────────────────────────────────
  {
    label: 'do.append',
    detail: 'add a row to a ledger',
    contexts: ['transition'],
    template: 'do append ${1:AuditEntry} { ${2:reason}: "${3:approved}" }',
    preempts: ['query/ledger-mutation'],
  },
  {
    label: 'do.update',
    detail: 'set fields on this record',
    contexts: ['transition'],
    template: 'do update ${1:Thing} set ${2:field} = ${3:"value"} where id == this.id',
    preempts: ['query/unbounded-write'],
  },
  {
    label: 'do.delete',
    detail: 'remove records owned by this one',
    contexts: ['transition'],
    template: 'do delete ${1:Draft} where ${2:parent} == this',
    preempts: ['query/unbounded-write'],
  },
  {
    label: 'do.transition',
    detail: "fire another entity's event",
    contexts: ['transition'],
    template: 'do transition ${1:Other}.${2:event} where ${3:parent} == this',
  },
  {
    label: 'do.spawn',
    detail: 'create a record from this one',
    contexts: ['transition'],
    template: 'do spawn ${1:Other} from this',
  },
  {
    label: 'do.webhook',
    detail: 'call an outbound webhook',
    contexts: ['transition'],
    template: 'do webhook "${1:hook-name}"',
  },
  {
    label: 'do.run',
    detail: 'run a script',
    contexts: ['transition'],
    template: 'do run script ${1:name}',
  },
  {
    label: 'do.algorithm',
    detail: 'run a built-in algorithm',
    contexts: ['transition'],
    template: 'do algorithm ${1:fair_round_robin}',
  },
  {
    label: 'do.recompute',
    detail: 'recompute a rollup',
    contexts: ['transition'],
    template: 'do recompute ${1:Total}',
  },
  {
    label: 'do.notify',
    detail: 'send a notification',
    contexts: ['transition'],
    template: 'do notify ${1:owner} "${2:Message}"',
  },
  {
    label: 'do.schedule',
    detail: 'schedule a future event',
    contexts: ['transition'],
    template: 'do schedule "${1:0 9 * * *}" { fire: { kind: "transition", event: "${2:remind}" } }',
  },

  // ── blocks ──────────────────────────────────────────────────────────
  {
    label: 'list',
    detail: 'searchable list of records',
    contexts: ['page-list'],
    template: 'list ${1:Thing} columns [${2:name}] size ${3:25} search on',
  },
  {
    label: 'list.from',
    detail: 'list over a named query',
    contexts: ['page-list'],
    template: 'list from ${1:query}(${2}) columns [${3:name}]',
  },
  {
    label: 'board',
    detail: 'workflow board',
    contexts: ['page-list'],
    template: 'board ${1:Thing} summary [${2:name}] hide terminal',
  },
  {
    label: 'stat',
    detail: 'single number',
    contexts: LIST_OR_DETAIL,
    template: 'stat "${1:Open}" = count(${2:Thing} where ${3:owner == me})',
  },
  {
    label: 'stat.from',
    detail: 'number from a named query',
    contexts: LIST_OR_DETAIL,
    template: 'stat "${1:Total}" from ${2:query}(${3})',
  },
  {
    label: 'chart',
    detail: 'chart over an aggregate',
    contexts: LIST_OR_DETAIL,
    template:
      'chart "${1:Total}" = sum(${2:Thing}.${3:amount} where ${4:owner == me}) kind ${5:bar}',
  },
  {
    label: 'action',
    detail: 'button that fires an event',
    contexts: LIST_OR_DETAIL,
    template: 'action "${1:Label}" event ${2:event} confirm "${3:Are you sure?}"',
  },
  {
    label: 'section',
    detail: 'group of fields',
    contexts: ['page-detail'],
    template: 'section "${1:Details}" {\n\tfield ${2:name}${}\n}',
  },
  {
    label: 'related',
    detail: 'records pointing at this one',
    contexts: ['page-detail'],
    template:
      'related ${1:Note} where ${2:parent} = this columns [${3:name}] empty "${4:Nothing yet.}"',
  },
  {
    label: 'jobs',
    detail: 'workflow panel',
    contexts: ['page-detail'],
    template: 'jobs label "${1:Workflow}" summary [${2:name}]',
  },
  {
    label: 'field',
    detail: 'one field',
    contexts: ['page-detail', 'section'],
    template: 'field ${1:name}',
  },
  {
    label: 'block',
    detail: 'any block type, generic form',
    contexts: LIST_OR_DETAIL,
    template: 'block ${1:entity_notes} #${2:notes} {}',
  },

  // ── seeds ───────────────────────────────────────────────────────────
  {
    label: 'row',
    detail: 'seed row placed on a state',
    contexts: ['seed'],
    template: '${1:Thing} ${2:thing1} { ${3:name}: "${4:Example}" } state ${5:New}',
  },
  {
    label: 'row.plain',
    detail: 'seed row without a workflow state',
    contexts: ['seed'],
    template: '${1:Thing} ${2:thing1} { ${3:name}: "${4:Example}" }',
  },
];

/** The snippets offered in `context`. */
export function snippetsFor(context: SnippetContext): YokeSnippet[] {
  return YOKE_SNIPPETS.filter((s) => s.contexts.includes(context));
}

/**
 * The text a snippet inserts with every stop at its placeholder, for tests
 * and for surfaces without tab stops. An empty stop takes `fill[n]`, then its
 * first choice, then nothing; `fill[n]` also replaces a placeholder. Tabs
 * become `indent`, and lines after the first are prefixed with `base`.
 */
export function expandSnippet(
  snippet: YokeSnippet,
  fill: Readonly<Record<number, string>> = {},
  indent = '  ',
  base = '',
): string {
  const text = snippet.template.replace(
    /\$\{(\d*)(?::([^{}]*))?\}/g,
    (_m, num: string, placeholder?: string) => {
      if (num === '') return '';
      const n = Number(num);
      return fill[n] ?? placeholder ?? snippet.choices?.[n]?.[0] ?? '';
    },
  );
  return text
    .split('\n')
    .map((line, i) =>
      i === 0 || line === ''
        ? line
        : base + line.replace(/^\t+/, (tabs) => indent.repeat(tabs.length)),
    )
    .join('\n');
}
