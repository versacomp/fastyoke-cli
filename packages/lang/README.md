# @fastyoke/lang

> **In this mirror:** `wasm/` is prebuilt from the language crate in the
> FastYoke monorepo. Rebuilding it, the test suite, and the vertical
> recipes run there, so the scripts for them are left out here.

The Yoke language in Node and the browser. A `.yoke` source describes a
FastYoke app (entities, workflows, pages, rules, queries, scripts, seed
data) and compiles to the document the platform runs; this package is the
language crate (`crates/fastyoke-lang`) compiled to WebAssembly, so parsing,
compiling, decompiling, formatting, editing and outlining a source behave
byte for byte as they do on the server and in `yokec`.

## Install

```sh
npm install @fastyoke/lang
```

The package ships an ESM entry (`dist/`) and the module it loads
(`wasm/fastyoke_lang_bg.wasm`, about 1 MB, 294 KB gzipped). Node 18+ and
every browser with WebAssembly. FastYoke's Studio Code tab is built on it:
the editor, its diagnostics, Format and Build all go through these
functions.

## Use

```ts
import { init, compile, edit, outline, spanToRange } from '@fastyoke/lang';

await init(); // once; fetches the module next to the package (Vite emits it as an asset)

const source = `app crm "CRM" {
  tagline "Track leads"
  category "Sales"
}

entity Lead {
  company: text required

  workflow {
    initial New
    states New, Won
    won: New -> Won
  }
}
`;

const result = compile(source);
if (result.ok) {
  result.doc.boards[0].states; // [{ name: 'New', is_initial: true }, { name: 'Won', is_initial: false }]
} else {
  for (const error of result.report.errors) {
    const { from, to } = spanToRange(source, error.span); // editor coordinates
    console.log(error.code, error.message, from, to);
  }
}

const edited = edit(source, { op: 'add_state', board: 'Lead', name: 'Lost', after: 'New' });
// edited.source differs from `source` only inside the op's spans

for (const item of outline(source).items) {
  console.log(item.kind, item.name, item.head, item.body);
}
```

### Loading the module

`init()` is idempotent and safe to call concurrently. With no argument it
loads the `.wasm` shipped next to `dist/`, resolved through
`import.meta.url`: a browser fetches it, Node 22.3+ reads it from disk. To
load it from elsewhere pass the bytes, a `WebAssembly.Module`, a `Response`
or a URL:

```ts
import { readFile } from 'node:fs/promises';
await init(await readFile(new URL('./fastyoke_lang_bg.wasm', import.meta.url)));
```

Every other function throws `NotInitialized` until `init()` has resolved.

With Vite, keep the package out of dependency pre-bundling so the module
URL stays relative to the package (`optimizeDeps.exclude: ['@fastyoke/lang']`).

### Spans

The language works in UTF-8 bytes; every `span` in a diagnostic, a splice or
an outline item is a byte range. Editors work in UTF-16 code units. Convert
with `spanToRange(src, span)` and `rangeToSpan(src, from, to)`, or build one
`OffsetMap(src)` and convert many spans of the same source.

## CodeMirror

`@fastyoke/lang/codemirror` is the editor support: highlighting, folding and
indentation from a tolerant Lezer grammar, and the compiler's diagnostics
through `@codemirror/lint`. The CodeMirror and Lezer packages are optional
peers, so an app that only compiles never installs them.

```ts
import { init } from '@fastyoke/lang';
import { yokeLanguage, yokeLinter } from '@fastyoke/lang/codemirror';

await init();
const extensions = [yokeLanguage(), yokeLinter({ delay: 250 })];
```

