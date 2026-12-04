// Deterministic naming for the pattern engine: one noun ("work order")
// gives every spelling a pattern needs, and a target state gives the verb
// its event is named after. No guessing the author cannot see: plurals come
// from a short rule table and can always be overridden, and a state the verb
// table does not know gets `advance_to_<state>`.

/** Every spelling of one noun. */
export interface NounForms {
  /** `WorkOrder`: the entity name. */
  entity: string;
  /** `work_order`: a field or ref key. */
  field: string;
  /** `work_orders`: a plural key (a query name). */
  pluralField: string;
  /** `work-order`: a page slug. */
  slug: string;
  /** `work-orders`: the list page slug. */
  pluralSlug: string;
  /** `Work order`: the singular label. */
  singular: string;
  /** `Work orders`: the plural label. */
  plural: string;
}

/** Words whose plural no suffix rule gets right. */
const IRREGULAR: Record<string, string> = {
  person: 'people',
  child: 'children',
  man: 'men',
  woman: 'women',
  foot: 'feet',
  tooth: 'teeth',
  mouse: 'mice',
  goose: 'geese',
  analysis: 'analyses',
  criterion: 'criteria',
  datum: 'data',
  index: 'indices',
  matrix: 'matrices',
  vertex: 'vertices',
  quiz: 'quizzes',
};

/** Words that are their own plural. */
const UNCOUNTABLE = new Set([
  'evidence',
  'equipment',
  'information',
  'inventory',
  'feedback',
  'staff',
  'series',
  'species',
  'news',
  'software',
  'hardware',
  'personnel',
]);

/** The plural of one lowercase English word. */
export function pluralizeWord(word: string): string {
  const w = word.toLowerCase();
  if (UNCOUNTABLE.has(w)) return word;
  const irregular = IRREGULAR[w];
  if (irregular) return word[0] === word[0]?.toUpperCase() ? capitalize(irregular) : irregular;
  if (/[^aeiou]y$/i.test(word)) return `${word.slice(0, -1)}ies`;
  if (/(s|x|z|ch|sh)$/i.test(word)) return `${word}es`;
  if (/[^f]fe$/i.test(word)) return `${word.slice(0, -2)}ves`;
  if (/[^aeiouf]f$/i.test(word) && !/(roof|chief|belief|proof|chef)$/i.test(word)) {
    return `${word.slice(0, -1)}ves`;
  }
  return `${word}s`;
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * The words of a noun, lowercased: `"work order"`, `"WorkOrder"`,
 * `"work_order"` and `"work-order"` all give `["work", "order"]`.
 */
export function nounWords(noun: string): string[] {
  return noun
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[\s_\-]+/)
    .filter((w) => w !== '')
    .map((w) => w.toLowerCase());
}

/**
 * Every spelling of `noun`. The plural applies to the last word ("work
 * orders"); `plural` overrides it, written as words ("staff members").
 * Throws on a noun with no letters, or one that does not start with a letter.
 */
export function nounForms(noun: string, plural?: string): NounForms {
  const words = nounWords(noun);
  if (
    words.length === 0 ||
    !/^[a-z]/.test(words[0] ?? '') ||
    words.some((w) => !/^[a-z0-9]+$/.test(w))
  ) {
    throw new Error(`'${noun}' is not a noun made of letters and digits`);
  }
  const pluralWords = plural
    ? nounWords(plural)
    : [...words.slice(0, -1), pluralizeWord(words[words.length - 1] ?? '')];
  if (pluralWords.length === 0 || pluralWords.some((w) => !/^[a-z0-9]+$/.test(w))) {
    throw new Error(`'${plural ?? ''}' is not a plural made of letters and digits`);
  }
  return {
    entity: words.map(capitalize).join(''),
    field: words.join('_'),
    pluralField: pluralWords.join('_'),
    slug: words.join('-'),
    pluralSlug: pluralWords.join('-'),
    singular: capitalize(words.join(' ')),
    plural: capitalize(pluralWords.join(' ')),
  };
}

/** `InProgress` → `In progress`; `retry_count` → `Retry count`. */
export function humanize(name: string): string {
  return capitalize(nounWords(name).join(' '));
}

/** `InProgress` → `in_progress`. */
export function snake(name: string): string {
  return nounWords(name).join('_');
}

/**
 * The event that moves a record into a state, keyed by the target state's
 * snake form. A closed table: a state it does not know gets
 * `advance_to_<state>` (see `eventFor`), which reads plainly and can be
 * renamed.
 */
export const EVENT_VERBS: Readonly<Record<string, string>> = {
  submitted: 'submit',
  in_review: 'review',
  reviewed: 'review',
  review: 'review',
  approved: 'approve',
  rejected: 'reject',
  declined: 'decline',
  accepted: 'accept',
  triage: 'triage',
  triaged: 'triage',
  assigned: 'assign',
  scheduled: 'schedule',
  in_progress: 'start',
  started: 'start',
  active: 'activate',
  on_hold: 'hold',
  blocked: 'block',
  waiting: 'wait',
  pending: 'hold',
  ready: 'ready',
  qualified: 'qualify',
  contacted: 'contact',
  proposed: 'propose',
  proposal: 'propose',
  converted: 'convert',
  negotiation: 'negotiate',
  won: 'win',
  lost: 'lose',
  ordered: 'order',
  received: 'receive',
  packed: 'pack',
  shipped: 'ship',
  delivered: 'deliver',
  invoiced: 'invoice',
  sent: 'send',
  paid: 'pay',
  booked: 'book',
  confirmed: 'confirm',
  checked_in: 'check_in',
  checked_out: 'check_out',
  published: 'publish',
  archived: 'archive',
  resolved: 'resolve',
  verified: 'verify',
  tested: 'test',
  completed: 'complete',
  complete: 'complete',
  done: 'finish',
  closed: 'close',
  cancelled: 'cancel',
  canceled: 'cancel',
  expired: 'expire',
  returned: 'return',
  refunded: 'refund',
  open: 'open',
  reopened: 'reopen',
  draft: 'draft',
};

/** The event name for a transition into `state`: the table's verb, else `advance_to_<state>`. */
export function eventFor(state: string): string {
  return EVENT_VERBS[snake(state)] ?? `advance_to_${snake(state)}`;
}
