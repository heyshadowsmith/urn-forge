/**
 * urn-forge's own decisions, through its own harnesses. Each operation of self/ (urn-forge's contract of
 * itself, in five domains) runs with runOperation of its domain, so each real run of compile, verify and diff
 * checks urn-forge's answers against its contract, as urn-forge checks a user's core. The shell of urn-forge
 * calls a declared decision only here: tests/self.test.ts fails when it calls the function directly.
 */
import { contractEvolution } from '../self/contract_evolution/core.js';
import * as evolutionHarness from '../self/contract_evolution/generated/contract_evolution.generated.js';
import { contractLanguage } from '../self/contract_language/core.js';
import * as languageHarness from '../self/contract_language/generated/contract_language.generated.js';
import { enforcement } from '../self/enforcement/core.js';
import * as enforcementHarness from '../self/enforcement/generated/enforcement.generated.js';
import { reporting } from '../self/reporting/core.js';
import { check as reportingCheck, type DefinitionName as ReportingDefinition } from '../self/reporting/generated/reporting.generated.js';
import * as reportingHarness from '../self/reporting/generated/reporting.generated.js';
import { verification } from '../self/verification/core.js';
import * as verificationHarness from '../self/verification/generated/verification.generated.js';

/** urn-forge broke its own contract: a bug of urn-forge, not of the user's project. */
export class InternalContractError extends Error {
  readonly code = 'internal-contract';
}

/** The first rule of a definition of the reporting domain that a value of urn-forge breaks, as the message of internal-contract; undefined when it keeps each rule. */
export function brokenBy(definition: ReportingDefinition, value: unknown): string | undefined {
  const result = reportingCheck(definition, value);
  return result.ok ? undefined : `urn-forge broke its own contract: ${broken(result.failures[0])}; the value was ${JSON.stringify(value)}`;
}

/** The core of each domain of self/, with the harness that runs it. */
const DOMAINS = [
  { core: contractLanguage, run: languageHarness.runOperation },
  { core: contractEvolution, run: evolutionHarness.runOperation },
  { core: verification, run: verificationHarness.runOperation },
  { core: enforcement, run: enforcementHarness.runOperation },
  { core: reporting, run: reportingHarness.runOperation },
] as const;

type Cores = typeof contractLanguage & typeof contractEvolution & typeof verification & typeof enforcement & typeof reporting;
type OperationName = keyof Cores;
type Input<N extends OperationName> = Parameters<Cores[N]>[0];
type Answered<N extends OperationName> = ReturnType<Cores[N]>;
interface Failure {
  readonly rule: string;
  readonly definition: string;
  readonly path: string;
  readonly failure_message: string;
}

/** The rule that a failure names, its place and its message. */
function broken(failure: Failure | undefined): string {
  const place = failure?.path ? ` at ${failure.path}` : '';
  return failure ? `${failure.rule} of ${failure.definition}${place}: ${failure.failure_message}` : 'no rule names the failure';
}
type Result =
  | { readonly ok: true; readonly output: string; readonly value: unknown }
  | { readonly ok: false; readonly kind: string; readonly failures: readonly Failure[] };
type Run = (core: unknown, operation: string, input: unknown) => Result;

/** Runs a decision of urn-forge through the harness of its domain of self/, and gives its answer. */
export function decide<N extends OperationName>(operation: N, input: Input<N>): Answered<N> {
  const domain = DOMAINS.find((d) => Object.hasOwn(d.core, operation));
  if (!domain) throw new InternalContractError(`urn-forge broke its own contract: ${operation} is not an operation of self/`);
  const result = (domain.run as unknown as Run)(domain.core, operation, input);
  if (result.ok) return { output: result.output, value: result.value } as unknown as Answered<N>;
  throw new InternalContractError(
    `urn-forge broke its own contract: ${result.kind} of ${operation}, ${broken(result.failures[0])}; the input was ${JSON.stringify(input)}`,
  );
}
