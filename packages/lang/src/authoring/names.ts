/** English plain names for the nine follow-up steps. The list translates these. */
export const STEP_PLAIN_NAMES: Record<string, string> = {
  UPDATE_ENTITY: 'Update the record',
  PROMOTE_FORM_TO_ENTITY: 'Turn a form answer into a record',
  ATTACH_FORM_SUBMISSION: 'Attach the form',
  SPAWN_JOB_FROM_FORM: 'Start a job from the form',
  WASM_EXECUTE: 'Run a script',
  ALGORITHM_EXECUTE: 'Run a calculation',
  BATCH_SPAWN: 'Start a job for each',
  WEBHOOK: 'Call another system',
  GENERATE_PUBLIC_LINK: 'Make a public link',
};

export const FOLLOW_UP_TYPES = Object.keys(STEP_PLAIN_NAMES);

/** The time-limit catalog. A subset of the follow-up steps. */
export const SLA_ACTION_TYPES = [
  'WEBHOOK',
  'UPDATE_ENTITY',
  'BATCH_SPAWN',
  'ALGORITHM_EXECUTE',
  'WASM_EXECUTE',
] as const;

export function stepPlainName(actionType: string): string {
  return STEP_PLAIN_NAMES[actionType] ?? actionType;
}

/**
 * What people see, stored as an `event_type`. Matches `^[a-z_][a-z0-9_]*$`.
 * Returns null when the words have no letters or digits.
 */
export function slugifyEvent(words: string): string | null {
  const stripped = words
    .toLowerCase()
    .trim()
    .replace(/['\u2019]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (stripped.length === 0) return null;
  if (/^[0-9]/.test(stripped)) return `_${stripped}`;
  return stripped;
}

export function disambiguateEvent(slug: string, taken: ReadonlySet<string>): string {
  if (!taken.has(slug)) return slug;
  let suffix = 2;
  while (taken.has(`${slug}_${suffix}`)) suffix += 1;
  return `${slug}_${suffix}`;
}

/** `begin_repair` → "Begin repair". First word capitalized, the rest lower. */
export function wordsForEvent(eventType: string): string {
  const tokens = eventType.split(/[_\s]+/).filter((token) => token.length > 0);
  if (tokens.length === 0) return eventType;
  return tokens
    .map((token, index) =>
      index === 0
        ? token.charAt(0).toUpperCase() + token.slice(1).toLowerCase()
        : token.toLowerCase(),
    )
    .join(' ');
}
