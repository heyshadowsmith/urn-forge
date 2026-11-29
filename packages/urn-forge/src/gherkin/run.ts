/**
 * The run of the scenarios of one domain, for `urn-forge test`: the steps of urn-forge, registered in a
 * support library of their own, and the API of the Cucumber that urn-forge depends on. Thus the steps and
 * the runner are always one copy of Cucumber, and the steps of one domain never match in another.
 *
 * The result of each scenario is data: its status, the step that failed, and the last result of the core
 * that the scenario saw, so that a contract violation or an error of the core has its own code.
 */
import { randomUUID } from 'node:crypto';
import { PassThrough } from 'node:stream';
import { Before, supportCodeLibraryBuilder } from '@cucumber/cucumber';
import { runCucumber } from '@cucumber/cucumber/api';
import type { Failure } from '../generate/runtime.js';
import { registerSteps, type StepOptions, type StepResult } from './steps.js';

/** What the core last did in a scenario: an answer of the harness, or an error that it threw. */
export type CoreRecord =
  | { readonly step: 'run' | 'check'; readonly name: string; readonly ok: boolean; readonly kind?: string; readonly failures?: readonly Failure[] }
  | { readonly step: 'run'; readonly name: string; readonly threw: string };

export interface ScenarioResult {
  readonly name: string;
  /** The feature file, relative to the working directory of the run. */
  readonly file: string;
  /** The line of the scenario, or of its row of examples. */
  readonly line: number;
  readonly status: 'passed' | 'failed' | 'undefined' | 'other';
  readonly steps: number;
  /** The text of the first step that is not a step of urn-forge. */
  readonly undefinedStep?: string;
  /** The first line of the error of the step that failed. */
  readonly error?: string;
  readonly core?: CoreRecord;
}

interface ParseError {
  readonly file: string;
  readonly line?: number;
  readonly message: string;
}

export interface RunResult {
  readonly scenarios: readonly ScenarioResult[];
  /** The feature files that do not parse, with the error. */
  readonly parseErrors: readonly ParseError[];
}

/** The parts of the messages of Cucumber that the run reads. */
interface Pickle {
  readonly id: string;
  readonly uri: string;
  readonly name: string;
  readonly astNodeIds: readonly string[];
  readonly steps: readonly { readonly id: string; readonly text: string }[];
}
interface TestCase {
  readonly id: string;
  readonly pickleId: string;
  readonly testSteps: readonly { readonly id: string; readonly pickleStepId?: string }[];
}
interface Child {
  readonly scenario?: {
    readonly id: string;
    readonly location: { readonly line: number };
    readonly examples: readonly { readonly tableBody: readonly { readonly id: string; readonly location: { readonly line: number } }[] }[];
  };
  readonly rule?: { readonly children: readonly Child[] };
}
interface Envelope {
  readonly gherkinDocument?: { readonly feature?: { readonly children: readonly Child[] } };
  readonly pickle?: Pickle;
  readonly testCase?: TestCase;
  readonly testCaseStarted?: { readonly id: string; readonly testCaseId: string };
  readonly testStepFinished?: {
    readonly testCaseStartedId: string;
    readonly testStepId: string;
    readonly testStepResult: { readonly status: string; readonly message?: string };
  };
  readonly testCaseFinished?: { readonly testCaseStartedId: string; readonly willBeRetried: boolean };
  readonly parseError?: { readonly source: { readonly uri?: string; readonly location?: { readonly line: number } }; readonly message: string };
}

/** A scenario as it runs. */
interface Running {
  readonly testCase: TestCase;
  status: ScenarioResult['status'];
  steps: number;
  undefinedStep?: string;
  error?: string;
  core?: CoreRecord;
}

const firstLine = (text: string): string => text.split('\n', 1)[0] ?? '';

/** A stream that drops what a formatter of Cucumber writes: the report of urn-forge is the output. */
function sink(): PassThrough {
  const stream = new PassThrough();
  stream.resume();
  return stream;
}

/** The results of the scenarios, from the messages of a run. */
class Collector {
  readonly scenarios: ScenarioResult[] = [];
  readonly parseErrors: ParseError[] = [];
  private readonly lines = new Map<string, number>();
  private readonly pickles = new Map<string, Pickle>();
  private readonly testCases = new Map<string, TestCase>();
  private readonly running = new Map<string, Running>();
  private readonly core: () => CoreRecord | undefined;

  constructor(core: () => CoreRecord | undefined) {
    this.core = core;
  }

  readonly onMessage = (envelope: Envelope): void => {
    if (envelope.gherkinDocument?.feature) this.linesOf(envelope.gherkinDocument.feature.children);
    if (envelope.pickle) this.pickles.set(envelope.pickle.id, envelope.pickle);
    if (envelope.testCase) this.testCases.set(envelope.testCase.id, envelope.testCase);
    if (envelope.parseError) this.parseError(envelope.parseError);
    if (envelope.testCaseStarted) this.started(envelope.testCaseStarted);
    if (envelope.testStepFinished) this.stepFinished(envelope.testStepFinished);
    if (envelope.testCaseFinished && !envelope.testCaseFinished.willBeRetried) this.finished(envelope.testCaseFinished.testCaseStartedId);
  };

