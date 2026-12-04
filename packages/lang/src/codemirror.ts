// CodeMirror 6 support for the Yoke language: highlighting, folding and
// indentation from the tolerant Lezer grammar (grammar/yoke.grammar), and
// the compiler's diagnostics through @codemirror/lint. The grammar is not
// the authority on what is valid; `compile` is, and its report is what the
// linter shows. Spans come back from the compiler as UTF-8 byte offsets and
// are converted to editor positions here. Completions (the snippet table
// of snippets.ts, and names and closed choices mid-line) are gated by the
// same tree; see `yokeCompletionSource`.

import { snippetCompletion, startCompletion, completionStatus } from '@codemirror/autocomplete';
import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import {
  LRLanguage,
  LanguageSupport,
  delimitedIndent,
  foldInside,
  foldNodeProp,
  indentNodeProp,
  syntaxTree,
} from '@codemirror/language';
import { linter } from '@codemirror/lint';
import type { Diagnostic as LintDiagnostic } from '@codemirror/lint';
import type { EditorState, Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { styleTags, tags as t } from '@lezer/highlight';

import { collectNames, scopeAt } from './context.js';
import type { YokeNames, YokeScope } from './context.js';
import { compile } from './index.js';
import type { CompileResult } from './index.js';
import { OffsetMap } from './spans.js';
import type { Report } from './types.js';
import {
  CURRENCY_CHOICES,
  EFFECT_VERBS,
  FIELD_TYPES,
  ON_DELETE_CHOICES,
  snippetsFor,
} from './snippets.js';
import type { YokeSnippet } from './snippets.js';
import { parser } from './yoke.parser.js';

export { collectNames, scopeAt } from './context.js';
export type { EntityNames, Skip, Slice, YokeNames, YokeScope } from './context.js';
export {
  CURRENCY_CHOICES,
  EFFECT_VERBS,
  FIELD_TYPES,
  ON_DELETE_CHOICES,
  YOKE_SNIPPETS,
  expandSnippet,
  snippetsFor,
} from './snippets.js';
export type { SnippetContext, YokeSnippet } from './snippets.js';

/** The Lezer parser for Yoke, without CodeMirror props. */
export const yokeParser = parser;

/** The language definition: the parser with highlighting, indentation and folding props. */
export const yokeLanguageDefinition = LRLanguage.define({
  name: 'yoke',
  parser: parser.configure({
    props: [
      // A word group wraps an unstyled keyword token, so each rule is opaque
      // (`!`): the group's style covers the token instead of yielding to it.
      styleTags({
        'DeclKeyword!': t.definitionKeyword,
        'DoKeyword!': t.keyword,
        'ControlKeyword!': t.controlKeyword,
        'QueryKeyword!': t.keyword,
        'HeadWord!': t.keyword,
        'ClauseWord!': t.keyword,
        'EffectVerb!': t.keyword,
        'LogicOp!': t.logicOperator,
        'Bool!': t.bool,
        'Null!': t.null,
        'Self!': t.self,
        'TypeWord!': t.typeName,
        'DefName!': t.definition(t.variableName),
        'FieldName!': t.propertyName,
        BacktickName: t.variableName,
        String: t.string,
        UnterminatedString: t.string,
        RawString: t.special(t.string),
        Number: t.number,
        Duration: t.number,
        Color: t.color,
        IdPin: t.labelName,
        LineComment: t.lineComment,
        DocComment: t.docComment,
        BlockComment: t.blockComment,
        Arrow: t.operator,
        CompareOp: t.compareOperator,
        ArithOp: t.arithmeticOperator,
        Eq: t.definitionOperator,
        Bang: t.logicOperator,
        '( )': t.paren,
        '[ ]': t.squareBracket,
        '{ }': t.brace,
        ',': t.separator,
        ':': t.punctuation,
        '.': t.derefOperator,
      }),
      indentNodeProp.add({
        Body: delimitedIndent({ closing: '}' }),
        Bracket: delimitedIndent({ closing: ']' }),
        Paren: delimitedIndent({ closing: ')' }),
      }),
      foldNodeProp.add({
        Body: foldInside,
        Bracket: foldInside,
        Paren: foldInside,
      }),
    ],
  }),
  languageData: {
    commentTokens: { line: '//', block: { open: '/*', close: '*/' } },
    closeBrackets: { brackets: ['(', '[', '{', '"', '`'] },
    indentOnInput: /^\s*[}\])]$/,
  },
});

/** Options of `yokeLanguage`. */
export interface YokeLanguageConfig {
  /**
   * Register `yokeCompletionSource` as the language's completion source and
   * open the choice list when the cursor lands on a closed choice (default
   * true). Completions show only where an `autocompletion()` extension is
   * installed, as CodeMirror's basic setup does.
   */
  completion?: boolean;
}

/**
 * The language as an editor extension: highlighting, folding, indentation,
 * bracket data and, unless turned off, completions.
 */
