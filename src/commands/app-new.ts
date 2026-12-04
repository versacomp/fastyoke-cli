import { access, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { RECIPES, checkRecipe, runRecipe, type Recipe, type RecipeApp } from '@fastyoke/lang';
import { ensureLang } from '../lang/load.js';

export interface AppNewOpts {
  /** A recipe JSON file to build instead of a built-in template. */
  recipe?: string;
  slug?: string;
  title?: string;
  /** The file to write (default `app.yoke`). */
  out?: string;
  /** Print the source instead of writing a file. */
  print: boolean;
  /** Overwrite an existing file. */
  force: boolean;
  cwd: string;
}

export interface AppNewResult {
  source: string;
  /** Set when a file was written. */
  wrote?: string;
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function templateList(): string {
  return RECIPES.map((r) => `  ${r.id.padEnd(18)} ${r.summary}`).join('\n');
}

async function loadRecipe(template: string | undefined, opts: AppNewOpts, cwd: string): Promise<Recipe> {
  if (opts.recipe) {
    let value: unknown;
    try {
      value = JSON.parse(await readFile(resolve(cwd, opts.recipe), 'utf8'));
    } catch (err) {
      throw new Error(`cannot read recipe ${opts.recipe}: ${err instanceof Error ? err.message : String(err)}`);
    }
    const problems = checkRecipe(value);
    if (problems.length > 0) {
      throw new Error(`${opts.recipe} is not a recipe: ${problems.map((p) => p.message).join('; ')}`);
    }
    return value as Recipe;
  }
  if (!template) throw new Error(`name a template or pass --recipe <file.json>. The templates:\n${templateList()}`);
  const recipe = RECIPES.find((r) => r.id === template);
  if (!recipe) throw new Error(`no template '${template}'. The templates:\n${templateList()}`);
  return recipe;
}

/**
 * `fy app new <template> [--slug s] [--title t] [-o file] [--print] [--force]`
 * — build a starter app from a template (or `--recipe file.json`): each
 * pattern step applied in order, then the automatic lint fixes. Writes
 * `app.yoke` by default and refuses to overwrite a file without `--force`.
 */
export async function runAppNew(opts: AppNewOpts, template?: string): Promise<AppNewResult> {
  const cwd = opts.cwd || process.cwd();
  const recipe = await loadRecipe(template, opts, cwd);
  const overrides: Partial<RecipeApp> = {};
  if (opts.slug) overrides.slug = opts.slug;
  if (opts.title) overrides.title = opts.title;
  await ensureLang();
  const result = runRecipe(recipe, overrides);
  if (!result.ok) {
    const lines = result.diagnostics.map(
      (d) => `  ${d.step === undefined ? '' : `step ${d.step + 1}: `}${d.code}: ${d.message}`,
    );
    throw new Error(`template ${recipe.id} did not build:\n${lines.join('\n')}`);
  }
  if (opts.print) {
    process.stdout.write(result.source);
    return { source: result.source };
  }
  const out = opts.out ?? 'app.yoke';
  const path = resolve(cwd, out);
  if (!opts.force && (await exists(path))) throw new Error(`${out} exists; pass --force to overwrite it, or -o another file`);
  await writeFile(path, result.source, 'utf8');
  process.stderr.write(`✓ wrote ${out} from the ${recipe.id} template (${recipe.steps.length} patterns)\n`);
  if (result.remaining.length > 0) {
    process.stderr.write(`  ${result.remaining.length} lint fix(es) need a decision: run \`fy app fix ${out}\`\n`);
  }
  return { source: result.source, wrote: path };
}

/** `fy app templates [--json]` — the starter templates. */
export function runAppTemplates(opts: { json: boolean }): readonly Recipe[] {
  if (opts.json) process.stdout.write(`${JSON.stringify(RECIPES, null, 2)}\n`);
  else process.stdout.write(`${templateList()}\n`);
  return RECIPES;
}
