/**
 * Named values and named conditions (planning/echolocation-improvements-plan.md, Change 6 A and C): a value is one
 * number for each argument and rule that names it, a condition is in place in each rule that calls it, and a
 * value or a condition that moves a number out of the rules changes nothing for diff.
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
  '  kick_request: { description: A press beside a wall, type: object, properties: [wall, clinging, fall_speed], rules: [{ required: [wall, clinging, fall_speed] }] }',
  '  kick: { description: A kick, type: object, properties: [{ rise: velocity }], rules: [{ required: [rise] }] }',
];
const VALUES = [
  'values:',
  '  kick_fall: { description: The fall speed over which a wanderer can kick, type: fall_speed, value: 100 }',
  '  kick_speed: { description: The rise of a kick, type: velocity, value: 620 }',
];
const CONDITIONS = [
  'conditions:',
  '  can_kick:',
  '    description: A wanderer beside a wall kicks when it clings or falls fast',
  '    parameters: { speed: velocity }',
  '    condition: input.wall != 0 && (input.clinging || input.fall_speed > speed)',
];
const RULES = [
  'rules:',
  '  kicks:',
  '    description: A kick needs a wall and a grip or a fast fall',
  '    rule: can_kick(kick_fall)',
  '    failure_message: A kick needs a wall',
  '  rises:',
  '    description: A kick rises at its speed',
  '    rule: output.rise == -kick_speed',
  '    failure_message: A kick must rise at its speed',
];
const OPERATIONS = [
  'operations:',
  '  kick_off:',
  '    description: Kick off a wall',
  '    input: kick_request',
  '    output: [{ kick: [kicks, rises] }, stay]',
];
const MANIFEST = [...HEADER, ...DEFINITIONS, ...VALUES, ...CONDITIONS, ...RULES, ...OPERATIONS, ''].join('\n');

interface Harness {
  readonly runOperation: (core: unknown, operation: string, input: unknown) => { readonly ok: boolean; readonly kind?: string };
}

const codes = (text: string): string[] => compileManifest(text).diagnostics.map((d) => `${d.code} ${d.path.join('.')}`);

describe('named values and conditions', () => {
  it('put the value and the condition in each rule, and give Arguments.values', async () => {
    const compiled = compileManifest(MANIFEST);
    expect(compiled.diagnostics).toEqual([]);
    const folder = mkdtempSync(path.join(dir, 'case-'));
    const files = generate(compiled as Parameters<typeof generate>[0], 'kick.manifest.yaml');
    for (const file of files) writeFileSync(path.join(folder, file.path), file.content);
    expect(files[1]?.content).toContain('"values": {\n    "kick_fall": 100,\n    "kick_speed": 620\n  }');
    const h = (await import(pathToFileURL(path.join(folder, 'kick.generated.ts')).href)) as Harness;
    const core = (rise: number) => ({ kick_off: () => ({ output: 'kick', value: { rise } }) });
    const run = (rise: number, input: object) => h.runOperation(core(rise), 'kick_off', input).ok;
    expect(run(-620, { wall: 1, clinging: false, fall_speed: 120 })).toBe(true);
    expect(run(-620, { wall: 1, clinging: false, fall_speed: 80 })).toBe(false);
    expect(run(-600, { wall: -1, clinging: true, fall_speed: 0 })).toBe(false);
  });

  it('take a value as an argument of a rule, by its name', () => {
    const text = MANIFEST.replace('rules: [{ minimum: 0 }] }', 'rules: [{ maximum: kick_speed }] }');
    const compiled = compileManifest(text);
    expect(compiled.diagnostics).toEqual([]);
    const maximum = compiled.applications.find((a) => a.rule.name === 'maximum' && a.place.kind === 'definition' && a.place.definition === 'fall_speed');
    expect(maximum?.arguments).toEqual({ bound: 620 });
  });

  it('report a value that breaks its definition, an unknown definition, and a value with the name of a parameter', () => {
    expect(codes(MANIFEST.replace('type: fall_speed, value: 100', 'type: fall_speed, value: -1'))).toEqual(['rule-argument values.kick_fall.value']);
    expect(codes(MANIFEST.replace('type: fall_speed, value: 100', 'type: nope, value: 100'))).toContain('unknown-definition values.kick_fall.type');
    expect(codes(MANIFEST.replace('  kick_speed: {', '  speed: {').replace('-kick_speed', '-speed'))).toContain('manifest-shape values.speed');
  });

  it('report a condition that calls itself, and a call with the wrong count of arguments', () => {
    const loop = MANIFEST.replace('input.wall != 0 && (', 'can_kick(speed) && input.wall != 0 && (');
    expect(codes(loop)).toContain('rule-syntax conditions.can_kick.condition');
    expect(codes(MANIFEST.replace('rule: can_kick(kick_fall)', 'rule: can_kick(kick_fall, 1.0)'))).toContain('rule-syntax rules.kicks.rule');
  });

  it('is no change for diff when a number moves into a value or a condition', () => {
    const before = [
      ...HEADER,
      ...DEFINITIONS,
      'rules:',
      '  kicks:',
      '    description: A kick needs a wall and a grip or a fast fall',
      '    rule: input.wall != 0 && (input.clinging || input.fall_speed > 100.0)',
      '    failure_message: A kick needs a wall',
      '  rises:',
      '    description: A kick rises at its speed',
      '    rule: output.rise == -620.0',
      '    failure_message: A kick must rise at its speed',
      ...OPERATIONS,
      '',
    ].join('\n');
    const side = (text: string) => {
      const c = compileManifest(text);
      if (!c.model) throw new Error('the manifest does not compile');
      return { model: c.model, applications: c.applications };
    };
    expect(classify(side(before), side(MANIFEST))).toEqual([]);
    expect(classify(side(MANIFEST), side(MANIFEST.replace('value: 100', 'value: 140'))).map((c) => c.class)).toEqual(['breaking']);
  });
});
