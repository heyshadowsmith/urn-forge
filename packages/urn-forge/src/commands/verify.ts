/** `urn-forge verify`: compiles each domain in memory and runs the gates. */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { compileManifest, GENERATED_FILE } from '../compile.js';
import { filesUnder } from '../files.js';
import { parseOptions, UsageError } from '../options.js';
import { compileProject, project, type DomainProject } from '../project.js';
import { display, lineOf, type CliIo, type Report } from '../report.js';
import { boundaryGate } from '../verify/boundary.js';
import { completenessGate, coreProgram } from '../verify/completeness.js';
import { contractGate, type ContractGateInput } from '../verify/contract.js';
import { driftGate } from '../verify/drift.js';
import { gherkinGate } from '../verify/gherkin.js';
import type { GateOutcome, GateProblem } from '../verify/types.js';

/** The contract at a git ref: the manifest and the features of a domain at their paths of the working tree. */
function baseContract(io: CliIo, d: DomainProject, ref: string): ContractGateInput['old'] {
  const git = (args: string[]): string =>
    execFileSync('git', args, { cwd: dirname(d.manifestPath), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  let root: string;
  try {
    root = git(['rev-parse', '--show-toplevel']).trim();
  } catch {
    return { problem: 'the manifest is not in a git repository' };
  }
  try {
    git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);
  } catch {
    return { problem: `${ref} is not a commit of this repository: fetch it, with enough history, or give another ref` };
  }
  // Paths in the tree of a commit are relative to the root, with forward slashes.
  const real = (path: string): string => (existsSync(path) ? realpathSync(path) : path);
  const inTree = (path: string): string => relative(real(root), real(path)).split('\\').join('/');
  let text: string;
  try {
    text = git(['show', `${ref}:${inTree(d.manifestPath)}`]);
  } catch {
    return { nothing: `the manifest is new since ${ref}` };
  }
  const compiled = compileManifest(text);
  if (!compiled.model) return { nothing: `the manifest at ${ref} does not compile` };
  const names = git(['ls-tree', '-r', '--full-tree', '--name-only', ref, '--', inTree(d.featuresPath)])
    .split('\n')
    .filter((name) => name.endsWith('.feature'));
  const features = names.map((name) => ({ path: display(io, join(root, name)), text: git(['show', `${ref}:${name}`]) }));
  return { side: { model: compiled.model, applications: compiled.applications }, features };
}

/** The .feature files of a path, and the problems of the path: it does not exist, or it is not a .feature file. */
function features(path: string, show: (path: string) => string): { files: string[]; problems: GateProblem[] } {
  const problem = (message: string): GateProblem => ({ code: 'missing-input', severity: 'error', file: show(path), message });
  if (!existsSync(path)) return { files: [], problems: [problem('the features path does not exist, so gate 3 would read no scenario')] };
  if (!statSync(path).isDirectory() && !path.endsWith('.feature')) return { files: [], problems: [problem('the features path is a file, and not a .feature file')] };
  return { files: filesUnder(path, (name) => name.endsWith('.feature')).sort(), problems: [] };
}

export async function verifyCommand(io: CliIo, report: Report, argv: readonly string[]): Promise<number> {
  const { values, positionals } = parseOptions('verify', argv);
  if (positionals.length > 0) throw new UsageError(`takes no argument: ${positionals.join(' ')}`);
  const p = await project(io, report, values);
  if (!p) {
    report.out(`verify failed: ${report.problems.some((x) => x.code === 'config-unreadable') ? 'the config cannot be read' : 'the config is not valid'}`);
    return report.end(1, { gates: [], domains: [] });
  }
  const results = compileProject(io, report, p);
  if (!results) {
    report.out(`verify failed: ${report.problems.some((x) => x.code === 'manifest-unreadable') ? 'the manifest cannot be read' : 'the manifest does not compile'}`);
    return report.end(1, { gates: [], domains: [] });
  }
  const show = (path: string): string => display(io, path);
  const several = results.length > 1;
  const domains: { urn: string; gates: { gate: number; name: string; pass: boolean; summary: string }[] }[] = [];
  const failures: string[] = [];
  // The warnings of the manifest, such as deprecated-use, count with those of the gates.
  let warnings = results.reduce((n, r) => n + r.compiled.diagnostics.filter((d) => d.severity === 'warning').length, 0);
  // A problem of the shared shell is shown once, not once for each domain.
  const shellProblems = new Set<string>();
  let ran = '';
  for (const result of results) {
    const d = result.domain;
    const generatedPath = join(d.outDir, GENERATED_FILE);
    const coreOptions = { corePath: d.corePath, generatedPath, tsconfigPath: p.tsconfigPath, show };
    const program = coreProgram(coreOptions);
    const found = features(d.featuresPath, show);
    const featureFiles = found.files.map((path) => ({ path: show(path), text: readFileSync(path, 'utf8') }));
    const boundary = boundaryGate({ ...coreOptions, shell: p.shell }, program);
    const outcomes: GateOutcome[] = [
      completenessGate(coreOptions, program),
      {
        ...boundary,
        problems: boundary.problems.filter((problem) => {
          const key = `${problem.code} ${problem.file} ${problem.line ?? ''} ${problem.message}`;
          if (shellProblems.has(key)) return false;
          shellProblems.add(key);
          return true;
        }),
      },
      gherkinGate({ model: result.compiled.model, applications: result.compiled.applications, features: featureFiles, inputProblems: found.problems }),
      await driftGate(d.outDir, result.files, show),
    ];
    if (values['base'] !== undefined) {
      const manifestFile = show(d.manifestPath);
      outcomes.push(
        contractGate({
          base: values['base'],
          old: baseContract(io, d, values['base']),
          next: { side: { model: result.compiled.model, applications: result.compiled.applications }, features: featureFiles },
          at: (path) => {
            const line = lineOf(result.text, path);
            return { file: manifestFile, ...(line ? { line } : {}) };
          },
        }),
      );
    }
    if (several) report.out(result.urn);
    for (const outcome of outcomes) {
      report.out(`gate ${outcome.gate}  ${outcome.name.padEnd(12)}  ${outcome.pass ? 'PASS' : 'FAIL'}  ${outcome.summary}`);
      for (const problem of outcome.problems) {
        if (problem.severity === 'warning') warnings++;
        report.problem({ ...problem, domain: result.urn }, '    ');
      }
    }
    domains.push({ urn: result.urn, gates: outcomes.map((o) => ({ gate: o.gate, name: o.name, pass: o.pass, summary: o.summary })) });
    const failed = outcomes.filter((o) => !o.pass).map((o) => o.gate);
    if (failed.length > 0) failures.push(several ? `${result.urn} gate ${failed.join(', ')}` : `gate ${failed.join(', ')}`);
    ran = `gates ${outcomes.map((o) => o.gate).join(', ')}`;
  }
  const gates = domains.flatMap((d) => d.gates.map((g) => ({ domain: d.urn, ...g })));
  const extra = { gates, domains, warnings };
  if (failures.length > 0) {
    report.out(`verify failed: ${failures.join('; ')}`);
    return report.end(1, extra);
  }
  const what = several ? `${results.length} domains, ${ran}` : ran;
  report.out(warnings > 0 ? `verify passed with ${warnings} warning(s) (${what})` : `verify passed (${what})`);
  return report.end(0, extra);
}
