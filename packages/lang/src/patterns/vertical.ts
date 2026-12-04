// Vertical recipes: a Vertical Registry entry (the Studio's "Start from a
// template" picker) written as a recipe instead of by hand. The registry is
// Rust and reads only the compiled snapshot (`<slug>.yoke.json` under
// `backend/assets/yokes/verticals/`), so nothing on the backend changes: the
// recipe (`backend/assets/yokes/vertical-recipes/<slug>.recipe.json`) is
// expanded here into the `.yoke` source and its snapshot, which are
// committed, and `test/verticals.test.ts` fails when they drift from it.
//
// Only pure-declarative verticals are recipes. An engine-backed vertical's
// value is its Rust modules, not its declarations, so it keeps its source.

import { compile, edit } from '../index.js';
import { runRecipe, type Recipe, type RecipeDiagnostic } from './recipes.js';

/** A Vertical Registry entry as a recipe. */
export interface VerticalRecipeFile {
  /** The recipe that builds the scaffold. `recipe.app.slug` is the vertical's slug. */
  recipe: Recipe;
  /** The registry card: `vertical.slug`, its longer tagline and the tier it recommends. */
  vertical: { slug: string; tagline: string; recommended_tier: { kind: string } };
  industries: string[];
  authors: string[];
  /** The app's tier, compiled form (`{ kind: "free" }`). */
  tier: { kind: string };
  /** The brand, compiled form (`{ primary, accent, mode }`). */
  brand: { primary: string; accent: string | null; mode: string };
}

/** The built vertical: the `.yoke` source and its compiled snapshot text. */
export type BuildVerticalResult =
  { ok: true; source: string; snapshot: string } | { ok: false; diagnostics: RecipeDiagnostic[] };

/** A JSON value as a Yoke literal, keys bare where they are plain names. */
function literal(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(literal).join(', ')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).map(
      ([k, v]) => `${/^[A-Za-z_][A-Za-z0-9_]*$/.test(k) ? k : JSON.stringify(k)}: ${literal(v)}`,
    );
    return `{ ${entries.join(', ')} }`;
  }
  return JSON.stringify(value);
}

/**
 * Build a vertical: run its recipe, give the app the registry's header
 * fields (first-party slug, industries, authors, tier, brand), and add the
 * `recipe` marker and the `extra { vertical: … }` card the registry reads.
 * The snapshot is the compiled document written the way every committed
 * snapshot is (`JSON.stringify(doc, null, 2)` and a newline).
 */
export function buildVertical(file: VerticalRecipeFile): BuildVerticalResult {
  const built = runRecipe(file.recipe);
  if (!built.ok) return built;
  let source = built.source;
  const ops = [
    { op: 'set_app_field', key: 'slug', value: `fastyoke.${file.recipe.app.slug}` },
    { op: 'set_app_field', key: 'industries', value: file.industries },
    { op: 'set_app_field', key: 'authors', value: file.authors },
    { op: 'set_app_field', key: 'tier', value: file.tier },
    { op: 'set_app_field', key: 'brand', value: file.brand },
  ] as const;
  for (const op of ops) {
    const r = edit(source, op);
    if (!r.ok)
      return {
        ok: false,
        diagnostics: [{ code: 'template/edit-failed', message: `${op.key}: ${r.error.message}` }],
      };
    source = r.source;
  }
  // The registry markers: no edit op writes them, so they go in before the
  // app block's closing brace.
  const close = source.indexOf('\n}\n');
  if (close < 0)
    return { ok: false, diagnostics: [{ code: 'template/edit-failed', message: 'no app block' }] };
  const markers = [
    `  recipe ${file.recipe.app.slug}`,
    `  extra ${literal({ vertical: file.vertical })}`,
  ].join('\n');
  source = `${source.slice(0, close)}\n${markers}${source.slice(close)}`;

  const compiled = compile(source);
  if (!compiled.ok) {
    return {
      ok: false,
      diagnostics: compiled.report.errors.map((e) => ({
        code: 'template/compile-failed',
        message: `${e.code}: ${e.message}`,
      })),
    };
  }
  return { ok: true, source, snapshot: `${JSON.stringify(compiled.doc, null, 2)}\n` };
}
