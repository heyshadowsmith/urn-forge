/**
 * The output of the commands: the port of the working directory and the two streams, the problems, and the
 * report that writes them as text or as one JSON object. A command module imports this, never cli.ts.
 */
import { isAbsolute, relative, resolve } from 'node:path';
import { isNode, LineCounter, parseDocument } from 'yaml';
import { fixOf, type Code, type Command } from './codes.js';
import type { Diagnostic, Path } from './diagnostics.js';
import { brokenBy, decide } from './self.js';

export interface CliIo {
  readonly cwd: string;
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
  /** The environment, which a test gives; process.env when it is absent. */
  readonly env?: Readonly<Record<string, string | undefined>>;
}

/** Whether a variable of the environment is on: set, and not empty, 0 or false. */
export function isOn(value: string | undefined): boolean {
  return value !== undefined && !['', '0', 'false'].includes(value.toLowerCase());
}

/** A problem as the commands report it: a stable code, where it is, what is wrong, and (from its code) the fix. */
export interface Problem {
  readonly code: Code;
  readonly severity: 'error' | 'warning';
  readonly file?: string;
  readonly line?: number;
  /** The place in the manifest or the config, as a path of keys. */
  readonly path?: Path;
  readonly message: string;
  /** The URN of the domain of the problem, when it is known. */
  readonly domain?: string;
}

export type Format = 'text' | 'json';

/** The keys of the report of each command, empty: the report of a failure has them too. */
const EMPTY_REPORT: Readonly<Record<Command, Record<string, unknown>>> = {
  init: { files: [] },
  compile: { files: [] },
  verify: { gates: [], domains: [], warnings: 0 },
  diff: { changes: [] },
};

/**
 * The output of a command. As text, it writes each line as it comes, and each problem with its fix on
 * the next line. As JSON, it writes nothing until the end, and then one object to stdout.
 */
export class Report {
  readonly problems: Problem[] = [];
  private readonly io: CliIo;
  readonly format: Format;
  /** The command, whose JSON report keeps the definition <command>_report of self/. */
  private readonly command: Command | undefined;

  constructor(io: CliIo, format: Format, command?: Command) {
    this.io = io;
    this.format = format;
    this.command = command;
  }

  private get definition(): 'init_report' | 'compile_report' | 'verify_report' | 'diff_report' | undefined {
    return this.command && `${this.command}_report`;
  }

  /** A line of text for stdout; nothing as JSON. */
  out(text: string): void {
    if (this.format === 'text') this.io.stdout(text);
  }

  /**
   * A problem: on stdout, as each line of the report of the command, and on stderr only when urn-forge
   * itself failed. A wrong command line goes to stderr too, but it is no problem of a report.
   */
  problem(problem: Problem, indent = ''): void {
    this.problems.push(problem);
    if (this.format !== 'text') return;
    const write = problem.code === 'internal-error' || problem.code === 'internal-contract' ? this.io.stderr : this.io.stdout;
    const where = problem.file ? `${problem.file}${problem.line ? `:${problem.line}` : ''}  ` : '';
    write(`${indent}${where}${problem.severity}  ${problem.code}  ${problem.message}`);
    write(`${indent}  fix: ${fixFor(problem.code, problem.severity, this.command)}`);
  }

  /** Ends the command with its exit code: as JSON, writes the one object. */
  end(code: number, extra: Record<string, unknown> = {}): number {
    if (this.format === 'json') {
      // A key with no value is absent, not null: the manifest has no null.
      const problems = this.problems.map((p) => ({
        code: p.code,
        severity: p.severity,
        ...(p.file !== undefined ? { file: p.file } : {}),
        ...(p.line !== undefined ? { line: p.line } : {}),
        ...(p.path !== undefined ? { path: p.path } : {}),
        ...(p.domain !== undefined ? { domain: p.domain } : {}),
        message: p.message,
        fix: fixFor(p.code, p.severity, this.command),
      }));
      // Each key of the report of the command, empty when it does not apply, so that its shape is one on each path.
      const value = { ok: code === 0, ...(this.command ? EMPTY_REPORT[this.command] : {}), ...extra, problems };
      // urn-forge checks its own report against self/ before it writes it.
      const broken = this.definition && brokenBy(this.definition, value);
      if (broken) {
        // urn-forge itself failed: exit 3, as for internal-error, with the keys of the command.
        this.io.stdout(
          JSON.stringify({
            ok: false,
            ...(this.command ? EMPTY_REPORT[this.command] : {}),
            problems: [{ code: 'internal-contract', severity: 'error', message: broken, fix: fixFor('internal-contract', 'error', this.command) }],
          }),
        );
        return 3;
      }
      this.io.stdout(JSON.stringify(value));
    }
    return code;
  }
}

