import { describe, it, expect } from 'vitest';
import { CAPABILITIES } from '../capabilities-data.js';

describe('CAPABILITIES.commands', () => {
  const EXPECTED_COMMANDS = [
    'init',
    'dev',
    'build',
    'publish',
    'app create',
    'app add-entity',
    'app compile',
    'app decompile',
    'app fmt',
    'app pattern',
    'app patterns',
    'app fix',
    'app new',
    'app templates',
    'app lint',
    'app scaffold',
    'app install',
    'app export',
    'package publish',
    'capabilities',
  ];

  it('enumerates every CLI command', () => {
    const names = CAPABILITIES.commands.map((c) => c.name);
    for (const expected of EXPECTED_COMMANDS) {
      expect(names).toContain(expected);
    }
    expect(names).toHaveLength(EXPECTED_COMMANDS.length);
  });

  it('gives every command a non-empty description', () => {
    for (const cmd of CAPABILITIES.commands) {
      expect(cmd.description).toBeTruthy();
      expect(cmd.description.length).toBeGreaterThan(0);
    }
  });

  it('lists --template as a flag on init', () => {
    const init = CAPABILITIES.commands.find((c) => c.name === 'init');
    expect(init).toBeDefined();
    const flagNames = init!.flags.map((f) => f.name);
    expect(flagNames).toContain('--template');
  });
});
