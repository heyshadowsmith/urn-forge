/** The outcome of the scenarios of a domain, and the verdict of test: a pure decision over the results of a run. */
import { describe, expect, it } from 'vitest';
import { outcomeOf, stoppedBy, testVerdict } from '../src/gherkin/outcome.js';
import type { ScenarioResult } from '../src/gherkin/run.js';

const scenario = (over: Partial<ScenarioResult>): ScenarioResult => ({
  name: 'A party is seated',
  file: 'features/a.feature',
  line: 3,
  status: 'passed',
  steps: 2,
  ...over,
});

describe('the outcome of a domain', () => {
  it('passes with the counts when each scenario passes', () => {
    const outcome = outcomeOf({ scenarios: [scenario({}), scenario({ steps: 3 })], parseErrors: [] }, 'features', false);
    expect(outcome).toEqual({ pass: true, counts: { scenarios: 2, passed: 2, failed: 0, steps: 5 }, problems: [], summary: 'PASS  2 scenario(s), 5 step(s)' });
  });

  it('gives each failure its code from the record of the core', () => {
    const failures = [{ definition: 'booking', rule: 'minimum', path: 'party_size', failure_message: 'At least 1' }];
    const outcome = outcomeOf(
      {
        scenarios: [
          scenario({ status: 'failed', error: 'x', core: { step: 'run', name: 'seat', ok: false, kind: 'ContractViolation', failures } }),
          scenario({ status: 'failed', error: 'x', core: { step: 'run', name: 'seat', ok: false, kind: 'ContractViolation' } }),
          scenario({ status: 'failed', error: 'seat did not answer', core: { step: 'run', name: 'seat', ok: false, kind: 'InputRejected', failures } }),
          scenario({ status: 'failed', error: '' }),
          scenario({ status: 'other' }),
          scenario({ status: 'undefined' }),
        ],
        parseErrors: [],
      },
      'features',
      false,
    );
    expect(outcome.problems.map((p) => [p.code, p.message])).toEqual([
      ['contract-violation', 'A party is seated: seat broke minimum of booking at party_size: At least 1'],
      ['contract-violation', 'A party is seated: seat broke '],
      ['scenario-failed', 'A party is seated: seat did not answer'],
      ['scenario-failed', 'A party is seated: a step did not run'],
      ['scenario-failed', 'A party is seated: a step did not run'],
      ['undefined-step', 'A party is seated: the step "" is not a step of urn-forge'],
    ]);
    expect(outcome.summary).toBe('FAIL  6 scenario(s): 0 passed, 6 failed');
  });

  it('gives feature-syntax for a file that does not parse, with no scenario to count', () => {
    const outcome = outcomeOf(
      {
        scenarios: [],
        parseErrors: [
          { file: 'a.feature', line: 2, message: 'expected a step' },
          { file: 'b.feature', message: 'empty' },
        ],
      },
      'features',
      false,
    );
    expect(outcome.problems).toEqual([
      { code: 'feature-syntax', severity: 'error', file: 'a.feature', line: 2, message: 'expected a step' },
      { code: 'feature-syntax', severity: 'error', file: 'b.feature', message: 'empty' },
    ]);
    expect(outcome.summary).toBe('FAIL  0 scenario(s): no scenario ran');
  });

  it('gives no-scenarios when nothing ran, with --name or without it', () => {
    expect(outcomeOf({ scenarios: [], parseErrors: [] }, 'features', true).problems[0]?.message).toBe('no scenario has a name that --name matches');
    expect(outcomeOf({ scenarios: [], parseErrors: [] }, 'features', false).problems[0]).toEqual({
      code: 'no-scenarios',
      severity: 'error',
      file: 'features',
      message: 'the features have no scenario to run',
    });
  });
});

describe('the verdict of test', () => {
  const passed = outcomeOf({ scenarios: [scenario({})], parseErrors: [] }, 'features', false);
  const failed = outcomeOf({ scenarios: [scenario({}), scenario({ status: 'failed', error: 'x' })], parseErrors: [] }, 'features', false);
  const none = outcomeOf({ scenarios: [], parseErrors: [] }, 'features', false);

  it('passes when each domain passes, and names each domain that failed when there are several', () => {
    expect(testVerdict([{ urn: 'urn:a:b', outcome: passed }])).toBe('test passed');
    expect(testVerdict([{ urn: 'urn:a:b', outcome: failed }])).toBe('test failed: 1 of 2 scenario(s) failed');
    expect(testVerdict([{ urn: 'urn:a:b', outcome: none }])).toBe('test failed: no scenario ran');
    expect(
      testVerdict([
        { urn: 'urn:a:b', outcome: passed },
        { urn: 'urn:a:c', stopped: stoppedBy('drift') },
        { urn: 'urn:a:d', outcome: failed },
      ]),
    ).toBe('test failed: urn:a:c: the generated file is not current; urn:a:d: 1 of 2 scenario(s) failed');
  });

  it('says why a domain stopped before its scenarios', () => {
    expect([stoppedBy('drift'), stoppedBy('missing-input'), stoppedBy('core-not-found'), stoppedBy('core-load-failed')]).toEqual([
      'the generated file is not current',
      'the features path cannot be read',
      'the core did not load',
      'the core did not load',
    ]);
  });
});
