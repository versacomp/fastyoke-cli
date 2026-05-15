import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCapabilities } from '../commands/capabilities.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

describe('runCapabilities', () => {
  let written: string;

  beforeEach(() => {
    written = '';
    vi.spyOn(process.stdout, 'write').mockImplementation((s) => {
      written += String(s);
      return true;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('emits valid JSON', async () => {
    await runCapabilities();
    expect(() => JSON.parse(written)).not.toThrow();
  });

  it('includes app create command with description and example', async () => {
    await runCapabilities();
    const data = JSON.parse(written);
    const cmd = data.commands.find((c: { name: string }) => c.name === 'app create');
    expect(cmd).toBeDefined();
    expect(cmd.description).toBeTruthy();
    expect(cmd.example).toContain('fy app create');
  });

  it('includes app add-entity command', async () => {
    await runCapabilities();
    const data = JSON.parse(written);
    const cmd = data.commands.find((c: { name: string }) => c.name === 'app add-entity');
    expect(cmd).toBeDefined();
  });

  it('includes cli_version field', async () => {
    await runCapabilities();
    const data = JSON.parse(written);
    expect(data.cli_version).toBeTruthy();
  });

  it('runtime output matches bundled capabilities.json', async () => {
    await runCapabilities();
    const runtime = JSON.parse(written);
    // capabilities.json lives at cli/capabilities.json (two levels up from __tests__)
    const bundled = JSON.parse(
      readFileSync(join(__dirname, '../../capabilities.json'), 'utf8'),
    );
    // Command names and count must match; version may differ during dev before rebuild
    const runtimeNames = runtime.commands.map((c: { name: string }) => c.name).sort();
    const bundledNames = bundled.commands.map((c: { name: string }) => c.name).sort();
    expect(runtimeNames).toEqual(bundledNames);
  });
});
