/**
 * The command line: reads the format, runs the module of the command, and turns each error into its
 * problem and exit code. Each command is in src/commands/, and loads only when it runs.
 */
import { answerWithoutCommand, usageLine } from './usage.js';
import { InternalContractError } from './self.js';
import { display, Report, type CliIo } from './report.js';
import { UsageError } from './options.js';
export { VERSION } from './usage.js';
export { lineOf, Report, type CliIo, type Format, type Problem } from './report.js';

/** The format that a command line asks for, before its options are read: the first --format before --. */
function formatOf(args: readonly string[]): string {
  for (let i = 0; i < args.length && args[i] !== '--'; i++) {
    const arg = args[i]!;
    if (arg === '--format') return args[i + 1] ?? '';
    if (arg.startsWith('--format=')) return arg.slice('--format='.length);
  }
  return 'text';
}

/** Runs a command. Gives the exit code: 0, 1 for a failure, 2 for a usage error, 3 for a failure of urn-forge itself. */
export async function main(argv: readonly string[], io: CliIo = { cwd: process.cwd(), stdout: (t) => console.log(t), stderr: (t) => console.error(t) }): Promise<number> {
  // The help, the version and a command line with no command: as the bin answers them.
  const answered = answerWithoutCommand(argv, io);
  if (answered !== undefined) return answered;
  const [command, ...args] = argv;
  // --format is an option of compile, verify and diff; the report needs it before the options are read.
  const asked = command === 'compile' || command === 'verify' || command === 'diff' ? formatOf(args) : 'text';
  const report = new Report(io, asked === 'json' ? 'json' : 'text', command === 'compile' || command === 'verify' || command === 'diff' ? command : undefined);
  try {
    if (asked !== 'text' && asked !== 'json') throw new UsageError(`--format must be text or json, not "${asked}"`);
    switch (command) {
      case 'init':
        return await (await import('./commands/init.js')).initCommand(io, args);
      case 'compile':
        return await (await import('./commands/compile.js')).compileCommand(io, report, args);
      case 'verify':
        return await (await import('./commands/verify.js')).verifyCommand(io, report, args);
      case 'diff':
        return await (await import('./commands/diff.js')).diffCommand(io, report, args);
      default:
        return 2;
    }
  } catch (error) {
    if (error instanceof InternalContractError) {
      report.problem({ code: 'internal-contract', severity: 'error', message: error.message });
      return report.end(3);
    }
    if (isSystemError(error)) {
      const where = error.path === undefined ? {} : { file: display(io, error.path) };
      report.problem({ code: 'io-error', severity: 'error', ...where, message: `${error.syscall ?? 'the operation'} failed: ${error.code}` });
      return report.end(1);
    }
    if (error instanceof UsageError || (error as { code?: string }).code?.startsWith('ERR_PARSE_ARGS')) {
      if (report.format === 'json') {
        report.problem({ code: 'usage', severity: 'error', message: (error as Error).message });
        return report.end(2);
      }
      io.stderr(usageLine(command, (error as Error).message));
      return 2;
    }
    // A failure that urn-forge does not expect: exit 3, with no stack unless URN_FORGE_DEBUG asks for it.
    const message = error instanceof Error ? error.message : String(error);
    report.problem({ code: 'internal-error', severity: 'error', message });
    if (process.env['URN_FORGE_DEBUG'] && error instanceof Error && error.stack) io.stderr(error.stack);
    return report.end(3);
  }
}

/** An error of the system, such as ENOENT or EACCES, with the call and the path that failed. */
function isSystemError(error: unknown): error is { code: string; syscall?: string; path?: string } {
  const code = (error as { code?: unknown } | null)?.code;
  return error instanceof Error && typeof code === 'string' && /^E[A-Z]+$/.test(code);
}

export { UsageError };
