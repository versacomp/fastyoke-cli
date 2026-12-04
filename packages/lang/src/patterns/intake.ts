// The question tree: a short, fixed questionnaire whose answers map to
// pattern steps, so "describe your app" becomes a form rather than a prompt.
// Each answer adds one step; the result is an ordinary recipe, built by
// `runRecipe` like the starter templates. Deterministic: the same answers
// give the same recipe.

import { lifecycleEdges } from './catalog.js';
import { nounForms } from './names.js';
import type { Recipe, RecipeDiagnostic, RecipeStep } from './recipes.js';

/** The answers, one per question. */
export interface IntakeAnswers {
  /** The app's name, e.g. "IT helpdesk". */
  title: string;
  /** What you track, e.g. "ticket". */
  noun: string;
  /** The plural, when the default is wrong. */
  plural?: string;
  /** Its fields, as field lines; defaults to a required name. */
  fields?: readonly string[];
  /** The stages it moves through, first to last (PascalCase); none for a plain list. */
  stages?: readonly string[];
  /** Which stages are final; defaults to the last one. */
  terminal?: readonly string[];
  /** Does someone own each one? */
  owner?: boolean;
  /** Does it need sign-off before it is final? */
  approval?: boolean;
  /** What it is made of, e.g. "line item"; none when nothing. */
  lineItems?: string;
  /** Keep a history of every step? */
  audit?: boolean;
  /** Add demo rows (default true). */
  seed?: boolean;
}

/** The questions, in order, for a form to render. */
export const INTAKE_QUESTIONS: readonly {
  key: keyof IntakeAnswers;
  question: string;
  help?: string;
}[] = [
  { key: 'title', question: 'What is the app called?' },
  {
    key: 'noun',
    question: 'What does it track?',
    help: 'One thing, singular: "ticket", "work order"',
  },
  {
    key: 'fields',
    question: 'What do you record about each one?',
    help: 'One field per line: `due: date`',
  },
  {
    key: 'stages',
    question: 'Which stages does it move through?',
    help: 'First to last, e.g. New, Open, Done',
  },
  { key: 'terminal', question: 'Which stages are final?', help: 'Defaults to the last stage' },
  { key: 'owner', question: 'Does someone own each one?' },
  { key: 'approval', question: 'Does it need sign-off?' },
  { key: 'lineItems', question: 'Is it made of smaller items?', help: 'e.g. "line item", "task"' },
  { key: 'audit', question: 'Keep a history of every step?' },
  { key: 'seed', question: 'Add demo rows?' },
];

/** The stages an approval gets when none are given. */
const APPROVAL_STAGES = ['Draft', 'Submitted', 'Approved', 'Rejected'];

/** The recipe the answers describe, or why they do not describe one. */
export function recipeFromAnswers(
  answers: IntakeAnswers,
): { ok: true; recipe: Recipe } | { ok: false; diagnostics: RecipeDiagnostic[] } {
  const bad = (message: string) => ({
    ok: false as const,
    diagnostics: [{ code: 'template/bad-answer', message }],
  });
  const title = answers.title.trim();
  let slug: string;
  let noun: ReturnType<typeof nounForms>;
  try {
    slug = nounForms(title).slug;
  } catch {
    return bad('the app name needs to start with a letter');
  }
  try {
    noun = nounForms(answers.noun, answers.plural?.trim() || undefined);
  } catch (err) {
    return bad(err instanceof Error ? err.message : String(err));
  }

  let stages = [...(answers.stages ?? [])];
  let terminal =
    answers.terminal && answers.terminal.length > 0 ? [...answers.terminal] : undefined;
  if (answers.approval && stages.length === 0) {
    stages = APPROVAL_STAGES;
    terminal = ['Approved', 'Rejected'];
  }
  if (stages.length === 1) return bad('a workflow needs at least two stages');
  if (answers.audit && stages.length === 0)
    return bad('a history records the stages; add some, or leave it off');

  const fields =
    answers.fields && answers.fields.length > 0
      ? [...answers.fields]
      : ['name: text required label "Name"'];
  const steps: RecipeStep[] = [
    { pattern: 'record-crud', params: { noun: answers.noun, plural: answers.plural, fields } },
  ];
  if (stages.length > 0) {
    const params: Record<string, unknown> = { entity: noun.entity, states: stages };
    if (terminal) params.terminal = terminal;
    steps.push({ pattern: 'lifecycle', params });
    const edges = lifecycleEdges(stages, terminal ?? [stages[stages.length - 1] ?? '']);
    // The owner is required to start work (the first event); sign-off is
    // required before the first event into a final stage.
    if (answers.owner)
      steps.push({
        pattern: 'assignment',
        params: { entity: noun.entity, event: edges[0]?.event },
      });
    if (answers.approval) {
      const finish = edges.find((e) => (terminal ?? [stages[stages.length - 1]]).includes(e.to));
      steps.push({
        pattern: 'assignment',
        params: {
          entity: noun.entity,
          field: 'approver',
          event: finish?.event,
          mine: !answers.owner,
        },
      });
    }
  } else {
    if (answers.owner) steps.push({ pattern: 'assignment', params: { entity: noun.entity } });
    if (answers.approval)
      steps.push({
        pattern: 'assignment',
        params: { entity: noun.entity, field: 'approver', mine: false },
      });
  }
  if (answers.lineItems?.trim()) {
    steps.push({
      pattern: 'line-items',
      params: { parent: noun.entity, noun: answers.lineItems.trim() },
    });
  }
  if (answers.audit) steps.push({ pattern: 'audit-trail', params: { entity: noun.entity } });
  if (answers.seed !== false)
    steps.push({ pattern: 'seed-lanes', params: { entity: noun.entity } });

  return {
    ok: true,
    recipe: {
      id: slug,
      title,
      summary: `${noun.plural}${stages.length > 0 ? ` from ${stages[0]} to ${stages[stages.length - 1]}` : ''}.`,
      app: {
        slug,
        title,
        tagline: `Track ${noun.plural.toLowerCase()}${stages.length > 0 ? ' from start to finish' : ''}.`,
        category: 'Operations',
        icon: 'box',
      },
      steps,
    },
  };
}
