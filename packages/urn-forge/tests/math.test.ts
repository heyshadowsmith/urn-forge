/**
 * The math functions of the rule language: they compile, the type checker refuses an int, and the generated
 * harness runs them with JavaScript's Math, as a core does.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { compileManifest, generate } from '../src/index.js';

const FIXTURES = fileURLToPath(new URL('fixtures/', import.meta.url));
const dir = mkdtempSync(path.join(FIXTURES, '.math-'));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

const manifest = (rule: string): string =>
  [
    'manifest:',
    '  namespace: demo',
    '  domain: aim',
    '  description: A throw toward a point',
    '  version: 0.1.0',
    'definitions:',
    '  x: { description: A distance to the right, type: number }',
    '  y: { description: A distance down, type: number }',
    '  speed: { description: A speed, type: number }',
    '  toss: { description: A throw, type: object, properties: [x, y], rules: [{ required: [x, y] }] }',
    '  flight: { description: A flight, type: object, properties: [speed], rules: [{ required: [speed] }] }',
    'rules:',
    '  flies_at_the_distance:',
    '    description: The speed is the distance times the pace',
    `    rule: ${rule}`,
    '    failure_message: The speed is not the distance times the pace',
    'operations:',
    '  throw_it:',
    '    description: Throw',
    '    input: toss',
    '    output: [{ flight: [flies_at_the_distance] }]',
    '',
  ].join('\n');

interface Harness {
  readonly runOperation: (core: unknown, operation: string, input: unknown) => { readonly ok: boolean; readonly kind?: string };
}

/** The generated harness of the manifest with a rule, loaded as a module. */
async function harness(rule: string): Promise<Harness> {
  const compiled = compileManifest(manifest(rule));
  expect(compiled.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  const folder = mkdtempSync(path.join(dir, 'case-'));
  for (const file of generate(compiled as Parameters<typeof generate>[0], 'aim.manifest.yaml')) writeFileSync(path.join(folder, file.path), file.content);
  return (await import(pathToFileURL(path.join(folder, 'aim.generated.ts')).href)) as Harness;
}

const core = (speed: (x: number, y: number) => number) => ({
  throw_it: ({ x, y }: { x: number; y: number }) => ({ output: 'flight', value: { speed: speed(x, y) } }),
});

describe('the math functions', () => {
  it('compare a calculated double with math.near, at the decimals of the core', async () => {
    const h = await harness('math.near(output.speed, math.hypot(input.x, input.y) * 0.659)');
    // 240 and 320 give a distance of 400: the core's 400 * 0.659 is 263.6 to the last bit.
    expect(
      h.runOperation(
        core((x, y) => Math.hypot(x, y) * 0.659),
        'throw_it',
        { x: 240, y: 320 },
      ),
    ).toMatchObject({ ok: true });
    expect(
      h.runOperation(
        core(() => 263.6),
        'throw_it',
        { x: 240, y: 320 },
      ),
    ).toMatchObject({ ok: true });
    expect(
      h.runOperation(
        core(() => 263.61),
        'throw_it',
        { x: 240, y: 320 },
      ),
    ).toMatchObject({ ok: false, kind: 'ContractViolation' });
  });

  it('run sqrt, pow, exp, sin and cos as JavaScript does', async () => {
    const rule = 'math.near(output.speed, math.sqrt(input.x) + math.pow(input.y, 2.0) + math.exp(0.0) + math.sin(0.0) + math.cos(0.0))';
    const h = await harness(rule);
    expect(
      h.runOperation(
        core((x, y) => Math.sqrt(x) + y ** 2 + 2),
        'throw_it',
        { x: 16, y: 3 },
      ),
    ).toMatchObject({ ok: true });
    expect(
      h.runOperation(
        core(() => 16),
        'throw_it',
        { x: 16, y: 3 },
      ),
    ).toMatchObject({ ok: false });
  });

  it('take doubles: an int argument is rule-type', () => {
    const codes = compileManifest(manifest('math.near(output.speed, math.sqrt(4))')).diagnostics.map((d) => d.code);
    expect(codes).toContain('rule-type');
  });
});

describe('math.near', () => {
  it('is true within 1e-9 of the larger value, or of 1 near 0', async () => {
    const h = await harness('math.near(output.speed, input.x)');
    const at = (speed: number, x: number) =>
      h.runOperation(
        core(() => speed),
        'throw_it',
        { x, y: 0 },
      ).ok;
    expect([at(1e9 + 0.5, 1e9), at(1e9 + 2, 1e9), at(1e-10, 0), at(1e-8, 0)]).toEqual([true, false, true, false]);
  });
});
