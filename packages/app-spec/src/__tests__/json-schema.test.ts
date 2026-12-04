import { describe, expect, it } from 'vitest';
import { FY_APP_JSON_SCHEMA } from '../json-schema.js';

describe('FY_APP_JSON_SCHEMA', () => {
  it('is a JSON Schema object describing the top-level spec keys', () => {
    const s = FY_APP_JSON_SCHEMA as any;
    expect(typeof s).toBe('object');
    expect(s.type ?? s.$ref ?? s.definitions).toBeTruthy();
    expect(() => JSON.stringify(FY_APP_JSON_SCHEMA)).not.toThrow();
    const text = JSON.stringify(FY_APP_JSON_SCHEMA);
    expect(text).toContain('fy_app_spec_version');
    expect(text).toContain('initial_state');
  });
});
