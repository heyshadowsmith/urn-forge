/**
 * The entry of the bin. A command line with no command of urn-forge is answered here, with the usage and
 * the version alone; a command loads the CLI and its own modules only then.
 */
import type { CliIo } from './report.js';
import { answerWithoutCommand, asksForJson } from './usage.js';

export async function run(argv: readonly string[], io?: CliIo): Promise<number> {
  const answer = answerWithoutCommand(argv, io ?? { stdout: (t) => console.log(t), stderr: (t) => console.error(t) });
  if (answer !== undefined) return answer;
  let main: typeof import('./cli.js').main;
  try {
    ({ main } = await import('./cli.js'));
  } catch (error) {
    // urn-forge cannot load its own modules, such as a dependency missing from the install: exit 3, as each
    // failure of urn-forge, and with --format json the one object, built here, as the Report did not load.
    const out = io ?? { stdout: (t: string) => console.log(t), stderr: (t: string) => console.error(t) };
    const message = `cannot load urn-forge: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`;
    const { CODES } = await import('./codes.js');
    if (asksForJson(argv))
      out.stdout(JSON.stringify({ ok: false, problems: [{ code: 'internal-error', severity: 'error', message, fix: CODES['internal-error'].fix }] }));
    else out.stderr(`urn-forge: internal-error: ${message}\n  fix: ${CODES['internal-error'].fix}`);
    return 3;
  }
  return main(argv, io);
}
