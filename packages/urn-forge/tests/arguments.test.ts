/**
 * The arguments of the rules in the generated file: a core reads a number of the contract from Arguments,
 * with the type of its literal, so that the number is in one place.
 */
import { describe, expect, expectTypeOf, it } from 'vitest';
import { compileManifest } from '../src/compile.js';
import { Arguments } from './fixtures/booking/generated/booking.generated.js';

describe('Arguments', () => {
  it('gives the argument of each parameter, by the place of the rule, with its literal type', () => {
    expect(Arguments.definitions.party_size).toEqual({ minimum: { bound: 1 }, maximum: { bound: 12 } });
    expectTypeOf(Arguments.definitions.party_size.maximum.bound).toEqualTypeOf<12>();
    // A rule with no parameter, such as uniqueItems, has no entry.
    expect(JSON.stringify(Arguments)).not.toContain('uniqueItems');
  });

  it('refuses one rule applied two times at one place, as its argument would have two values', () => {
    const twice = compileManifest(
      'manifest: {namespace: ab, domain: b, description: A domain of a test, version: 1.0.0}\ndefinitions:\n  n:\n    description: A count\n    type: integer\n    rules:\n      - minimum: 1\n      - minimum: 2\n',
    );
    expect(twice.model).toBeUndefined();
    expect(twice.diagnostics.map((d) => [d.code, d.message])).toEqual([['manifest-shape', 'minimum is applied two times to the definition n; apply it once']]);
  });
});
