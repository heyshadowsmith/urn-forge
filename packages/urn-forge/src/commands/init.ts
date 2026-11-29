/** `urn-forge init`: writes a starter project. */
import { initProject, nameProblem } from '../init.js';
import { parseOptions, UsageError } from '../options.js';
import type { CliIo, Report } from '../report.js';

export async function initCommand(io: CliIo, report: Report, argv: readonly string[]): Promise<number> {
  const { values, positionals } = parseOptions('init', argv);
  if (positionals.length > 0) throw new UsageError(`takes no argument: ${positionals.join(' ')}`);
  const namespace = values['namespace'] ?? 'app';
  const domain = values['domain'] ?? 'starter';
  const problem = nameProblem('--namespace', namespace) ?? nameProblem('--domain', domain);
  if (problem) throw new UsageError(problem);
  const result = await initProject({ cwd: io.cwd, namespace, domain });
  if (!result.ok) {
    report.problem({
      code: result.code,
      severity: 'error',
      ...(result.code === 'package-json-invalid' ? { file: 'package.json' } : {}),
      message: result.message,
    });
    return report.end(1);
  }
  for (const line of result.lines) report.out(line);
  report.out('next: npm install, then npx urn-forge compile, then npx urn-forge verify');
  return report.end(0, { files: result.files });
}
