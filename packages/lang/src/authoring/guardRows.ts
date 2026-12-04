export type Combinator = 'ALL' | 'ANY';
export interface GuardRow { field: string; operator: GuardOperator; value?: unknown }
export type GuardOperator = '==' | '!=' | '>' | '>=' | '<' | '<=' | 'contains' | 'empty' | 'notEmpty';

// A reference to a named, separately-defined rule — e.g. `{"rule":"isVip"}` —
// rendered as a single condition row alongside field·op·value rows.
export interface RuleRefRow { type: 'ruleRef'; name: string }

export type ConditionRow = GuardRow | RuleRefRow;

export function isRuleRefRow(r: ConditionRow): r is RuleRefRow {
  return (r as RuleRefRow).type === 'ruleRef';
}

// A reference to a named rule at a field·op·VALUE row's *value* position —
// e.g. `field == {rule:"tier"}`. This marker lives inside `GuardRow.value`
// and compiles to `{"rule":name}` in the value slot instead of a literal.
export interface RuleValueRef { ruleRef: string }

export function isRuleValueRef(v: unknown): v is RuleValueRef {
  return typeof v === 'object' && v !== null && !Array.isArray(v) && typeof (v as RuleValueRef).ruleRef === 'string';
}

function coerce(v: unknown): unknown {
  if (typeof v !== 'string') return v;
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (v.trim() !== '' && !Number.isNaN(Number(v))) return Number(v);
  return v;
}

function valueToJsonLogic(v: unknown): unknown {
  return isRuleValueRef(v) ? { rule: v.ruleRef } : coerce(v);
}

function rowToJsonLogic(r: GuardRow): Record<string, unknown> {
  const varRef = { var: r.field };
  switch (r.operator) {
    case 'empty': return { '!': [varRef] };
    case 'notEmpty': return { '!!': [varRef] };
    // `contains` = membership: don't coerce the needle, so `tags contains "50"`
    // stays a string match rather than a numeric one.
    case 'contains': return { in: [isRuleValueRef(r.value) ? { rule: r.value.ruleRef } : r.value, varRef] };
    default: return { [r.operator]: [varRef, valueToJsonLogic(r.value)] };
  }
}

export function rowsToJsonLogic(combinator: Combinator, rows: ConditionRow[]): Record<string, unknown> | null {
  const valid = rows.filter((r) => (isRuleRefRow(r) ? r.name.trim() !== '' : r.field.trim() !== ''));
  if (valid.length === 0) return null;
  const exprs = valid.map((r) => (isRuleRefRow(r) ? { rule: r.name } : rowToJsonLogic(r)));
  if (exprs.length === 1) return exprs[0] ?? null;
  return combinator === 'ALL' ? { and: exprs } : { or: exprs };
}

const OP_SET = new Set(['==', '!=', '>', '>=', '<', '<=']);

function parseValue(v: unknown): unknown {
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const keys = Object.keys(v as Record<string, unknown>);
    const ruleName = (v as Record<string, unknown>).rule;
    if (keys.length === 1 && keys[0] === 'rule' && typeof ruleName === 'string') {
      return { ruleRef: ruleName };
    }
  }
  return v;
}

function parseRow(expr: unknown): ConditionRow | null {
  if (!expr || typeof expr !== 'object') return null;
  const e = expr as Record<string, unknown>;
  const keys = Object.keys(e);
  if (keys.length !== 1) return null;
  const op = keys[0];
  if (op === undefined) return null;
  const args = e[op];
  if (op === 'rule' && typeof args === 'string') return { type: 'ruleRef', name: args };
  if (!Array.isArray(args)) return null;
  if (op === 'in') {
    const haystack = args[1] as { var?: string } | undefined;
    const field = haystack && typeof haystack === 'object' ? (haystack.var ?? '') : '';
    return field ? { field, operator: 'contains', value: parseValue(args[0]) } : null;
  }
  const varRef = args[0] as { var?: string } | undefined;
  const field = varRef && typeof varRef === 'object' ? (varRef.var ?? '') : '';
  if (!field) return null;
  if (op === '!') return { field, operator: 'empty' };
  if (op === '!!') return { field, operator: 'notEmpty' };
  if (OP_SET.has(op)) return { field, operator: op as GuardOperator, value: parseValue(args[1]) };
  return null;
}

export interface ParsedGuard { combinator: Combinator; rows: ConditionRow[]; representable: boolean }

export function jsonLogicToRows(jl: unknown): ParsedGuard {
  if (jl == null) return { combinator: 'ALL', rows: [], representable: true };
  const obj = jl as Record<string, unknown>;
  for (const [key, comb] of [['and', 'ALL'], ['or', 'ANY']] as const) {
    if (Array.isArray(obj[key])) {
      const parsed = (obj[key] as unknown[]).map(parseRow);
      if (parsed.every((r): r is ConditionRow => r !== null)) return { combinator: comb, rows: parsed, representable: true };
      return { combinator: comb, rows: [], representable: false };
    }
  }
  const single = parseRow(jl);
  if (single) return { combinator: 'ALL', rows: [single], representable: true };
  return { combinator: 'ALL', rows: [], representable: false };
}