export function yokeLanguage(config: YokeLanguageConfig = {}): LanguageSupport {
  const support =
    config.completion === false
      ? []
      : [
          yokeLanguageDefinition.data.of({ autocomplete: yokeCompletionSource }),
          openChoicesOnArrival,
        ];
  return new LanguageSupport(yokeLanguageDefinition, support);
}

// ── completion ─────────────────────────────────────────────────────────

/** Built-in sources a query may read besides the app's entities. */
const BUILTIN_SOURCES = ['jobs', 'event_log', 'fsm_schemas'];

/** Where the language has no default: the choice list opens when the cursor arrives. */
const CHOICE_AT_CURSOR = [/\bon\s+delete\s+$/, /:\s*money\s+$/];

function snippetOption(s: YokeSnippet): Completion {
  return snippetCompletion(s.template, {
    label: s.label,
    detail: s.detail,
    type: 'keyword',
    boost: 1,
  });
}

/** Options in their declared order (the language's, or the source's), not alphabetical. */
function words(list: readonly string[], type: string, detail?: string): Completion[] {
  return list.map((label, i) => ({ label, type, detail, boost: -i / list.length }));
}

/** The closed-set or name completions for the text before the cursor on its line, if any. */
function valueOptions(before: string, scope: YokeScope, names: YokeNames): Completion[] | null {
  const entity = scope.entity ? names.entities.get(scope.entity) : undefined;
  const entities = () => words([...names.entities.keys()], 'class', 'entity');
  const queries = () => words(names.queries, 'function', 'query');
  const fieldsOf = (name?: string) =>
    words(
      (name ? names.entities.get(name) : entity)?.fields.filter((f) => f !== 'workflow') ?? [],
      'property',
      'field',
    );
  const states = () => words(entity?.states ?? [], 'enum', 'state');
  const test = (re: RegExp) => re.test(before);

  if (test(/\bon\s+delete\s+\w*$/)) return words(ON_DELETE_CHOICES, 'keyword', 'on delete');
  if (scope.context === 'entity') {
    if (test(/:\s*money\s+\w*$/)) return words(CURRENCY_CHOICES, 'constant', 'currency');
    if (test(/^\s*[\w`]+\s*:\s*\w*$/)) return words(FIELD_TYPES, 'type', 'type');
  }
  if (scope.context === 'transition' && test(/^\s*do\s+\w*$/))
    return words(EFFECT_VERBS, 'keyword', 'effect');
  if (scope.context === 'top') {
    if (test(/^\s*nav\s*\[[^\]]*?\w*$/) || test(/^\s*home\s+\w*$/)) {
      // A detail template never goes in nav (`page/detail-template-in-nav`).
      const pages = [...names.pages].filter(([, kind]) => kind !== 'detail').map(([slug]) => slug);
      return words(pages, 'variable', 'page');
    }
    if (test(/^\s*page\s+[\w`-]+\s+(?:"[^"]*"\s+)?\w*$/))
      return words(['list', 'detail', 'custom'], 'keyword', 'page kind');
    if (test(/\bselect\b.*\bfrom\s+\w*$/))
      return [...entities(), ...words(BUILTIN_SOURCES, 'class', 'built-in')];
  }
  if (scope.context === 'app') {
    if (test(/^\s*tier\s+\w*$/)) return words(['free', 'pro_trial', 'paid'], 'keyword', 'tier');
    if (test(/\bmode\s+\w*$/)) return words(['light', 'dark', 'system'], 'keyword', 'mode');
  }
  if (test(/\b(?:search|updated)\s+\w*$/)) return words(['on', 'off'], 'keyword');
  if (test(/\bhide\s+\w*$/)) return words(['terminal'], 'keyword');
  if (test(/\b(?:stat|chart|list)\b.*\bfrom\s+\w*$/)) return queries();
  if (test(/\bevent\s+\w*$/)) return words(entity?.events ?? [], 'function', 'event');
  if (test(/\b(?:columns|summary)\s*\[[^\]]*?\w*$/)) {
    const subject = /^\s*(?:list|board|related)\s+([\w`]+)/.exec(before)?.[1];
    return fieldsOf(subject && names.entities.has(subject) ? subject : undefined);
  }
  if (test(/^\s*field\s+\w*$/)) return fieldsOf();
  if (scope.context === 'workflow') {
    if (test(/\b(?:requires|when)\b/)) return fieldsOf();
    if (!test(/^\s*states\b/) && test(/(?:->|:|,|\binitial|\bterminal)\s*\w*$/)) return states();
  }
  if (scope.context === 'seed') {
    const rowEntity = /^\s*([\w`]+)\s/.exec(before)?.[1];
    if (test(/\bstate\s+\w*$/))
      return words(names.entities.get(rowEntity ?? '')?.states ?? [], 'enum', 'state');
    if (test(/[{,]\s*[\w`]+\s*:\s*\w*$/)) return words(names.seedKeys, 'variable', 'seed row');
    if (test(/[{,]\s*\w*$/)) return fieldsOf(rowEntity);
  }
  if (
    !test(/\bspawn\b/) &&
    test(
      /\b(?:ref|over|detail|list|board|related|spawn|append|update|delete|recompute|from)\s+\w*$/,
    )
  ) {
    return entities();
  }
  if (test(/\b(?:count|sum|avg|min|max)\(\s*\w*$/)) return entities();
  if (test(/\bscript\s+\w*$/)) return words(names.scripts, 'function', 'script');
  if (test(/\brule\s+\w*$/)) return words(names.rules, 'function', 'rule');
  return null;
}

/**
 * Completions for a Yoke document. At the start of an item: the snippets of
 * the clause position (a detail page offers `related`, a list page does not;
 * a transition body offers the `do` lines). Mid-line: the closed choices the
 * position admits (field types, `on delete` policies, currencies, effect
 * verbs, `on`/`off`) and the names the source declares (entities, fields,
 * states, events, pages, queries, seed rows), read from the syntax tree.
 */
export function yokeCompletionSource(context: CompletionContext): CompletionResult | null {
  const { state, pos } = context;
  const line = state.doc.lineAt(pos);
  const before = line.text.slice(0, pos - line.from);
  const slice = (from: number, to: number) => state.sliceDoc(from, to);
  const tree = syntaxTree(state);
  const scope = scopeAt(tree, slice, pos);
  const names = () => collectNames(tree, slice, { from: line.from, to: line.to });

  const trigger = /[\w.]*$/.exec(before)?.[0] ?? '';
  if (before.slice(0, before.length - trigger.length).trim() === '') {
    if ((trigger === '' && !context.explicit) || scope.context === 'other') return null;
    const options = snippetsFor(scope.context).map(snippetOption);
    if (scope.context === 'seed')
      options.push(...words([...names().entities.keys()], 'class', 'entity'));
    return { from: pos - trigger.length, options, validFor: /^[\w.]*$/ };
  }

  const word = /[\w`]*$/.exec(before)?.[0] ?? '';
  // Before a word is started, only a closed choice opens by itself (see
  // `openChoicesOnArrival`); names wait for a keystroke or an explicit ask.
  if (word === '' && !context.explicit && !CHOICE_AT_CURSOR.some((re) => re.test(before)))
    return null;
  // A name already typed out in full needs no list of itself.
  const options = valueOptions(before, scope, names())?.filter((o) => o.label !== word);
  if (!options || options.length === 0) return null;
  return { from: pos - word.length, options, validFor: /^[\w`]*$/ };
}

/** Whether the text before the cursor ends at a closed choice with nothing typed yet. */
function atChoice(state: EditorState): boolean {
  const sel = state.selection.main;
  if (!sel.empty) return false;
  const line = state.doc.lineAt(sel.head);
  const before = line.text.slice(0, sel.head - line.from);
  return CHOICE_AT_CURSOR.some((re) => re.test(before));
}

/**
 * Open the completion list when the cursor lands on a closed choice (a
 * snippet's `on delete` or currency stop, or typing `on delete `), so the
 * policy is picked rather than defaulted.
 */
const openChoicesOnArrival = EditorView.updateListener.of((update) => {
  if (!update.selectionSet || !atChoice(update.state) || completionStatus(update.state) !== null)
    return;
  if (
    atChoice(update.startState) &&
    update.startState.selection.main.head === update.state.selection.main.head
  )
    return;
  const { view } = update;
  queueMicrotask(() => {
    if (atChoice(view.state) && completionStatus(view.state) === null) startCompletion(view);
  });
});

/** A compiler report as lint diagnostics of `src`, with editor positions. */
export function reportDiagnostics(src: string, report: Report): LintDiagnostic[] {
  const map = new OffsetMap(src);
  return report.errors.map((error) => {
    const { from, to } = map.toRange(error.span);
    return { from, to, severity: 'error', source: error.code, message: error.message };
  });
}

/** Compile `src` and return its errors as lint diagnostics (none when it compiles). */
export function yokeDiagnostics(
  src: string,
  compileFn: (src: string) => CompileResult = compile,
): LintDiagnostic[] {
  const result = compileFn(src);
  return result.ok ? [] : reportDiagnostics(src, result.report);
}

/** Options of `yokeLinter`. */
export interface YokeLinterConfig {
  /** The compiler to run; defaults to the module's `compile`. */
  compile?: (src: string) => CompileResult;
  /** Milliseconds of quiet before the document is compiled again (default 250). */
  delay?: number;
}

/**
 * A linter that compiles the document after every change (debounced) and
 * marks each error at its range. Requires `init()` to have resolved before
 * the first lint runs.
 */
export function yokeLinter(config: YokeLinterConfig = {}): Extension {
  const compileFn = config.compile ?? compile;
  return linter((view) => yokeDiagnostics(view.state.doc.toString(), compileFn), {
    delay: config.delay ?? 250,
  });
}
