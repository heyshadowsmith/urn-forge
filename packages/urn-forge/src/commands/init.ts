/** `urn-forge init`: writes a starter project. */
import type { CliIo } from '../report.js';
import { initProject, nameProblem } from '../init.js';
import { parseOptions, UsageError } from '../options.js';

export async function initCommand(io: CliIo, argv: readonly string[]): Promise<number> {
  const { values, positionals } = parseOptions('init', argv);
  if (positionals.length > 0) throw new UsageError(`takes no argument: ${positionals.join(' ')}`);
  const namespace = values['namespace'] ?? 'app';
  const domain = values['domain'] ?? 'starter';
  const problem = nameProblem('--namespace', namespace) ?? nameProblem('--domain', domain);
  if (problem) throw new UsageError(problem);
  const result = await initProject({ cwd: io.cwd, namespace, domain });
  if (!result.ok) {
    io.stdout(result.message);
    return 1;
  }
  for (const line of result.lines) io.stdout(line);
  io.stdout('next: npm install, then npx urn-forge compile, then npx urn-forge verify');
  return 0;
}
