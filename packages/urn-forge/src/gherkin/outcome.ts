/**
 * The outcome of the scenarios of one domain, for `urn-forge test`: a pure decision over the results of a
 * run. Each failed scenario is one problem at its line, with the code of why it failed; the counts and the
 * line of the domain come from the same results.
 */
import type { CoreRecord, RunResult, ScenarioResult } from './run.js';

type TestCode = 'scenario-failed' | 'contract-violation' | 'core-threw' | 'undefined-step' | 'feature-syntax' | 'no-scenarios';

interface TestProblem {
  readonly code: TestCode;
  readonly severity: 'error';
  readonly file: string;
  readonly line?: number;
  readonly message: string;
}

interface DomainTest {
  readonly scenarios: number;
  readonly passed: number;
  readonly failed: number;
  readonly steps: number;
}

export interface TestOutcome {
  readonly pass: boolean;
  readonly counts: DomainTest;
  readonly problems: readonly TestProblem[];
  /** The line of the domain in the text report, after its URN. */
  readonly summary: string;
}

/** Why the core failed a scenario, when it did: it threw, or the harness found a contract violation. */
function coreProblem(name: string, core: CoreRecord | undefined): Pick<TestProblem, 'code' | 'message'> | undefined {
  if (!core) return undefined;
  if ('threw' in core) return { code: 'core-threw', message: `${name}: ${core.name} threw: ${core.threw}` };
  if (core.kind !== 'ContractViolation') return undefined;
  const where = (path: string): string => (path ? ` at ${path}` : '');
  const broke = (core.failures ?? []).map((f) => `${f.rule} of ${f.definition}${where(f.path)}: ${f.failure_message}`).join('; ');
  return { code: 'contract-violation', message: `${name}: ${core.name} broke ${broke}` };
}

/** The problem of a scenario that did not pass. */
function problemOf(scenario: ScenarioResult): TestProblem | undefined {
  if (scenario.status === 'passed') return undefined;
  const at = { severity: 'error', file: scenario.file, line: scenario.line } as const;
  if (scenario.status === 'undefined') {
    return { ...at, code: 'undefined-step', message: `${scenario.name}: the step "${scenario.undefinedStep ?? ''}" is not a step of urn-forge` };
  }
  const core = scenario.status === 'failed' ? coreProblem(scenario.name, scenario.core) : undefined;
  const error = scenario.error === undefined || scenario.error === '' ? 'a step did not run' : scenario.error;
  return core ? { ...at, ...core } : { ...at, code: 'scenario-failed', message: `${scenario.name}: ${error}` };
}

/**
 * The outcome of a run. `features` is the features path as the output shows it, for a domain with no
 * scenario; `filtered` is true when --name chose the scenarios.
 */
export function outcomeOf(run: RunResult, features: string, filtered: boolean): TestOutcome {
  const problems: TestProblem[] = run.parseErrors.map((e) => ({
    code: 'feature-syntax',
    severity: 'error',
    file: e.file,
    ...(e.line === undefined ? {} : { line: e.line }),
    message: e.message,
  }));
  for (const scenario of run.scenarios) {
    const problem = problemOf(scenario);
    if (problem) problems.push(problem);
  }
  const failed = run.scenarios.filter((s) => s.status !== 'passed').length;
  const counts = { scenarios: run.scenarios.length, passed: run.scenarios.length - failed, failed, steps: run.scenarios.reduce((n, s) => n + s.steps, 0) };
  if (counts.scenarios === 0 && problems.length === 0) {
    const message = filtered ? 'no scenario has a name that --name matches' : 'the features have no scenario to run';
    problems.push({ code: 'no-scenarios', severity: 'error', file: features, message });
  }
  if (problems.length === 0) return { pass: true, counts, problems, summary: `PASS  ${counts.scenarios} scenario(s), ${counts.steps} step(s)` };
  const detail = counts.scenarios === 0 ? 'no scenario ran' : `${counts.passed} passed, ${counts.failed} failed`;
  return { pass: false, counts, problems, summary: `FAIL  ${counts.scenarios} scenario(s): ${detail}` };
}

/** What a domain did in a run: its outcome, or the code of the problem that stopped it before its scenarios. */
export type DomainRun = { readonly urn: string } & ({ readonly outcome: TestOutcome } | { readonly stopped: string });

/** Why a domain did not run its scenarios, in words, from the code of the problem that stopped it. */
export function stoppedBy(code: string): string {
  if (code === 'drift') return 'the generated file is not current';
  if (code === 'missing-input') return 'the features path cannot be read';
  return 'the core did not load';
}

/** The last line of the text report: test passed, or each domain that failed, and why. */
export function testVerdict(domains: readonly DomainRun[]): string {
  const several = domains.length > 1;
  const reasons = domains.flatMap((d) => {
    let reason: string | undefined;
    if ('stopped' in d) reason = d.stopped;
    else if (!d.outcome.pass)
      reason = d.outcome.counts.failed > 0 ? `${d.outcome.counts.failed} of ${d.outcome.counts.scenarios} scenario(s) failed` : 'no scenario ran';
    if (reason === undefined) return [];
    return [several ? `${d.urn}: ${reason}` : reason];
  });
  return reasons.length === 0 ? 'test passed' : `test failed: ${reasons.join('; ')}`;
}
