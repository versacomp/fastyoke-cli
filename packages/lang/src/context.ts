// Where a cursor is in a Yoke source, and which names the source declares,
// read from the tolerant Lezer tree (grammar/yoke.grammar) alone. This is
// what the editor's completions are gated and filled by. It runs on every
// keystroke without the compiler, so it works on a source that does not
// compile yet; it only has to be right about the shapes the grammar sees
// (a body's header line, a declaration's name), never about validity.

import type { SyntaxNode, Tree } from '@lezer/common';

import type { SnippetContext } from './snippets.js';

/** Read a range of the document. */
export type Slice = (from: number, to: number) => string;

/** The clause position around a cursor. */
export interface YokeScope {
  /** The innermost body's kind, or `other` for one no snippet targets. */
  context: SnippetContext | 'other';
  /**
   * The entity in scope: the entity being declared around a field,
   * workflow or transition, or a page's subject entity.
   */
  entity?: string;
}

/** What one entity declares. */
export interface EntityNames {
  fields: string[];
  states: string[];
  events: string[];
}

/** The names a source declares, in source order. */
export interface YokeNames {
  entities: Map<string, EntityNames>;
  /** Page slugs with their kind (`list`, `detail`, `custom`, or `''` when missing). */
  pages: Map<string, string>;
  queries: string[];
  scripts: string[];
  rules: string[];
  /** Seed row keys, e.g. `acme` in `Account acme { … }`. */
  seedKeys: string[];
}

/** A string literal's contents replaced by nothing, so words inside titles are not read as keywords. */
function blankStrings(text: string): string {
  return text.replace(/"(?:[^"\\\n]|\\.)*"?/g, '""');
}