  /** The line of each scenario and each row of examples, by its id. */
  private linesOf(children: readonly Child[]): void {
    for (const child of children) {
      if (child.rule) this.linesOf(child.rule.children);
      if (!child.scenario) continue;
      this.lines.set(child.scenario.id, child.scenario.location.line);
      for (const row of child.scenario.examples.flatMap((e) => e.tableBody)) this.lines.set(row.id, row.location.line);
    }
  }

  private parseError({ source, message }: NonNullable<Envelope['parseError']>): void {
    this.parseErrors.push({ file: source.uri ?? '', ...(source.location ? { line: source.location.line } : {}), message: firstLine(message) });
  }

  private started({ id, testCaseId }: NonNullable<Envelope['testCaseStarted']>): void {
    const testCase = this.testCases.get(testCaseId);
    if (testCase) this.running.set(id, { testCase, status: 'passed', steps: 0 });
  }

  private stepFinished({ testCaseStartedId, testStepId, testStepResult }: NonNullable<Envelope['testStepFinished']>): void {
    const run = this.running.get(testCaseStartedId);
    const step = run?.testCase.testSteps.find((s) => s.id === testStepId);
    // A hook is a step of the test case too; only the steps of the scenario count.
    if (!run || step?.pickleStepId === undefined) return;
    run.steps++;
    if (run.status !== 'passed') return;
    if (testStepResult.status === 'UNDEFINED') {
      run.status = 'undefined';
      run.undefinedStep = this.pickles.get(run.testCase.pickleId)?.steps.find((s) => s.id === step.pickleStepId)?.text ?? '';
    } else if (testStepResult.status === 'FAILED') {
      run.status = 'failed';
      // The message of a step starts with the name of the error, such as Error:, which says nothing to the reader.
      run.error = firstLine(testStepResult.message ?? '').replace(/^(?:[A-Z]\w*)?Error: /, '');
      const core = this.core();
      if (core) run.core = core;
    } else if (testStepResult.status !== 'PASSED') {
      run.status = 'other';
    }
  }

  private finished(testCaseStartedId: string): void {
    const run = this.running.get(testCaseStartedId);
    const pickle = run && this.pickles.get(run.testCase.pickleId);
    if (!run || !pickle) return;
    const line = this.lines.get(pickle.astNodeIds.at(-1) ?? '') ?? this.lines.get(pickle.astNodeIds[0] ?? '') ?? 1;
    this.scenarios.push({
      name: pickle.name,
      file: pickle.uri.replaceAll('\\', '/'),
      line,
      status: run.status,
      steps: run.steps,
      ...(run.undefinedStep === undefined ? {} : { undefinedStep: run.undefinedStep }),
      ...(run.error === undefined ? {} : { error: run.error }),
      ...(run.core ? { core: run.core } : {}),
    });
  }
}

/** The support library of one domain: the steps of urn-forge, with each call of the core recorded. */
function supportOf(options: StepOptions, cwd: string, record: (core: CoreRecord | undefined) => void) {
  const recorded = (step: 'run' | 'check', name: string, call: () => StepResult): StepResult => {
    let result: StepResult;
    try {
      result = call();
    } catch (error) {
      record({ step: 'run', name, threw: firstLine(error instanceof Error ? error.message : String(error)) });
      throw error;
    }
    record({ step, name, ok: result.ok, ...(result.ok ? {} : { ...(result.kind ? { kind: result.kind } : {}), failures: result.failures }) });
    return result;
  };
  supportCodeLibraryBuilder.reset(cwd, () => randomUUID(), { requireModules: [], requirePaths: [], importPaths: [], loaders: [] });
  Before(() => {
    record(undefined);
  });
  registerSteps({
    ...options,
    run: (operation, input) => recorded('run', operation, () => options.run(operation, input)),
    check: (definition, value) => recorded('check', definition, () => options.check(definition, value)),
  });
  return supportCodeLibraryBuilder.finalize();
}

/**
 * Runs the scenarios of the feature files with the steps of urn-forge, for one domain. `cwd` is the
 * folder that the files of the results are relative to; `names` keeps the scenarios whose name matches.
 */
export async function runScenarios(options: StepOptions, features: readonly string[], cwd: string, names: readonly string[] = []): Promise<RunResult> {
  let core: CoreRecord | undefined;
  const support = supportOf(options, cwd, (record) => {
    core = record;
  });
  const collector = new Collector(() => core);
  await runCucumber(
    {
      sources: { paths: [...features], defaultDialect: 'en', names: [...names], tagExpression: '', order: 'defined' },
      support,
      runtime: { dryRun: false, failFast: false, filterStacktraces: true, parallel: 0, retry: 0, retryTagFilter: '', strict: true, worldParameters: {} },
      formats: { stdout: 'summary', files: {}, publish: false, options: {} },
    },
    { cwd, stdout: sink(), stderr: sink(), env: {} },
    collector.onMessage,
  );
  return { scenarios: collector.scenarios, parseErrors: collector.parseErrors };
}
