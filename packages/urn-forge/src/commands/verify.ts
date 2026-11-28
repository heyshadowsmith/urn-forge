/** `urn-forge verify`: compiles each domain in memory and runs the gates. */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { GENERATED_FILE } from '../compile.js';
import { gitTree } from '../git.js';
import { filesUnder } from '../files.js';
import { parseOptions, UsageError } from '../options.js';
import { compileProject, project } from '../project.js';
import { display, lineOf, type CliIo, type Report } from '../report.js';
import { boundaryGate } from '../verify/boundary.js';
import { completenessGate, coreProgram } from '../verify/completeness.js';
import { baseContract } from '../verify/base.js';
import { contractGate } from '../verify/contract.js';
import { driftGate } from '../verify/drift.js';
import { gherkinGate } from '../verify/gherkin.js';
import { summarizeVerify, type DomainOutcomes } from '../verify/summary.js';
import type { GateOutcome, GateProblem } from '../verify/types.js';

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
  // Gather: the outcomes of the gates of each domain, from its files, TypeScript and git.
  const gathered: DomainOutcomes[] = [];
  for (const result of results) {
    const d = result.domain;
    const generatedPath = join(d.outDir, GENERATED_FILE);
    // The cache of gate 1 is in node_modules of the folder of the config, and only when that exists.
    const nodeModules = join(p.base, 'node_modules');
    const cacheDir = existsSync(nodeModules) ? join(nodeModules, '.cache', 'urn-forge') : undefined;
    const coreOptions = { corePath: d.corePath, generatedPath, tsconfigPath: p.tsconfigPath, show, ...(cacheDir ? { cacheDir } : {}) };
    const program = coreProgram(coreOptions);
    const found = features(d.featuresPath, show);
    const featureFiles = found.files.map((path) => ({ path: show(path), text: readFileSync(path, 'utf8') }));
    const outcomes: GateOutcome[] = [
      completenessGate(coreOptions, program),
      boundaryGate({ ...coreOptions, shell: p.shell }, typeof program === 'string' ? program : program.program),
      gherkinGate({ model: result.compiled.model, applications: result.compiled.applications, features: featureFiles, inputProblems: found.problems }),
      await driftGate(d.outDir, result.files, show),
    ];
    if (values['base'] !== undefined) {
      const manifestFile = show(d.manifestPath);
      outcomes.push(
        contractGate({
          base: values['base'],
          old: baseContract(gitTree(dirname(d.manifestPath)), { manifest: d.manifestPath, features: d.featuresPath }, values['base'], show),
          next: { side: { model: result.compiled.model, applications: result.compiled.applications }, features: featureFiles },
          at: (path) => {
            const line = lineOf(result.text, path);
            return { file: manifestFile, ...(line ? { line } : {}) };
          },
        }),
      );
    }
    gathered.push({ urn: result.urn, manifestWarnings: result.compiled.diagnostics.filter((x) => x.severity === 'warning').length, outcomes });
  }
  // Decide, then render.
  const summary = summarizeVerify(gathered);
  for (const d of summary.domains) {
    if (summary.domains.length > 1) report.out(d.urn);
    for (const outcome of d.outcomes) {
      report.out(`gate ${outcome.gate}  ${outcome.name.padEnd(12)}  ${outcome.pass ? 'PASS' : 'FAIL'}  ${outcome.summary}`);
      for (const problem of outcome.problems) report.problem({ ...problem, domain: d.urn }, '    ');
    }
  }
  const domains = summary.domains.map((d) => ({ urn: d.urn, gates: d.outcomes.map((o) => ({ gate: o.gate, name: o.name, pass: o.pass, summary: o.summary })) }));
  const gates = domains.flatMap((d) => d.gates.map((g) => ({ domain: d.urn, ...g })));
  report.out(summary.verdict);
  return report.end(summary.passed ? 0 : 1, { gates, domains, warnings: summary.warnings });
}
