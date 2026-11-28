/** `urn-forge compile`: writes the generated files of each domain. */
import { parseOptions, UsageError } from '../options.js';
import { compileProject, project } from '../project.js';
import { display, type CliIo, type Report } from '../report.js';
import { writeGenerated } from '../write.js';

export async function compileCommand(io: CliIo, report: Report, argv: readonly string[]): Promise<number> {
  const { values, positionals } = parseOptions('compile', argv);
  if (positionals.length > 0) throw new UsageError(`takes no argument: ${positionals.join(' ')}`);
  const p = await project(io, report, values);
  if (!p) return report.end(1);
  const results = compileProject(io, report, p);
  if (!results) return report.end(1);
  const files: { domain: string; status: string; path: string }[] = [];
  for (const result of results) {
    if (results.length > 1) report.out(result.urn);
    for (const line of await writeGenerated(result.domain.outDir, result.files)) {
      const file = { domain: result.urn, status: line.status, path: display(io, line.path) };
      files.push(file);
      report.out(`${file.status.padEnd(10)} ${file.path}`);
    }
  }
  return report.end(0, { files });
}
