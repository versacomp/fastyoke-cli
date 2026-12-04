// Patterns: named, parameterised changes that add several linked Yoke
// declarations at once through the language's own edit ops. The public
// surface is data in, source out: list them, plan one (the steps it would
// take), or apply one.

import { PATTERNS } from './catalog.js';
import { planWith, runSteps } from './engine.js';
import type { ApplyPatternResult, PatternInfo, PlanPatternResult } from './engine.js';

export { lifecycleEdges } from './catalog.js';
export { RECIPES, checkRecipe, runRecipe } from './recipes.js';
export { buildVertical } from './vertical.js';
export type { BuildVerticalResult, VerticalRecipeFile } from './vertical.js';
export { INTAKE_QUESTIONS, recipeFromAnswers } from './intake.js';
export type { IntakeAnswers } from './intake.js';
export type { Recipe, RecipeApp, RecipeDiagnostic, RecipeStep, RunRecipeResult } from './recipes.js';
export { FIXABLE_RULES, applyFix, complete, fixesFor } from './fixes.js';
export type { AppliedFix, CompleteResult, Fix, FixOption } from './fixes.js';
export { readModel } from './engine.js';
export type {
  ApplyPatternResult,
  EntityModel,
  PageModel,
  ParamKind,
  ParamSpec,
  PatternDiagnostic,
  PatternInfo,
  PatternStep,
  PlanPatternResult,
  SourceModel,
  TransitionModel,
} from './engine.js';
export { EVENT_VERBS, eventFor, humanize, nounForms, pluralizeWord, snake } from './names.js';
export type { NounForms } from './names.js';

/** Every pattern's id, title, summary and parameters, in catalogue order. */
export function listPatterns(): PatternInfo[] {
  return PATTERNS.map(({ id, title, summary, params }) => ({ id, title, summary, params }));
}

function unknown(id: string) {
  return {
    ok: false as const,
    diagnostics: [
      {
        code: 'template/unknown-pattern',
        message: `no pattern \`${id}\`; the patterns are ${PATTERNS.map((p) => p.id).join(', ')}`,
      },
    ],
  };
}

/**
 * The steps pattern `id` would take on `source` with `params`, without
 * applying them. `source` must compile. Requires `init()`.
 */
export function planPattern(
  source: string,
  id: string,
  params: Readonly<Record<string, unknown>> = {},
): PlanPatternResult {
  const def = PATTERNS.find((p) => p.id === id);
  return def ? planWith(def, source, params) : unknown(id);
}

/**
 * Apply pattern `id` to `source`: every step or none, and the result
 * compiles. Deterministic: the same arguments give the same bytes.
 * Requires `init()`.
 */
export function applyPattern(
  source: string,
  id: string,
  params: Readonly<Record<string, unknown>> = {},
): ApplyPatternResult {
  const planned = planPattern(source, id, params);
  return planned.ok ? runSteps(source, planned.steps) : planned;
}
