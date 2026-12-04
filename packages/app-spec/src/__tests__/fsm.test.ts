import { describe, expect, it } from 'vitest';
import { parseFsm, layoutFsm } from '../fsm.js';
import type { FyEntity } from '../schema.js';

const entity: FyEntity = {
  name: 'Order',
  fields: [{ name: 'ref', type: 'string' }],
  fsm: {
    initial_state: 'New',
    states: ['New', 'Dispatched', 'Done'],
    transitions: [
      { from: 'New', event: 'dispatch', to: 'Dispatched', guard: null },
      { from: 'Dispatched', event: 'invoice', to: 'Done', guard: { type: 'jsonlogic' } },
    ],
  },
};

describe('parseFsm', () => {
  it('marks initial + terminal and carries guard flags', () => {
    const g = parseFsm(entity);
    expect(g.entity).toBe('Order');
    expect(g.nodes.find(n => n.id === 'New')!.initial).toBe(true);
    expect(g.nodes.find(n => n.id === 'Done')!.terminal).toBe(true);
    expect(g.nodes.find(n => n.id === 'New')!.terminal).toBe(false);
    expect(g.edges[1].hasGuard).toBe(true);
  });
});

describe('layoutFsm', () => {
  it('ranks by distance from initial and assigns non-overlapping positions', () => {
    const l = layoutFsm(parseFsm(entity));
    const rank = (id: string) => l.nodes.find(n => n.id === id)!.rank;
    expect(rank('New')).toBe(0);
    expect(rank('Dispatched')).toBe(1);
    expect(rank('Done')).toBe(2);
    expect(l.height).toBeGreaterThan(0);
    expect(l).toMatchSnapshot();
  });
});
