/**
 * Values shared across manifests (planning/echolocation-improvements-plan.md, Change 6 B): a value with from has
 * the type and the value of a value of another domain, found by its URN in the manifests of the config.
 */
import { describe, expect, it } from 'vitest';
import { compileManifest } from '../src/index.js';
import { sharedValues } from '../src/shared.js';

const manifest = (domain: string, values: readonly string[], rule: string): string =>
  [
    'manifest:',
    '  namespace: demo',
    `  domain: ${domain}`,
    `  description: The ${domain} of a wanderer`,
    '  version: 0.1.0',
    'definitions:',
    '  velocity: { description: A speed in pixels per second, type: number }',
    '  step: { description: A step, type: object, properties: [{ speed: velocity }], rules: [{ required: [speed] }] }',
    'values:',
    ...values,
    'rules:',
    '  fast:',
    '    description: A step is fast enough',
    `    rule: ${rule}`,
    '    failure_message: A step must be fast enough',
    'operations:',
    '  move:',
    '    description: Move a wanderer',
    '    input: step',
    '    output: [{ step: [fast] }]',
    '',
  ].join('\n');

const SOUND = manifest('sound', ['  clap_base: { description: The speed of a clap, type: velocity, value: 340 }'], 'output.speed >= clap_base');
const ECHO = manifest('echo', ['  clap: { description: The speed of a clap, from: "urn:demo:sound:value:clap_base" }'], 'output.speed >= clap');

const codes = (text: string, others: readonly string[]): string[] =>
  compileManifest(text, { shared: sharedValues(others) }).diagnostics.map((d) => `${d.code} ${d.path.join('.')}`);

describe('shared values', () => {
  it('give a value the type and the value of a value of another domain', () => {
    const compiled = compileManifest(ECHO, { shared: sharedValues([SOUND, ECHO]) });
    expect(compiled.diagnostics).toEqual([]);
    expect(compiled.model?.values['clap']).toMatchObject({ type: 'velocity', value: 340, base: 'number' });
    const own = compileManifest(SOUND);
    expect(JSON.stringify(compiled.model?.rules['fast']?.expr)).toBe(JSON.stringify(own.model?.rules['fast']?.expr));
  });

  it('follow a value that names another one', () => {
    const relay = manifest('relay', ['  clap_relay: { description: The speed of a clap, from: "urn:demo:sound:value:clap_base" }'], 'output.speed >= 1.0');
    const via = ECHO.replace('urn:demo:sound:value:clap_base', 'urn:demo:relay:value:clap_relay');
    expect(codes(via, [SOUND, relay])).toEqual([]);
  });

  it('report an unknown URN, a cycle, and a value with from and a type', () => {
    // The rule then reads a name with no value, which is a problem of its own.
    expect(codes(ECHO, [ECHO])).toContain('unknown-definition values.clap.from');
    expect(codes(ECHO.replace('value:clap_base', 'value:nope'), [SOUND])).toContain('unknown-definition values.clap.from');
    const loop = manifest('sound', ['  clap_base: { description: The speed of a clap, from: "urn:demo:echo:value:clap" }'], 'output.speed >= 1.0');
    expect(codes(ECHO, [loop, ECHO])).toContain('unknown-definition values.clap.from');
    expect(compileManifest(ECHO).diagnostics.map((d) => d.code)).toContain('unknown-definition');
    expect(codes(ECHO.replace('from:', 'type: velocity, from:'), [SOUND])).toContain('manifest-shape values.clap');
  });
});