/** A path as the output shows it: relative to the working directory, with forward slashes. */
export function display(io: CliIo, path: string): string {
  const shown = relative(io.cwd, path);
  return (shown.startsWith('..') || isAbsolute(shown) ? resolve(io.cwd, path) : shown).split('\\').join('/') || '.';
}

/** Why a file cannot be read, as the message of its problem: "the manifest is a folder, not a file". */
export function unreadable(what: string, error: unknown): string {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  if (code === 'ENOENT' || code === 'ENOTDIR') return `the ${what} does not exist`;
  if (code === 'EISDIR') return `the ${what} is a folder, not a file`;
  if (code === 'EACCES' || code === 'EPERM') return `the ${what} cannot be read: permission denied`;
  return `the ${what} cannot be read: ${code ?? String(error)}`;
}

/** The line of a path in a YAML text, or of the nearest part of it that exists. */
/** The last manifest that lineOf parsed, so that the diagnostics of one manifest parse it once. */
let parsed: { readonly text: string; readonly counter: LineCounter; readonly document: ReturnType<typeof parseDocument> } | undefined;

export function lineOf(text: string, path: Path): number | undefined {
  if (parsed?.text !== text) {
    const counter = new LineCounter();
    parsed = { text, counter, document: parseDocument(text, { lineCounter: counter, keepSourceTokens: true }) };
  }
  const { counter, document } = parsed;
  for (let length = path.length; length >= 0; length--) {
    const node = document.getIn(path.slice(0, length), true);
    if (isNode(node) && node.range) return counter.linePos(node.range[0]).line;
  }
  return undefined;
}

/** The diagnostics of a manifest as problems, each at its line, and of its domain when the manifest names one. */
export function showDiagnostics(report: Report, file: string, text: string, diagnostics: readonly Diagnostic[], domain?: string): void {
  for (const d of diagnostics) {
    const line = d.line ?? lineOf(text, d.path);
    report.problem({ code: d.code, severity: d.severity, file, ...(line ? { line } : {}), path: d.path, message: d.message, ...(domain ? { domain } : {}) });
  }
}

/** The fix of a code, from urn-forge's own contract (fix_of of self/), which also checks the severity and the command of the problem. */
export function fixFor(code: Code, severity: 'error' | 'warning', command: Command | undefined): string {
  // self: the fixes of urn-forge's own failures are read directly, so that a fix_of that fails can still be reported.
  if (code === 'internal-contract' || code === 'internal-error') return fixOf(code);
  return decide('fix_of', { code, severity, ...(command ? { command } : {}) }).value.fix;
}

/** An error of the system, such as ENOENT or EACCES, with the call and the path that failed. */
export function isSystemError(error: unknown): error is Error & { code: string; syscall?: string; path?: string } {
  const code = (error as { code?: unknown } | null)?.code;
  return error instanceof Error && typeof code === 'string' && /^E[A-Z]+$/.test(code);
}

/** The io-error problem of an error of the system. */
export function ioProblem(io: CliIo, error: { code: string; syscall?: string; path?: string }): Problem {
  return {
    code: 'io-error',
    severity: 'error',
    ...(error.path === undefined ? {} : { file: display(io, error.path) }),
    message: `${error.syscall ?? 'the operation'} failed: ${error.code}`,
  };
}
