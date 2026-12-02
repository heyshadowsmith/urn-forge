/**
 * Outputs with when and otherwise (planning/echolocation-improvements-plan.md, Change 6 D): the harness checks
 * that the core answers the output whose guard holds, and a changed guard is a breaking change.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { classify } from '../src/diff/classify.js';
import { compileManifest, generate } from '../src/index.js';

const FIXTURES = fileURLToPath(new URL('fixtures/', import.meta.url));
const dir = mkdtempSync(path.join(FIXTURES, '.when-'));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

const MANIFEST = [
  'manifest:',
  '  namespace: demo',
  '  domain: land',
  '  description: How a wanderer lands',
  '  version: 0.1.0',
  'definitions:',
  '  fall_speed: { description: A fall speed, type: number, rules: [{ minimum: 0 }] }',
  '  landing_request: { description: A landing, type: object, properties: [fall_speed], rules: [{ required: [fall_speed] }] }',
  'values:',
  '  hard_fall: { description: The fall speed of a hard landing, type: fall_speed, value: 600 }',
  'operations:',
  '  land:',
  '    description: Decide how the wanderer lands',
  '    input: landing_request',
  '    output:',
  '      - splat: { when: input.fall_speed > 2.0 * hard_fall }',
  '      - thud: { when: input.fall_speed > hard_fall }',
  '      - soft_landing: otherwise',
  '',
].join('\n');

interface Harness {
  readonly runOperation: (
    core: unknown,
    operation: string,
    input: unknown,
  ) => { readonly ok: boolean; readonly kind?: string; readonly failures?: readonly { readonly rule: string; readonly failure_message: string }[] };
}

const codes = (text: string): string[] => compileManifest(text).diagnostics.map((d) => `${d.code} ${d.path.join('.')}`);

describe('outputs with when and otherwise', () => {
  it('fail a core that answers an output whose guard does not hold', async () => {
    const compiled = compileManifest(MANIFEST);
    expect(compiled.diagnostics).toEqual([]);
    const folder = mkdtempSync(path.join(dir, 'case-'));
    for (const file of generate(compiled as Parameters<typeof generate>[0], 'land.manifest.yaml')) writeFileSync(path.join(folder, file.path), file.content);
    const h = (await import(pathToFileURL(path.join(folder, 'land.generated.ts')).href)) as Harness;
    const run = (output: string, fall_speed: number) => h.runOperation({ land: () => ({ output }) }, 'land', { fall_speed });
    expect(run('splat', 1300).ok).toBe(true);
    expect(run('thud', 700).ok).toBe(true);
    expect(run('soft_landing', 100).ok).toBe(true);
    // thud when a splat holds: the earlier when wins.
    expect(run('thud', 1300)).toMatchObject({
      ok: false,
      kind: 'ContractViolation',
      failures: [{ rule: 'when', failure_message: 'land must answer thud when input.fall_speed > hard_fall' }],
    });
    expect(run('soft_landing', 700)).toMatchObject({ ok: false, kind: 'ContractViolation', failures: [{ rule: 'when' }] });
    expect(run('splat', 100).ok).toBe(false);
  });

  it('report a mix of outputs with when and without, an otherwise that is not last, and a when that reads output', () => {
    expect(codes(MANIFEST.replace('      - soft_landing: otherwise', '      - soft_landing'))).toEqual(['manifest-shape operations.land.output.2']);
    expect(codes(MANIFEST.replace('      - thud: { when: input.fall_speed > hard_fall }', '      - thud'))).toEqual([
      'manifest-shape operations.land.output.1',
    ]);
    const early = MANIFEST.replace('      - splat: { when: input.fall_speed > 2.0 * hard_fall }', '      - splat: otherwise');
    expect(codes(early)).toContain('manifest-shape operations.land.output.0');
    expect(codes(MANIFEST.replace('> hard_fall }', '> output.fall_speed }'))).toContain('rule-scope operations.land.output.1.thud.when');
    expect(codes(MANIFEST.replace('> hard_fall }', '> }'))).toContain('rule-syntax operations.land.output.1.thud.when');
    const single = MANIFEST.replace(/ {6}- splat[^\n]*\n {6}- thud[^\n]*\n/, '');
    expect(codes(single)).toContain('manifest-shape operations.land.output');
  });

  it('is breaking for diff when a guard changes, and when the outputs change order', () => {
    const side = (text: string) => {
      const c = compileManifest(text);
      if (!c.model) throw new Error('the manifest does not compile');
      return { model: c.model, applications: c.applications };
    };
    expect(classify(side(MANIFEST), side(MANIFEST.replace('value: 600', 'value: 600.0')))).toEqual([]);
    expect(classify(side(MANIFEST), side(MANIFEST.replace('value: 600', 'value: 500'))).map((c) => c.class)).toContain('breaking');
    const swapped = MANIFEST.replace(
      '      - splat: { when: input.fall_speed > 2.0 * hard_fall }\n      - thud: { when: input.fall_speed > hard_fall }',
      '      - thud: { when: input.fall_speed > hard_fall }\n      - splat: { when: input.fall_speed > 2.0 * hard_fall }',
    );
    expect(classify(side(MANIFEST), side(swapped)).map((c) => c.class)).toContain('breaking');
  });
});
