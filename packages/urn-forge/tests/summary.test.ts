/** summarizeVerify: the verdict of verify over the outcomes of the gates. */
import { describe, expect, it } from 'vitest';
import { summarizeVerify } from '../src/verify/summary.js';
import type { GateOutcome, GateProblem } from '../src/verify/types.js';

const gate = (n: number, pass = true, problems: GateProblem[] = []): GateOutcome => ({ gate: n, name: `gate${n}`, pass, summary: '', problems });
const shellCall: GateProblem = { code: 'direct-call', severity: 'error', file: 'shell.ts', line: 3, message: 'core.seat runs the core without the harness' };
const warning: GateProblem = { code: 'deprecated-use', severity: 'warning', file: 'a.feature', message: 'deprecated' };

describe('summarizeVerify', () => {
  it('passes, and counts the warnings of the manifest with those of the gates', () => {
    const s = summarizeVerify([{ urn: 'urn:a:b', manifestWarnings: 1, outcomes: [gate(1), gate(3, true, [warning])] }]);
    expect([s.passed, s.warnings, s.verdict]).toEqual([true, 2, 'verify passed with 2 warning(s) (gates 1, 3)']);
    expect(summarizeVerify([{ urn: 'urn:a:b', manifestWarnings: 0, outcomes: [gate(1), gate(2)] }]).verdict).toBe('verify passed (gates 1, 2)');
  });

  it('keeps a problem of the shared shell once, for the first domain', () => {
    const s = summarizeVerify([
      { urn: 'urn:a:one', manifestWarnings: 0, outcomes: [gate(2, false, [shellCall])] },
      { urn: 'urn:a:two', manifestWarnings: 0, outcomes: [gate(2, false, [shellCall])] },
    ]);
    expect(s.domains.map((d) => d.outcomes[0]!.problems.length)).toEqual([1, 0]);
    // The gate still fails for each domain: the problem is shown once, not ignored.
    expect(s.verdict).toBe('verify failed: urn:a:one gate 2; urn:a:two gate 2');
  });

  it('names each gate that failed, with its domain only when there are several', () => {
    expect(summarizeVerify([{ urn: 'urn:a:b', manifestWarnings: 0, outcomes: [gate(1, false), gate(4, false)] }]).verdict).toBe('verify failed: gate 1, 4');
    const two = summarizeVerify([
      { urn: 'urn:a:one', manifestWarnings: 0, outcomes: [gate(1)] },
      { urn: 'urn:a:two', manifestWarnings: 0, outcomes: [gate(1)] },
    ]);
    expect(two.verdict).toBe('verify passed (2 domains, gates 1)');
  });

  it('passes a run with no domain, which ran no gate', () => {
    expect(summarizeVerify([])).toEqual({ passed: true, warnings: 0, domains: [], verdict: 'verify passed (gates )' });
  });
});
