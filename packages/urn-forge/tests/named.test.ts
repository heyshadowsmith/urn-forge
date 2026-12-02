/**
 * Rules that a rule or a `when` calls (planning/echolocation-improvements-plan.md, Change 6 C): a call is the rule
 * in place, with its arguments for its parameters; a rule that is only called needs no failure message; and an
 * expression that moves into a rule changes nothing for diff.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { classify } from '../src/diff/classify.js';
import { compileManifest, generate } from '../src/index.js';

const FIXTURES = fileURLToPath(new URL('fixtures/', import.meta.url));
const dir = mkdtempSync(path.join(FIXTURES, '.named-'));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

const HEADER = ['manifest:', '  namespace: demo', '  domain: kick', '  description: How a wanderer kicks off a wall', '  version: 0.1.0'];
const DEFINITIONS = [
  'definitions:',
  '  velocity: { description: A speed in pixels per second, type: number }',
  '  fall_speed: { description: A fall speed, type: number, rules: [{ minimum: 0 }] }',
  '  wall: { description: The side of the wall, type: integer, rules: [{ minimum: -1 }, { maximum: 1 }] }',
  '  clinging: { description: Whether the wanderer clings, type: boolean }',
  '  pressed: { description: Whether the jump key is pressed, type: boolean }',
  '  kick_request: { description: A press beside a wall, type: object, properties: [wall, clinging, fall_speed, pressed], rules: [{ required: [wall, clinging, fall_speed, pressed] }] }',
  '  kick: { description: A kick, type: object, properties: [{ rise: velocity }], rules: [{ required: [rise] }] }',
];
const RULES = [
  'rules:',
  '  can_kick:',
  '    description: A wanderer beside a wall can kick when it clings or falls fast',
  '    parameters: { speed: velocity }',
  '    rule: input.wall != 0 && (input.clinging || input.fall_speed > speed)',
  '  kicks:',
  '    description: A kick needs a press, a wall, and a grip or a fast fall',
  '    rule: input.pressed && can_kick(100.0)',
  '    failure_message: A kick needs a press against a wall',
  '  rises:',
  '    description: A kick rises at its speed',
  '    rule: output.rise == -620.0',
  '    failure_message: A kick must rise at its speed',
];
const OPERATIONS = [
  'operations:',
  '  kick_off:',
  '    description: Kick off a wall',
  '    input: kick_request',
  '    output: [{ kick: [kicks, rises] }, stay]',
];
const MANIFEST = [...HEADER, ...DEFINITIONS, ...RULES, ...OPERATIONS, ''].join('\n');

interface Harness {
  readonly runOperation: (core: unknown, operation: string, input: unknown) => { readonly ok: boolean };
}

const codes = (text: string): string[] => compileManifest(text).diagnostics.map((d) => `${d.code} ${d.path.join('.')}`);

describe('rules that a rule calls', () => {
  it('put the called rule in place, with its arguments', async () => {
    const compiled = compileManifest(MANIFEST);
    expect(compiled.diagnostics).toEqual([]);
    const folder = mkdtempSync(path.join(dir, 'case-'));
    for (const file of generate(compiled as Parameters<typeof generate>[0], 'kick.manifest.yaml')) writeFileSync(path.join(folder, file.path), file.content);
    const h = (await import(pathToFileURL(path.join(folder, 'kick.generated.ts')).href)) as Harness;
    const core = { kick_off: () => ({ output: 'kick', value: { rise: -620 } }) };
    const run = (input: object) => h.runOperation(core, 'kick_off', input).ok;
    expect(run({ wall: 1, clinging: false, fall_speed: 120, pressed: true })).toBe(true);
    expect(run({ wall: 1, clinging: false, fall_speed: 80, pressed: true })).toBe(false);
    expect(run({ wall: 0, clinging: true, fall_speed: 0, pressed: true })).toBe(false);
  });

  it('calls a standard rule from a rule of a definition', () => {
    const text = MANIFEST.replace('rules: [{ minimum: 0 }] }', 'rules: [{ minimum: 0 }, small] }').replace(
      'rules:\n  can_kick:',
      'rules:\n  small:\n    description: A fall is slow\n    rule: maximum(2000.0)\n    failure_message: A fall must be slower\n  can_kick:',
    );
    expect(codes(text)).toEqual([]);
  });

  it('needs a failure message only for a rule that is applied', () => {
    expect(codes(MANIFEST.replace('    failure_message: A kick must rise at its speed\n', ''))).toEqual(['manifest-shape rules.rises']);
  });

  it('reports a rule that calls itself, a call with the wrong count of arguments, and a rule with the name of a function', () => {
    expect(codes(MANIFEST.replace('rule: input.wall != 0 && (', 'rule: can_kick(speed) && input.wall != 0 && ('))).toContain('rule-syntax rules.can_kick.rule');
    expect(codes(MANIFEST.replace('can_kick(100.0)', 'can_kick(100.0, 1.0)'))).toContain('rule-syntax rules.kicks.rule');
    expect(codes(MANIFEST.replace('  can_kick:', '  size:').replace('can_kick(100.0)', 'size(100.0)'))).toContain('manifest-shape rules.size');
    // A rule that reads output cannot be called where there is no output.
    expect(
      codes(
        MANIFEST.replace('rule: input.pressed && can_kick(100.0)', 'rule: input.pressed && can_kick(100.0) && rises_up()')
          .replace('rules:\n  can_kick:', 'rules:\n  rises_up:\n    description: A rise\n    rule: output.rise < 0.0\n  can_kick:')
          .replace('output: [{ kick: [kicks, rises] }, stay]', 'output: [kick, { stay: [kicks] }]'),
      ),
    ).toContain('rule-scope operations.kick_off.output.1.stay.0');
  });

  it('warns on a call of a deprecated rule', () => {
    const text = MANIFEST.replace('    parameters: { speed: velocity }\n', '    parameters: { speed: velocity }\n    deprecated: true\n');
    expect(compileManifest(text).diagnostics.map((d) => `${d.severity} ${d.code} ${d.path.join('.')}`)).toEqual(['warning deprecated-use rules.kicks.rule']);
  });

  it('is no change for diff when an expression moves into a rule that is called', () => {
    const before = MANIFEST.replace(
      'rule: input.pressed && can_kick(100.0)',
      'rule: input.pressed && input.wall != 0 && (input.clinging || input.fall_speed > 100.0)',
    );
    const side = (text: string) => {
      const c = compileManifest(text);
      if (!c.model) throw new Error('the manifest does not compile');
      return { model: c.model, applications: c.applications };
    };
    expect(classify(side(before), side(MANIFEST))).toEqual([]);
    expect(classify(side(MANIFEST), side(MANIFEST.replace('can_kick(100.0)', 'can_kick(140.0)'))).map((c) => c.class)).toEqual(['breaking']);
  });
});
