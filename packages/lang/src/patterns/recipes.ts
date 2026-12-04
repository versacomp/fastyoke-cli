// Recipes: an app as a list of pattern steps. A starter template is a recipe,
// not a finished file, so improving a pattern improves every template that
// uses it, and the recipe itself says how the app was built. Running one
// writes the `app` header, applies each step in order, finishes with
// `complete` (the automatic lint fixes) and sets `home` to the first page in
// the nav. It is deterministic like its parts: the same recipe gives the
// same bytes.

import { outline } from '../index.js';
import { OffsetMap } from '../spans.js';
import { PATTERNS } from './catalog.js';
import { planWith, runSteps, type PatternDiagnostic } from './engine.js';
import { complete, type AppliedFix, type Fix } from './fixes.js';

/** The `app` header a recipe writes. */
export interface RecipeApp {
  /** The app's slug, written backticked so it is taken verbatim. */
  slug: string;
  title: string;
  tagline: string;
  category: string;
  icon: string;
}

/** One step: a pattern and its parameters. */
export interface RecipeStep {
  pattern: string;
  params?: Readonly<Record<string, unknown>>;
}

/** An app as pattern steps. */
export interface Recipe {
  id: string;
  title: string;
  summary: string;
  app: RecipeApp;
  steps: readonly RecipeStep[];
  /** Apply the automatic lint fixes at the end (default true). */
  complete?: boolean;
}

/** A diagnostic of a recipe run: the pattern's, with the step it came from. */
export interface RecipeDiagnostic extends PatternDiagnostic {
  /** Zero-based step index, when a step failed. */
  step?: number;
}

/** The result of `runRecipe`. */
export type RunRecipeResult =
  | {
      ok: true;
      source: string;
      /** The automatic fixes the final `complete` applied. */
      applied: AppliedFix[];
      /** The fixes that still need a decision. */
      remaining: Fix[];
    }
  | { ok: false; diagnostics: RecipeDiagnostic[] };

const SLUG = /^[a-z][a-z0-9_-]*$/;
const ICON = /^[a-z][a-z0-9-]*$/;

const quote = (text: string) => `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/** The `app` header of a recipe. */
function header(app: RecipeApp): string {
  return [
    `app \`${app.slug}\` ${quote(app.title)} {`,
    `  tagline ${quote(app.tagline)}`,
    `  category ${quote(app.category)}`,
    `  icon ${app.icon}`,
    '}',
    '',
  ].join('\n');
}

