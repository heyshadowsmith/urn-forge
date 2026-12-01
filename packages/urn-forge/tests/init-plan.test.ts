/** planInit: what init writes, from what is in the folder, with no file read. */
import { describe, expect, it } from 'vitest';
import { planInit, type InitInput } from '../src/init.js';

const templates = new Map([
  ['AGENTS.md', 'agents'],
  ['booking.manifest.yaml', 'namespace: {{namespace}}\ndomain: {{domain}}\n'],
]);
const input = (more: Partial<InitInput> = {}): InitInput => ({
  templates,
  present: new Set(),
  folder: 'My App',
  namespace: 'acme',
  domain: 'billing',
  ...more,
});

describe('planInit', () => {
  it('fills the templates, and writes a new package.json named after the folder', () => {
    const plan = planInit(input());
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.writes.map((w) => w.path)).toEqual(['AGENTS.md', 'booking.manifest.yaml', 'package.json']);
    expect(plan.writes[1]!.text).toBe('namespace: acme\ndomain: billing\n');
    expect(JSON.parse(plan.writes[2]!.text)).toEqual({
      name: 'my-app',
      private: true,
      type: 'module',
      scripts: { compile: 'urn-forge compile', verify: 'urn-forge verify', 'test:features': 'urn-forge test' },
    });
    expect(plan.lines.at(-1)).toBe('wrote      package.json');
  });

  it('writes no file when a file of the starter exists, and keeps the instructions for agents', () => {
    expect(planInit(input({ present: new Set(['booking.manifest.yaml']) }))).toEqual({
      ok: false,
      code: 'init-conflict',
      message: 'init writes no file: these exist already: booking.manifest.yaml',
    });
    const kept = planInit(input({ present: new Set(['AGENTS.md']) }));
    expect(kept.ok && kept.lines[0]).toBe('kept       AGENTS.md (it exists: point it at node_modules/urn-forge/AGENTS.md)');
  });

  it('merges the scripts into a package.json that exists, and refuses one that is not an object', () => {
    const plan = planInit(input({ packageJson: '{"name":"x","scripts":{"test":"vitest","verify":"old"}}' }));
    expect(plan.ok && JSON.parse(plan.writes.at(-1)!.text).scripts).toEqual({
      test: 'vitest',
      verify: 'urn-forge verify',
      compile: 'urn-forge compile',
      'test:features': 'urn-forge test',
    });
    expect(plan.ok && plan.lines.at(-1)).toBe('updated    package.json');
    expect(planInit(input({ packageJson: '[]' }))).toEqual({
      ok: false,
      code: 'package-json-invalid',
      message: 'init writes no file: package.json must be a JSON object',
    });
  });
});
