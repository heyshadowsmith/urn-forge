#!/usr/bin/env node
// The hook of Claude Code after each edit (.claude/settings.json): the checks of npm run check that apply to
// one file, on the file that the agent edited, so that the agent sees a problem at once and not at the end.
// It reads the event of the hook on stdin. On a problem it writes the output of the checks to stderr and
// exits with 2, which Claude Code gives back to the agent. A file that no check applies to passes.
//
//   code (.ts, .mts, .js, .mjs)     Prettier, oxlint, ESLint
//   data (.json, .yml, .yaml)       Prettier; ESLint (actionlint) too on a workflow
//   Markdown (.md)                  markdownlint; the ASD-STE100 check on the docs of users and agents
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

/** The path of the edited file, relative to the root; undefined when it is not a file of the repository. */
function editedFile(): string | undefined {
  const event = JSON.parse(readFileSync(0, 'utf8')) as { tool_input?: { file_path?: unknown } };
  const file = event.tool_input?.file_path;
  if (typeof file !== 'string') return undefined;
  const relative = path.relative(root, path.resolve(root, file));
  const outside = relative.startsWith('..') || path.isAbsolute(relative) || !existsSync(path.join(root, relative));
  return outside ? undefined : relative.split(path.sep).join('/');
}

/** The commands that check a file, each as a binary of node_modules/.bin and its arguments. */
function checksOf(file: string): string[][] {
  if (/\.(?:ts|mts|js|mjs)$/.test(file)) {
    return [
      ['prettier', '--check', '--ignore-unknown', file],
      // A file that oxlint ignores (such as docs/.vitepress/**) passes, as ESLint's --no-warn-ignored does below.
      ['oxlint', '--no-error-on-unmatched-pattern', file],
      ['eslint', '--no-warn-ignored', file],
    ];
  }
  if (file.startsWith('.github/workflows/') && /\.ya?ml$/.test(file)) {
    return [
      ['prettier', '--check', file],
      ['eslint', '--no-warn-ignored', file],
    ];
  }
  if (/\.(?:json|ya?ml)$/.test(file)) return [['prettier', '--check', '--ignore-unknown', file]];
  if (file.endsWith('.md')) return [['markdownlint-cli2', file]];
  return [];
}

const file = editedFile();
if (file !== undefined) {
  const failures: string[] = [];
  for (const [bin = '', ...args] of checksOf(file)) {
    const run = spawnSync(path.join(root, 'node_modules/.bin', bin), args, { cwd: root, encoding: 'utf8' });
    if (run.status !== 0) failures.push(`${bin} ${args.join(' ')}\n${run.stdout}${run.stderr}${run.error?.message ?? ''}`.trim());
  }
  const prose = JSON.parse(readFileSync(path.join(root, 'ste.config.json'), 'utf8')) as { include: string[] };
  if (file.endsWith('.md') && prose.include.some((glob) => path.matchesGlob(file, glob))) {
    const run = spawnSync(process.execPath, [path.join(root, 'scripts/ste-check.ts')], { cwd: root, encoding: 'utf8' });
    if (run.status !== 0) failures.push(`node scripts/ste-check.ts\n${run.stdout}${run.stderr}`.trim());
  }
  if (failures.length > 0) {
    process.stderr.write(`The checks of ${file} failed. Fix the file, or run npm run format for the format:\n\n${failures.join('\n\n')}\n`);
    process.exitCode = 2;
  }
}