/** `home <first nav page>` after the `nav` line, when there is a nav and no home. */
function withHome(source: string): string {
  const items = outline(source).items;
  const nav = items.find((i) => i.kind === 'nav');
  if (!nav || items.some((i) => i.kind === 'home')) return source;
  const map = new OffsetMap(source);
  const first = /\[\s*([\w`-]+)/.exec(
    source.slice(map.toRange(nav.head).from, map.toRange(nav.head).to),
  )?.[1];
  if (!first) return source;
  const at = map.toRange(nav.body).to;
  return `${source.slice(0, at)}\nhome ${first}${source.slice(at)}`;
}

/** Why `value` is not a recipe; empty when it is one. */
export function checkRecipe(value: unknown): RecipeDiagnostic[] {
  const bad = (message: string): RecipeDiagnostic[] => [{ code: 'template/bad-recipe', message }];
  if (typeof value !== 'object' || value === null) return bad('a recipe is an object');
  const r = value as Partial<Recipe>;
  for (const key of ['id', 'title', 'summary'] as const) {
    if (typeof r[key] !== 'string' || r[key] === '') return bad(`\`${key}\` is a non-empty string`);
  }
  const app = r.app;
  if (typeof app !== 'object' || app === null) return bad('`app` is an object');
  for (const key of ['slug', 'title', 'tagline', 'category', 'icon'] as const) {
    if (typeof app[key] !== 'string' || app[key] === '')
      return bad(`\`app.${key}\` is a non-empty string`);
  }
  if (!SLUG.test(app.slug)) return bad('`app.slug` is lowercase letters, digits, `-` and `_`');
  if (!ICON.test(app.icon)) return bad('`app.icon` is a lowercase icon name');
  if (!Array.isArray(r.steps) || r.steps.length === 0) return bad('`steps` is a non-empty list');
  for (const [i, step] of r.steps.entries()) {
    if (typeof step !== 'object' || step === null || typeof step.pattern !== 'string') {
      return [
        { code: 'template/bad-recipe', message: 'a step is `{ pattern, params? }`', step: i },
      ];
    }
    if (!PATTERNS.some((p) => p.id === step.pattern)) {
      return [
        { code: 'template/unknown-pattern', message: `no pattern \`${step.pattern}\``, step: i },
      ];
    }
    if (step.params !== undefined && (typeof step.params !== 'object' || step.params === null)) {
      return [{ code: 'template/bad-recipe', message: '`params` is an object', step: i }];
    }
  }
  if (r.complete !== undefined && typeof r.complete !== 'boolean')
    return bad('`complete` is true or false');
  return [];
}

/**
 * Build the app `recipe` describes, with `app` fields overridden by
 * `overrides` (a different slug or title for the same template). Stops at
 * the first step that fails, naming it. Requires `init()`.
 */
export function runRecipe(recipe: Recipe, overrides: Partial<RecipeApp> = {}): RunRecipeResult {
  const merged: Recipe = { ...recipe, app: { ...recipe.app, ...overrides } };
  const problems = checkRecipe(merged);
  if (problems.length > 0) return { ok: false, diagnostics: problems };
  let source = header(merged.app);
  for (const [i, step] of merged.steps.entries()) {
    const def = PATTERNS.find((p) => p.id === step.pattern);
    if (!def)
      return {
        ok: false,
        diagnostics: [{ code: 'template/unknown-pattern', message: step.pattern, step: i }],
      };
    const planned = planWith(def, source, step.params ?? {});
    const result = planned.ok ? runSteps(source, planned.steps) : planned;
    if (!result.ok) {
      return { ok: false, diagnostics: result.diagnostics.map((d) => ({ ...d, step: i })) };
    }
    source = result.source;
  }
  let applied: AppliedFix[] = [];
  let remaining: Fix[] = [];
  if (merged.complete !== false) {
    const done = complete(source);
    if (!done.ok) return { ok: false, diagnostics: done.diagnostics };
    source = done.source;
    applied = done.applied;
    remaining = done.remaining;
  }
  return { ok: true, source: withHome(source), applied, remaining };
}

// ── the starter templates ────────────────────────────────────────────

const helpdesk: Recipe = {
  id: 'helpdesk',
  title: 'Helpdesk',
  summary: 'Tickets from new to resolved, with owners, time entries and a history of every step.',
  app: {
    slug: 'helpdesk',
    title: 'Helpdesk',
    tagline: 'Tickets from new to resolved.',
    category: 'Support',
    icon: 'inbox',
  },
  steps: [
    {
      pattern: 'record-crud',
      params: {
        noun: 'ticket',
        fields: [
          'subject: text required label "Subject"',
          'description: longtext label "Description"',
          'priority: enum low, normal, high label "Priority"',
          'reporter_email: text pii label "Reporter email"',
        ],
      },
    },
    {
      pattern: 'lifecycle',
      params: { entity: 'Ticket', states: ['New', 'Triage', 'InProgress', 'Resolved'] },
    },
    { pattern: 'assignment', params: { entity: 'Ticket', event: 'start' } },
    {
      pattern: 'line-items',
      params: {
        parent: 'Ticket',
        noun: 'time entry',
        fields: [
          'description: text required label "Description"',
          'hours: number validate hours >= 0 "Hours cannot be negative." label "Hours"',
        ],
        sum: 'hours',
      },
    },
    { pattern: 'audit-trail', params: { entity: 'Ticket' } },
    { pattern: 'seed-lanes', params: { entity: 'Ticket' } },
  ],
};

const approvals: Recipe = {
  id: 'approvals',
  title: 'Approvals',
  summary:
    'Requests that are drafted, submitted and approved or rejected by an approver, with an audit trail.',
  app: {
    slug: 'approvals',
    title: 'Approvals',
    tagline: 'Ask, decide, and keep the record.',
    category: 'Operations',
    icon: 'check-circle',
  },
  steps: [
    {
      pattern: 'record-crud',
      params: {
        noun: 'request',
        fields: [
          'title: text required label "Title"',
          'amount: money USD label "Amount"',
          'justification: longtext required label "Justification"',
          'needed_by: date label "Needed by"',
        ],
      },
    },
    {
      pattern: 'lifecycle',
      params: {
        entity: 'Request',
        states: ['Draft', 'Submitted', 'Approved', 'Rejected'],
        terminal: ['Approved', 'Rejected'],
      },
    },
    { pattern: 'assignment', params: { entity: 'Request', field: 'approver', event: 'approve' } },
    { pattern: 'audit-trail', params: { entity: 'Request' } },
    { pattern: 'seed-lanes', params: { entity: 'Request' } },
  ],
};

const crmLite: Recipe = {
  id: 'crm-lite',
  title: 'CRM lite',
  summary: 'Accounts with their contacts, and deals that move from lead to won or lost.',
  app: {
    slug: 'crm-lite',
    title: 'CRM lite',
    tagline: 'Accounts, contacts and the deals between them.',
    category: 'Sales',
    icon: 'briefcase',
  },
  steps: [
    {
      pattern: 'record-crud',
      params: {
        noun: 'account',
        fields: [
          'name: text required label "Name"',
          'industry: enum software, retail, services label "Industry"',
        ],
      },
    },
    {
      pattern: 'line-items',
      params: {
        parent: 'Account',
        noun: 'contact',
        fields: [
          'name: text required label "Name"',
          'email: text pii label "Email"',
          'phone: text pii label "Phone"',
        ],
      },
    },
    {
      pattern: 'record-crud',
      params: {
        noun: 'deal',
        fields: [
          'title: text required label "Title"',
          'value: money USD label "Value"',
          'account: ref Account on delete restrict label "Account"',
        ],
      },
    },
    {
      pattern: 'lifecycle',
      params: {
        entity: 'Deal',
        states: ['Lead', 'Qualified', 'Proposal', 'Won', 'Lost'],
        terminal: ['Won', 'Lost'],
      },
    },
    { pattern: 'assignment', params: { entity: 'Deal', event: 'qualify' } },
    { pattern: 'seed-lanes', params: { entity: 'Account' } },
    { pattern: 'seed-lanes', params: { entity: 'Deal' } },
  ],
};

const assetMaintenance: Recipe = {
  id: 'asset-maintenance',
  title: 'Asset maintenance',
  summary:
    'Assets and the work orders raised against them, scheduled and completed by a technician.',
  app: {
    slug: 'asset-maintenance',
    title: 'Asset maintenance',
    tagline: 'Keep every asset running.',
    category: 'Operations',
    icon: 'wrench',
  },
  steps: [
    {
      pattern: 'record-crud',
      params: {
        noun: 'asset',
        fields: [
          'name: text required label "Name"',
          'serial_number: text label "Serial number"',
          'location: text label "Location"',
        ],
      },
    },
    {
      pattern: 'record-crud',
      params: {
        noun: 'work order',
        fields: [
          'summary: text required label "Summary"',
          'asset: ref Asset on delete restrict label "Asset"',
          'due: date label "Due"',
        ],
      },
    },
    {
      pattern: 'lifecycle',
      params: { entity: 'WorkOrder', states: ['Reported', 'Scheduled', 'InProgress', 'Completed'] },
    },
    { pattern: 'assignment', params: { entity: 'WorkOrder', field: 'technician', event: 'start' } },
    { pattern: 'audit-trail', params: { entity: 'WorkOrder' } },
    { pattern: 'seed-lanes', params: { entity: 'Asset' } },
    { pattern: 'seed-lanes', params: { entity: 'WorkOrder' } },
  ],
};

/** The starter templates, in gallery order. */
export const RECIPES: readonly Recipe[] = [helpdesk, approvals, crmLite, assetMaintenance];