function words(header: string): string[] {
  return blankStrings(header)
    .split(/[\s{]+/)
    .filter((w) => w !== '' && w !== '""');
}

/** A page header's kind and subject entity: `page slug ["Title"] kind [Entity]`. */
function pageKindAndEntity(header: string): { kind?: string; entity?: string } {
  const ws = words(header);
  const at = ws.findIndex((w, i) => i >= 2 && (w === 'list' || w === 'detail' || w === 'custom'));
  if (at < 0) return {};
  const entity = ws[at + 1];
  return { kind: ws[at], entity: entity && /^[A-Za-z_`]/.test(entity) ? entity : undefined };
}

/** The header of the item a body belongs to: its text from the item's start up to the `{`. */
function bodyHeader(body: SyntaxNode, slice: Slice): string {
  const group = body.parent;
  const item = group?.parent;
  if (!group || !item) return '';
  return slice(item.from, group.from);
}

/** Whether `pos` is inside `body`, between its braces. */
function inside(body: SyntaxNode, pos: number): boolean {
  if (pos <= body.from) return false;
  const closed = body.lastChild?.name === '}' && body.to - body.from > 1;
  return closed ? pos < body.to : pos <= body.to;
}

/** The bodies around `pos`, innermost first. */
function enclosingBodies(tree: Tree, pos: number): SyntaxNode[] {
  const bodies: SyntaxNode[] = [];
  for (let node: SyntaxNode | null = tree.resolveInner(pos, -1); node; node = node.parent) {
    if (node.name === 'Body' && inside(node, pos)) bodies.push(node);
  }
  return bodies;
}

function classify(header: string): { context: SnippetContext | 'other'; entity?: string } {
  const text = blankStrings(header).trim();
  if (/^[\w`-]+\s*:/.test(text) && text.includes('->')) return { context: 'transition' };
  const ws = words(text);
  switch (ws[0]) {
    case 'app':
      return { context: 'app' };
    case 'entity':
      return { context: 'entity', entity: ws[1] };
    case 'workflow':
      return { context: 'workflow' };
    case 'section':
      return { context: 'section' };
    case 'seed':
      return { context: 'seed' };
    case 'page': {
      const { kind, entity } = pageKindAndEntity(header);
      if (kind === 'list') return { context: 'page-list', entity };
      if (kind === 'detail') return { context: 'page-detail', entity };
      return { context: 'other', entity };
    }
    default:
      return { context: 'other' };
  }
}

/** The clause position at `pos` and the entity in scope there. */
export function scopeAt(tree: Tree, slice: Slice, pos: number): YokeScope {
  const [innermost, ...outer] = enclosingBodies(tree, pos);
  if (!innermost) return { context: 'top' };
  let inner = classify(bodyHeader(innermost, slice));
  const [parent] = outer;
  if (
    inner.context === 'other' &&
    parent &&
    classify(bodyHeader(parent, slice)).context === 'seed'
  ) {
    // A seed row's `{ … }` values: still the seed, about the row's entity.
    inner = { context: 'seed', entity: words(bodyHeader(innermost, slice))[0] };
  }
  let entity = inner.entity;
  for (const body of outer) {
    if (entity !== undefined) break;
    entity = classify(bodyHeader(body, slice)).entity;
  }
  return { context: inner.context, entity };
}

// ── names ────────────────────────────────────────────────────────────

/** The node an `Item` wraps (`HeadItem` or `FieldItem`). */
function itemOf(node: SyntaxNode): SyntaxNode | null {
  return node.name === 'Item' ? node.firstChild : null;
}

function childNamed(node: SyntaxNode, name: string): SyntaxNode | null {
  for (let c = node.firstChild; c; c = c.nextSibling) if (c.name === name) return c;
  return null;
}

/** The body a head item ends with, if any. */
function bodyOf(item: SyntaxNode): SyntaxNode | null {
  for (let c = item.lastChild; c; c = c.prevSibling) {
    if (c.name === 'Group') return c.firstChild?.name === 'Body' ? c.firstChild : null;
  }
  return null;
}

/** A range whose items are left out of the names, e.g. the line being typed. */
export interface Skip {
  from: number;
  to: number;
}

/** The items of a body, unwrapped, less those starting in `skip`. */
function itemsOf(body: SyntaxNode, skip?: Skip): SyntaxNode[] {
  const items: SyntaxNode[] = [];
  for (let c = body.firstChild; c; c = c.nextSibling) {
    const item = itemOf(c);
    if (item && !(skip && item.from >= skip.from && item.from <= skip.to)) items.push(item);
  }
  return items;
}

/** The word tokens of an item's line, outside any group. */
function lineWords(item: SyntaxNode, slice: Slice): { name: string; text: string }[] {
  const out: { name: string; text: string }[] = [];
  for (let c = item.firstChild; c; c = c.nextSibling) {
    if (c.name === 'Group') break;
    out.push({ name: c.name, text: slice(c.from, c.to) });
  }
  return out;
}

function pushNew(list: string[], name: string): void {
  if (name && !list.includes(name)) list.push(name);
}

const isName = (w: { name: string; text: string }): boolean =>
  w.name === 'Identifier' || w.name === 'BacktickName';

function entityNames(body: SyntaxNode, slice: Slice, skip?: Skip): EntityNames {
  const names: EntityNames = { fields: [], states: [], events: [] };
  for (const item of itemsOf(body, skip)) {
    if (item.name === 'FieldItem') {
      const key = childNamed(item, 'FieldName');
      if (key) pushNew(names.fields, slice(key.from, key.to));
      continue;
    }
    const head = item.firstChild;
    if (head?.name !== 'DeclKeyword' || slice(head.from, head.to) !== 'workflow') continue;
    const wf = bodyOf(item);
    if (!wf) continue;
    for (const line of itemsOf(wf, skip)) {
      const ws = lineWords(line, slice);
      if (line.name === 'FieldItem') {
        // `event: A, B -> C …`: the key is the event; names up to the first
        // keyword after the arrow are states.
        pushNew(names.events, ws[0]?.text ?? '');
        let afterArrow = false;
        for (const w of ws.slice(2)) {
          if (w.name === 'Arrow') afterArrow = true;
          else if (isName(w)) pushNew(names.states, w.text);
          else if (afterArrow || w.name !== ',') break;
        }
      } else if (ws[0] && ['initial', 'states', 'terminal'].includes(ws[0].text)) {
        for (const w of ws.slice(1)) if (isName(w)) pushNew(names.states, w.text);
      }
    }
  }
  return names;
}

/**
 * Every name the source declares, from the syntax tree. Items starting in
 * `skip` are left out, so a half-typed line does not offer its own words.
 */
export function collectNames(tree: Tree, slice: Slice, skip?: Skip): YokeNames {
  const names: YokeNames = {
    entities: new Map(),
    pages: new Map(),
    queries: [],
    scripts: [],
    rules: [],
    seedKeys: [],
  };
  for (let top = tree.topNode.firstChild; top; top = top.nextSibling) {
    const item = itemOf(top);
    if (!item || item.name !== 'HeadItem') continue;
    if (skip && item.from >= skip.from && item.from <= skip.to) continue;
    const head = item.firstChild;
    if (head?.name !== 'DeclKeyword') continue;
    const keyword = slice(head.from, head.to);
    const defName = childNamed(item, 'DefName');
    const name = defName ? slice(defName.from, defName.to) : '';
    const body = bodyOf(item);
    switch (keyword) {
      case 'entity':
        if (name && !names.entities.has(name)) {
          names.entities.set(
            name,
            body ? entityNames(body, slice, skip) : { fields: [], states: [], events: [] },
          );
        }
        break;
      case 'page':
        if (name)
          names.pages.set(
            name,
            pageKindAndEntity(slice(item.from, body?.from ?? item.to)).kind ?? '',
          );
        break;
      case 'query':
        pushNew(names.queries, name);
        break;
      case 'script':
        pushNew(names.scripts, name);
        break;
      case 'rule':
        pushNew(names.rules, name);
        break;
      case 'seed':
        if (!body) break;
        for (const row of itemsOf(body, skip)) {
          const [kind, key] = lineWords(row, slice);
          if (kind && key && isName(kind) && isName(key)) pushNew(names.seedKeys, key.text);
        }
        break;
      default:
        break;
    }
  }
  return names;
}
