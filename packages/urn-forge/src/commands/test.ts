/**
 * `urn-forge test`: runs the scenarios of each domain with its core and the steps of urn-forge. Each domain
 * compiles in memory first, and its generated file must be current, so that the scenarios never run
 * against an old harness. It runs code of the project, the core; it writes no file of the project.
 */
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { generatedFileName } from '../compile.js';
import type { DomainProject } from '../project-paths.js';
import { parseOptions, UsageError } from '../options.js';
import { compileProject, project, stopped, type CompiledDomain } from '../project.js';
import { display, type CliIo, type Problem, type Report } from '../report.js';
import { outcomeOf, stoppedBy, testVerdict, type DomainRun } from '../gherkin/outcome.js';
import type { StepOptions, StepResult } from '../gherkin/steps.js';
import { driftGate } from '../verify/drift.js';
import { featuresProblem, stateOf } from '../verify/inputs.js';
import { readGenerated } from '../write.js';

type Loaded = { readonly steps: StepOptions } | { readonly problem: Problem };

const firstLine = (error: unknown): string => (error instanceof Error ? error.message : String(error)).split('\n', 1)[0] ?? '';

/**
 * Imports a module of the project; tsx, which the bin registers, loads its TypeScript. The URL names the
 * version of the file, so that a second run in one process, as in a test, loads a file that changed.
 */
async function importModule(file: string): Promise<Record<string, unknown>> {
  const { mtimeMs, size } = statSync(file);
  return (await import(`${pathToFileURL(file).href}?version=${mtimeMs}-${size}`)) as Record<string, unknown>;
}

/** The generated file and the core of a domain, loaded, as the steps need them; or the problem that stops it. */
async function load(io: CliIo, d: DomainProject, domain: string): Promise<Loaded> {
  const generatedPath = path.join(d.outDir, generatedFileName(domain));
  const failed = (path: string, message: string): Loaded => ({ problem: { code: 'core-load-failed', severity: 'error', file: display(io, path), message } });
  if (!existsSync(d.corePath))
    return { problem: { code: 'core-not-found', severity: 'error', file: display(io, d.corePath), message: 'the core file does not exist' } };
  let generated: Record<string, unknown>;
  let module: Record<string, unknown>;
  try {
    generated = await importModule(generatedPath);
  } catch (error) {
    return failed(generatedPath, `the generated file does not load: ${firstLine(error)}`);
  }
  try {
    module = await importModule(d.corePath);
  } catch (error) {
    return failed(d.corePath, `the core does not load: ${firstLine(error)}`);
  }
  const operations = Object.keys(generated['Operations'] as Record<string, unknown>);
  const isCore = (value: unknown): boolean =>
    typeof value === 'object' && value !== null && operations.every((o) => typeof (value as Record<string, unknown>)[o] === 'function');
  // The export named core, as the starter has it, or else the one export with a function for each operation.
  const exports = Object.entries(module).filter(([, value]) => isCore(value));
  const core = exports.find(([name]) => name === 'core')?.[1] ?? (exports.length === 1 ? exports[0]?.[1] : undefined);
  if (core === undefined) return failed(d.corePath, `no export of the core has a function for each operation: ${operations.join(', ')}`);
  const runOperation = generated['runOperation'] as (core: unknown, operation: never, input: unknown) => StepResult;
  return {
    steps: {
      Definitions: generated['Definitions'] as StepOptions['Definitions'],
      Operations: generated['Operations'] as StepOptions['Operations'],
      check: generated['check'] as StepOptions['check'],
      run: (operation, input) => runOperation(core, operation, input),
    },
  };
}

/** Runs the scenarios of one domain, or gives the problems that stop it before them. */
async function testDomain(io: CliIo, result: CompiledDomain, names: readonly string[]): Promise<{ run: DomainRun; problems: readonly Problem[] }> {
  const d = result.domain;
  const show = (file: string): string => display(io, file);
  const stop = (problems: readonly Problem[]): { run: DomainRun; problems: readonly Problem[] } => ({
    run: { urn: result.urn, stopped: stoppedBy(problems[0]?.code ?? '') },
    problems,
  });
  const drift = driftGate(d.outDir, await readGenerated(d.outDir, result.files), result.files, show);
  if (!drift.pass) return stop(drift.problems);
  const input = featuresProblem(d.featuresPath, stateOf(d.featuresPath), show);
  if (input) return stop([input]);
  const loaded = await load(io, d, result.compiled.model.header.domain);
  if ('problem' in loaded) return stop([loaded.problem]);
  const { runScenarios } = await import('../gherkin/run.js');
  const outcome = outcomeOf(await runScenarios(loaded.steps, [d.featuresPath], io.cwd, names), show(d.featuresPath), names.length > 0);
  return { run: { urn: result.urn, outcome }, problems: outcome.problems };
}

export async function testCommand(io: CliIo, report: Report, argv: readonly string[]): Promise<number> {
  const { values, positionals } = parseOptions('test', argv);
  if (positionals.length > 0) throw new UsageError(`takes no argument: ${positionals.join(' ')}`);
  const names = values.name === undefined ? [] : [values.name];
  for (const name of names) {
    try {
      new RegExp(name);
    } catch {
      throw new UsageError(`--name is not a regular expression: ${name}`);
    }
  }
  const p = await project(io, report, values);
  if (!p) {
    report.out(`test failed: ${stopped(report, 'config')}`);
    return report.end(1, { domains: [] });
  }
  const results = compileProject(io, report, p);
  if (!results) {
    report.out(`test failed: ${stopped(report, 'manifest')}`);
    return report.end(1, { domains: [] });
  }
  const runs: DomainRun[] = [];
  for (const result of results) {
    const { run, problems } = await testDomain(io, result, names);
    runs.push(run);
    const line = 'outcome' in run ? run.outcome.summary : `FAIL  ${run.stopped}`;
    report.out(`${result.urn}  ${line}`);
    for (const problem of problems) report.problem({ ...problem, domain: result.urn }, ' '.repeat(4));
  }
  const domains = runs.map((r) => ({ domain: r.urn, ...('outcome' in r ? r.outcome.counts : { scenarios: 0, passed: 0, failed: 0, steps: 0 }) }));
  const verdict = testVerdict(runs);
  report.out(verdict);
  return report.end(verdict === 'test passed' ? 0 : 1, { domains });
}
