/** `urn-forge verify`: compiles each domain in memory and runs the gates. */
import { dirname, join } from 'node:path';
import { generatedFileName } from '../compile.js';
import { gitTree } from '../git.js';
import { parseOptions, UsageError } from '../options.js';
import { compileProject, project, stopped } from '../project.js';
import type { DomainProject, Project } from '../project-paths.js';
import { display, lineOf, type CliIo, type Report } from '../report.js';
import { boundaryGate } from '../verify/boundary.js';
import { completenessGate, coreProgram, type SourceFiles } from '../verify/completeness.js';
import { baseContract } from '../verify/base.js';
import { contractGate } from '../verify/contract.js';
import { driftGate } from '../verify/drift.js';
import { readGenerated } from '../write.js';
import { gherkinGate } from '../verify/gherkin.js';
import { summarizeVerify, type DomainOutcomes } from '../verify/summary.js';
import { cacheFolder, gatherFeatures, stateOf } from '../verify/inputs.js';
import type { GateOutcome } from '../verify/types.js';

/** Gate 2 checks the shell that each domain declares, so verify needs a config: false, with its problem, without one. */
function declaresShell(io: CliIo, report: Report, p: Project): boolean {
  if (p.domains.every((d) => d.shellPaths !== undefined)) return true;
  report.problem({
    code: 'config-invalid',
    severity: 'error',
    file: display(io, p.configPath),
    message: `verify needs ${display(io, p.configPath)}, with the shell of each domain: export default defineConfig({ domains: [{ shell: [] }] })`,
  });
  return false;
}

/** The declared shell of a domain, which declaresShell has checked. */
const shellOf = (d: DomainProject): readonly string[] => d.shellPaths ?? [];

export async function verifyCommand(io: CliIo, report: Report, argv: readonly string[]): Promise<number> {
  const { values, positionals } = parseOptions('verify', argv);
  if (positionals.length > 0) throw new UsageError(`takes no argument: ${positionals.join(' ')}`);
  const p = await project(io, report, values);
  if (!p || !declaresShell(io, report, p)) {
    report.out(`verify failed: ${stopped(report, 'config')}`);
    return report.end(1, { gates: [], domains: [] });
  }
  const results = compileProject(io, report, p);
  if (!results) {
    report.out(`verify failed: ${stopped(report, 'manifest')}`);
    return report.end(1, { gates: [], domains: [] });
  }
  const show = (path: string): string => display(io, path);
  // Gather: the outcomes of the gates of each domain, from its files, TypeScript and git.
  const gathered: DomainOutcomes[] = [];
  // One tsconfig for each run, so one set of parsed files for its domains.
  const sourceFiles: SourceFiles = new Map();
  for (const result of results) {
    const d = result.domain;
    const generatedPath = join(d.outDir, generatedFileName(result.compiled.model.header.domain));
    const cacheDir = cacheFolder(p.base, stateOf(join(p.base, 'node_modules')));
    const coreOptions = { corePath: d.corePath, generatedPath, tsconfigPath: p.tsconfigPath, show, sourceFiles, ...(cacheDir ? { cacheDir } : {}) };
    const program = coreProgram(coreOptions);
    const found = gatherFeatures(d.featuresPath, show);
    const featureFiles = found.files;
    const outcomes: GateOutcome[] = [
      completenessGate(coreOptions, program),
      boundaryGate({ ...coreOptions, shell: shellOf(d) }, typeof program === 'string' ? program : program.program),
      gherkinGate({ model: result.compiled.model, applications: result.compiled.applications, features: featureFiles, inputProblems: found.problems }),
      driftGate(d.outDir, await readGenerated(d.outDir, result.files), result.files, show),
    ];
    if (values['base'] !== undefined) {
      const manifestFile = show(d.manifestPath);
      outcomes.push(
        contractGate({
          base: values['base'],
          old: baseContract(gitTree(dirname(d.manifestPath)), { manifest: d.manifestPath, features: d.featuresPath, urn: result.urn }, values['base'], show),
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
  const domains = summary.domains.map((d) => ({
    urn: d.urn,
    gates: d.outcomes.map((o) => ({ gate: o.gate, name: o.name, pass: o.pass, summary: o.summary })),
  }));
  const gates = domains.flatMap((d) => d.gates.map((g) => ({ domain: d.urn, ...g })));
  report.out(summary.verdict);
  return report.end(summary.passed ? 0 : 1, { gates, domains, warnings: summary.warnings });
}
