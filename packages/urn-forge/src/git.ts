/**
 * The tree of a git commit, read through `git`: the one module that runs it. Each call is guarded: git that
 * answers "no" (an exit code) is an answer, and any other failure, such as an output over the buffer, is a
 * GitReadError, which gate 5 reports as a base that cannot be read.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { relative } from 'node:path';
import { GitReadError, type TreeReader } from './verify/base.js';

/** The longest that one call of git may take. */
const GIT_TIMEOUT_MS = 60_000;

export function gitTree(cwd: string): TreeReader {
  /** The output of git; undefined when git ran and refused, as for a path that is not in a tree. */
  const git = (args: string[]): string | undefined => {
    try {
      // A partial clone can fetch the base from its remote, which can wait for a password: no prompt, and a limit.
      return execFileSync('git', args, {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        maxBuffer: 64 * 1024 * 1024,
        timeout: GIT_TIMEOUT_MS,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
      });
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (typeof (error as { status?: unknown }).status === 'number') return undefined;
      if (code === 'ETIMEDOUT') throw new GitReadError(`git ${args[0]} timed out after ${GIT_TIMEOUT_MS / 1000} s`);
      throw new GitReadError(`git ${args[0]} failed: ${code ?? (error as Error).message}`);
    }
  };
  let top: string | undefined;
  const real = (path: string): string => (existsSync(path) ? realpathSync(path) : path);
  return {
    root: () => (top ??= git(['rev-parse', '--show-toplevel'])?.trim()),
    hasCommit: (ref) => git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]) !== undefined,
    // Paths in the tree of a commit are relative to the root, with forward slashes.
    inTree: (path) =>
      relative(real(top ?? ''), real(path))
        .split('\\')
        .join('/'),
    show: (ref, path) => git(['show', `${ref}:${path}`]),
    list: (ref, dir) => {
      const names = git(['ls-tree', '-r', '--full-tree', '--name-only', ref, '--', dir]);
      if (names === undefined) throw new GitReadError(`git ls-tree refused ${dir} at ${ref}`);
      return names.split('\n').filter((name) => name !== '');
    },
  };
}
