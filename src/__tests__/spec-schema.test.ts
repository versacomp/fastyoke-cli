import { describe, it, expect } from 'vitest';
import { FyAppSpecSchema } from '../spec-schema.js';

const VALID_SPEC = {
  fy_app_spec_version: '1',
  name: 'my-app',
  extension_id: 'example.my-app',
  entities: [
    {
      name: 'Widget',
      fields: [
        { name: 'color', type: 'string' },
        { name: 'weight', type: 'number' },
      ],
      fsm: {
        initial_state: 'draft',
        states: ['draft', 'active', 'archived'],
        transitions: [
          { from: 'draft', to: 'active', event: 'activate', guard: null },
          { from: 'active', to: 'archived', event: 'archive', guard: null },
        ],
      },
    },
  ],
} as const;

describe('FyAppSpecSchema', () => {
  it('parses a valid spec', () => {
    const result = FyAppSpecSchema.parse(VALID_SPEC);
    expect(result.name).toBe('my-app');
    expect(result.entities[0]!.name).toBe('Widget');
    expect(result.entities[0]!.fsm.transitions).toHaveLength(2);
  });

  it('rejects unknown spec version', () => {
    expect(() =>
      FyAppSpecSchema.parse({ ...VALID_SPEC, fy_app_spec_version: '2' }),
    ).toThrow();
  });

  it('rejects unknown field type', () => {
    const bad = {
      ...VALID_SPEC,
      entities: [
        {
          ...VALID_SPEC.entities[0],
          fields: [{ name: 'x', type: 'uuid' }],
        },
      ],
    };
    expect(() => FyAppSpecSchema.parse(bad)).toThrow();
  });

  it('rejects empty entities array', () => {
    expect(() =>
      FyAppSpecSchema.parse({ ...VALID_SPEC, entities: [] }),
    ).toThrow();
  });

  it('rejects empty states array', () => {
    const bad = {
      ...VALID_SPEC,
      entities: [
        {
          ...VALID_SPEC.entities[0],
          fsm: { ...VALID_SPEC.entities[0].fsm, states: [] },
        },
      ],
    };
    expect(() => FyAppSpecSchema.parse(bad)).toThrow();
  });

  it('accepts a self-loop transition', () => {
    const spec = {
      ...VALID_SPEC,
      entities: [
        {
          ...VALID_SPEC.entities[0],
          fsm: {
            ...VALID_SPEC.entities[0].fsm,
            transitions: [
              { from: 'active', to: 'active', event: 'check_in', guard: null },
            ],
          },
        },
      ],
    };
    expect(() => FyAppSpecSchema.parse(spec)).not.toThrow();
  });

  it('rejects a spec where initial_state is not in states', () => {
    const spec = {
      ...VALID_SPEC,
      entities: [{
        ...VALID_SPEC.entities[0],
        fsm: { initial_state: 'nonexistent', states: ['draft', 'active'], transitions: [] },
      }],
    };
    expect(() => FyAppSpecSchema.parse(spec)).toThrow(/initial_state must be a member of states/);
  });
});
