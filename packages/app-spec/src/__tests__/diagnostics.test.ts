import { describe, expect, it } from 'vitest';
import { validateSpecSemantics } from '../diagnostics.js';

const base = {
  fy_app_spec_version: '1', name: 'orders', extension_id: 'ex.orders',
  entities: [{
    name: 'Order',
    fields: [{ name: 'ref', type: 'string' }],
    fsm: {
      initial_state: 'New',
      states: ['New', 'Dispatched', 'OnSite', 'Done'],
      transitions: [
        { from: 'New', event: 'dispatch', to: 'Dispatched', guard: null },
        { from: 'Dispatched', event: 'arrive', to: 'OnSite', guard: null },
        { from: 'OnSite', event: 'invoice', to: 'Done', guard: null },
      ],
    },
  }],
};
const clone = () => structuredClone(base);
const codes = (s: unknown) => validateSpecSemantics(s).map(d => d.code).sort();

describe('validateSpecSemantics', () => {
  it('a valid spec has no diagnostics', () => {
    expect(validateSpecSemantics(base)).toEqual([]);
  });

  it('flags a transition target not in states, with a near-miss suggestion', () => {
    const s = clone(); s.entities[0].fsm.transitions[1].to = 'Onsite';
    const d = validateSpecSemantics(s).find(x => x.code === 'unknown-state')!;
    expect(d).toBeTruthy();
    expect(d.severity).toBe('error');
    expect(d.path).toEqual(['entities', 0, 'fsm', 'transitions', 1, 'to']);
    expect(d.didYouMean).toBe('OnSite');
  });

  it('flags initial_state not in states', () => {
    const s = clone(); s.entities[0].fsm.initial_state = 'Start';
    expect(codes(s)).toContain('initial-not-in-states');
  });

  it('flags an unreachable non-initial state', () => {
    const s = clone(); s.entities[0].fsm.states.push('Void');
    expect(codes(s)).toContain('unreachable-state');
  });

  it('flags a duplicate (from,event) pair', () => {
    const s = clone();
    s.entities[0].fsm.transitions.push({ from: 'New', event: 'dispatch', to: 'Done', guard: null });
    expect(codes(s)).toContain('duplicate-transition');
  });

  it('flags a spec with no terminal state (every state has an outbound edge)', () => {
    const s = clone();
    s.entities[0].fsm.transitions.push({ from: 'Done', event: 'reopen', to: 'New', guard: null });
    expect(codes(s)).toContain('no-terminal');
  });

  it('flags too many states', () => {
    const s = clone();
    s.entities[0].fsm.states = Array.from({ length: 51 }, (_, i) => `S${i}`);
    s.entities[0].fsm.initial_state = 'S0';
    expect(codes(s)).toContain('too-many-states');
  });

  it('flags a guard whose type is not jsonlogic', () => {
    const s = clone();
    // `base` types guard as null; this test deliberately sets an unsupported one.
    (s.entities[0].fsm.transitions[0] as { guard: unknown }).guard = { type: 'wasm', expr: '...' };
    expect(codes(s)).toContain('bad-guard-type');
  });

  it('maps a structural (Zod) failure to an invalid-shape diagnostic without throwing', () => {
    const d = validateSpecSemantics({ fy_app_spec_version: '1' });
    expect(d.some(x => x.code === 'invalid-shape')).toBe(true);
  });

  it('flags an unsupported spec version and skips deeper checks', () => {
    const d = validateSpecSemantics({ ...base, fy_app_spec_version: '2' });
    expect(d.map(x => x.code)).toEqual(['unsupported-version']);
  });
});
