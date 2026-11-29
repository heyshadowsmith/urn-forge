/** `urn-forge compile`: writes the generated files of each domain. */
import { parseOptions, UsageError } from '../options.js';
import { compileProject, project, stopped } from '../project.js';
import { display, ioProblem, isSystemError, type CliIo, type Report } from '../report.js';
import { writeGenerated } from '../write.js';

export async function compileCommand(io: CliIo, report: Report, argv: readonly string[]): Promise<number> {
  const { values, positionals } = parseOptions('compile', argv);
  if (positionals.length > 0) throw new UsageError(`takes no argument: ${positionals.join(' ')}`);
  const p = await project(io, report, values);
  if (!p) {
    report.out(`compile failed: ${stopped(report, 'config')}`);
    return report.end(1);
  }
  const results = compileProject(io, report, p);
  if (!results) {
    report.out(`compile failed: ${stopped(report, 'manifest')}`);
    return report.end(1);
  }
  const files: { domain: string; status: string; path: string }[] = [];
  try {
    for (const result of results) {
      if (results.length > 1) report.out(result.urn);
      await writeGenerated(result.domain.outDir, result.files, undefined, (line) => {
        const file = { domain: result.urn, status: line.status, path: display(io, line.path) };
        files.push(file);
        report.out(`${file.status.padEnd(10)} ${file.path}`);
      });
    }
  } catch (error) {
    // A write that fails keeps the record of each file written before it: the report says what is on disk.
    if (!isSystemError(error)) throw error;
    report.problem(ioProblem(io, error));
    report.out('compile failed: a generated file cannot be written');
    return report.end(1, { files });
  }
  const count = (status: string): number => files.filter((f) => f.status === status).length;
  report.out(`compile passed: ${count('wrote')} written, ${count('unchanged')} unchanged, ${count('removed')} removed`);
  return report.end(0, { files });
}