`yokeLanguage()` is a `LanguageSupport`; `yokeLinter()` compiles the document
after every change and marks each error at its range, and `yokeDiagnostics`
and `reportDiagnostics` are the same mapping without a view, for a Problems
panel that already holds a report. The grammar is deliberately not the
authority on what is valid: any token sequence parses, so an error node only
ever comes from an unbalanced delimiter, and it stays local. Reserved words
are keywords everywhere; contextual words are keywords only where the
language uses them (`tagline` at the start of a line, `text` after a field's
`:`, `notify` after `do`) and plain names elsewhere, so a guard's `when state
== "x"` is not lit up.

### Completions and snippets

`yokeLanguage()` also registers a completion source (turn it off with
`yokeLanguage({ completion: false })`); it shows wherever an
`autocompletion()` extension is installed, as CodeMirror's basic setup does.
Everything it offers is deterministic and read from the syntax tree, so it
works while the source does not compile:

- **Snippets at the start of an item**, gated by clause position: `entity`,
  `page.detail`, `query` at the top level; `f.ref`, `f.money`, `wf` in an
  entity; `tr`, `tr.loop`, `tr.rework` in a workflow; `do.update`,
  `do.notify` in a transition body; `related`, `jobs`, `section` only on a
  detail page, `board`, `list` only on a list page. Stops that share a number
  are linked (this needs `allowMultipleSelections`, which the basic setup
  enables).
- **Closed choices mid-line**: field types after `name:`, the `on delete`
  policies, currencies after `money`, effect verbs after `do`, `on`/`off`,
  tiers. Where the language has no default (`on delete`, a currency) the
  snippet leaves the stop empty and the list opens when the cursor lands on
  it, so the policy is picked rather than defaulted.
- **Names the source declares**: entities after `ref`/`over`/`detail`/`count(`,
  the enclosing workflow's states in a transition, the entity's fields after
  `requires`, `field` and in `columns [ … ]`, its events after `event`, pages
  in `nav` (never a detail template), queries after `from`, and seed rows in
  a seed row's values.

The table is plain data (`YOKE_SNIPPETS`, `snippetsFor(context)`,
`expandSnippet(snippet, fill?)`) for other editors to reuse. Each snippet is
shaped so the lints it lists in `preempts` cannot fire: a self-loop comes
with its bound, a query with its `limit`, an `update` with its `where`.
`test/snippets.test.ts` places every snippet in a host app at each position
it is offered in, then compiles and lints the result.

The parser is generated from `grammar/yoke.grammar` by
`scripts/build-grammar.mjs` (`npm run -w @fastyoke/lang build:grammar`, also
run by `prebuild`); the generated `src/yoke.parser.js` is committed and a
test checks it is current.

## API

| Function | Returns |
| --- | --- |
| `init(input?)` | `Promise<void>`; loads the module once |
| `languageVersion()` | the language version the module compiles, e.g. `"1.0"` |
| `parse(src)` | `Diagnostic[]`: syntax errors, empty when clean |
| `compile(src)` | `{ ok: true, doc }` in canonical form, or `{ ok: false, report }` |
| `decompile(doc)` | the canonical source of a compiled document; throws `LangError` otherwise |
| `fmt(src)` | `{ ok: true, source }` in the canonical layout, or `{ ok: false, report }` for a source with syntax errors |
| `edit(src, op)` | `{ ok: true, source }` with no byte changed outside the op's spans, or `{ ok: false, error }` |
| `plan(src, op)` | `{ ok: true, splices }`: what `edit` would change, ascending |
| `outline(src)` | every declaration and selectable item with `head` and `body` spans |
| `lint(src, profile?)` | the ruleset (`fastyoke-rules`) over a source that compiles: `{ ok: true, engine, ruleset_version, profile, findings }` with each finding's source `span` where the outline names its subject; `{ ok: false, report }` for a source that does not compile. `profile` defaults to `draft` (the editor's: errors become warnings except the three the canvas cannot render past) |
| `lintDoc(doc, profile?)` | the same report over a compiled document, without spans; `profile` defaults to `tenant` (an install's) |
| `spanToRange`, `rangeToSpan`, `OffsetMap` | byte spans to and from UTF-16 ranges |
| `listPatterns()` | every pattern's `id`, `title`, `summary` and typed `params` (see Patterns) |
| `planPattern(src, id, params?)` | `{ ok: true, steps }`: the edit ops a pattern would apply, or `{ ok: false, diagnostics }` |
| `applyPattern(src, id, params?)` | `{ ok: true, source, steps }` with every step applied and the result compiling, or `{ ok: false, diagnostics }` and nothing changed |
| `nounForms(noun, plural?)`, `eventFor(state)`, `humanize(name)` | the deterministic naming the patterns use |
| `fixesFor(src, profile?)` | a `Fix` for every fixable lint finding: `{ rule, subject, automatic, options: [{ label, steps }], hint? }` |
| `applyFix(src, fix, option?)` | one option of a fix applied, as `applyPattern` returns |
| `RECIPES`, `runRecipe(recipe, overrides?)` | the starter templates, and `{ ok: true, source, applied, remaining }` for building one (see Recipes) |
| `checkRecipe(value)` | why a JSON value is not a recipe; empty when it is one |
| `buildVertical(file)` | a Vertical Registry recipe (`backend/assets/yokes/vertical-recipes/`) built into its `.yoke` source and compiled snapshot; `npm run -w @fastyoke/lang build:verticals` writes them |
| `recipeFromAnswers(answers)`, `INTAKE_QUESTIONS` | the questionnaire: what it tracks, its stages, owner, sign-off, line items, history, demo rows → a recipe |
| `complete(src, profile?)` | `{ ok: true, source, applied, remaining }`: every automatic fix applied to a fixed point, the ones needing a decision left in `remaining` |

From `@fastyoke/lang/codemirror`: `yokeLanguage(config?)`, `yokeCompletionSource`, `YOKE_SNIPPETS`, `snippetsFor`, `expandSnippet`, `scopeAt`, `collectNames`, `yokeLanguageDefinition`, `yokeParser`, `yokeLinter(config?)`, `yokeDiagnostics(src, compile?)`, `reportDiagnostics(src, report)`.

The types (`CompiledDoc`, `Diagnostic`, `Report`, `EditOp`, `EditError`,
`Splice`, `Outline`, …) mirror the crate's serde shapes field for field.

## Patterns

A pattern adds several linked declarations in one step, through the same
formatting-preserving `edit` ops the canvas uses, so every byte it does not
name is left as written. It is a pure function of the source and its
parameters: no clock, no randomness, no model. It lands whole and compiling,
or it returns `template/*` diagnostics and changes nothing.

| Pattern | Adds |
| --- | --- |
| `record-crud` | an entity with its fields, a searchable list page, a detail template with a Details section, a nav entry |
| `lifecycle` | a workflow: states, a transition into each (named from a verb table: `Approved` → `approve`), a board, the workflow panel and an action per event; or, with `transitions`, the graph you draw (`lose: Proposal, Negotiation -> Lost requires reason`) |
| `assignment` | `owner: ref User on delete nullify`, an optional `requires owner` merged into an event's guard, a `my_<plural>` query and an "Assigned to me" list |
| `line-items` | a child entity with a cascading reference to its parent, its detail template, and a related list (with an optional `sum`) on the parent |
| `audit-trail` | an append-only `ledger` of the entity's events, a `do append` inside each transition, and a History list |
| `seed-lanes` | demo rows: one per state of the entity's workflow (a few plain rows without one), values from the field types, references to rows already seeded; always in `seed demo` |
| `approval` | Draft → Submitted → Approved / Rejected, an approver required before approving, and (by default) `revise: Rejected -> Draft` |
| `ledger-balance` | an append-only ledger of amounts against the entity, a `do append` inside an event (currency from the amount field), a related list with its total, and optionally a rollup of the balance |
| `evidence-gate` | child records (line items) that must exist before an event: the guard `when count(Child where parent == this) >= n` |
| `conversion` | `do spawn Target from this` inside an event, and a `converted_at` stamp |
| `aging` | a due date, an `overdue_<plural>` query, and an Overdue count and list on the list page |
| `dashboard` | a landing page with a count of each entity and each workflow's board, first in the nav and `home` |
| `reference-data` | a lookup entity whose values are `seed starter` rows (kept on uninstall), its list page, and optionally a reference to it from another entity |

```ts
const r = applyPattern(source, 'lifecycle', {
  entity: 'Ticket',
  states: ['New', 'Triage', 'InProgress', 'Resolved'],
});
if (r.ok) source = r.source;
else console.error(r.diagnostics); // e.g. template/already-applied
```

Diagnostic codes: `template/unknown-pattern`, `template/source-invalid`
(patterns apply to a source that compiles), `template/bad-param`,
`template/not-found`, `template/name-collision`, `template/already-applied`,
`template/not-applicable`, `template/guard-conflict`, `template/edit-failed`,
`template/compile-failed`. A `Cancelled` state is refused: cancelling is the
administrative override, not a workflow state. `test/patterns.test.ts`
builds a helpdesk from the five patterns against a golden file
(`UPDATE_GOLDEN=1` rewrites it) and checks that no step adds a lint finding.

## Fixes

Where a lint finding has a mechanical repair, `fixesFor` offers it as steps
of the pattern engine. A fix is `automatic` when there is one sensible repair
and nothing to decide; otherwise it lists `options`, or, with none, a `hint`.

| Rule | Fix |
| --- | --- |
| `fsm/non-pascal-state` | rename the state (seed rows follow) — automatic |
| `fsm/no-terminal` | make a state with no way out terminal — automatic when there is exactly one |
| `fsm/dead-end-state` | make it terminal, or send it back to the initial state — a choice |
| `fsm/unbounded-self-loop` | a hint only: the bound is the author's to choose |
| `page/detail-template-in-nav` | take it out of the nav — automatic |
| `page/entity-without-page` | a list page, a detail template and a nav entry — automatic |
| `page/empty-page` | a starter list or Details section — automatic |
| `query/unbounded-select` | `limit 50`, before any `offset` — automatic |
| `entity/pii-unmarked` | add `pii`, before a trailing comment — automatic |
| `entity/money-as-number` | `money <currency>` — a choice, no default |
| `seed/empty-lane` | a seed row with values from the field types (no clock) — automatic unless the state is an undecided dead end |

`complete` applies the automatic fixes one at a time, re-linting in between,
and never retries one that failed or left its finding, so it always stops;
completing its output again changes nothing. `test/fixes.test.ts` checks
that every option of every fix settles its own finding and adds none.

## Recipes

A recipe is an app written as pattern steps. `runRecipe` writes the `app`
header, applies each step in order, runs `complete`, and sets `home` to the
first page in the nav; a failing step comes back with its index. The starter
templates are recipes: `helpdesk`, `approvals`, `crm-lite` and
`asset-maintenance`. Each builds with no lint finding under the `tenant`
profile and a seeded job in every lane (`test/recipes.test.ts`, against the
golden files in `test/recipes/`).

```ts
const r = runRecipe(RECIPES.find((t) => t.id === 'helpdesk')!, { slug: 'support-desk', title: 'Support desk' });
```

## The module is a build product

`wasm/` is committed on purpose so that installing or building anything that
depends on this package needs no Rust toolchain. Rebuild it after any change
to `crates/fastyoke-lang` or `crates/fastyoke-lang-wasm`:

```sh
packages/lang/build.sh      # cargo build --profile wasm --target wasm32-unknown-unknown + wasm-bindgen
```

The script pins the `wasm-bindgen` CLI version (it must match the crate's
dependency exactly), fails above the size budget it declares, and remaps the
cargo home (`--remap-path-prefix`) so the bytes do not depend on where the
build ran. The `ci/lang-wasm` gate rebuilds the module with the same pins,
byte-compares it with the committed one, and runs the tests below.

## Development

```sh
npm run -w @fastyoke/lang typecheck
npm run -w @fastyoke/lang test       # parity with the crate's corpus, fixtures and shipped sources
npm run -w @fastyoke/lang build      # dist/
```

## License

MIT
