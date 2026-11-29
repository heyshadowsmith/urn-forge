#!/usr/bin/env node
// Every check that CI runs, in one command, so that a person or an agent can run them all before a
// pull request:
//
//   npm run check                       all checks
//   npm run check -- --base origin/main also diff and gate 5 against a git ref
//   npm run check -- --quick            leave out the tarball test and the docs build
//
// Each check runs even when one before it fails, so that one failure does not hide another. The
// script exits with 1 when any check fails, and lists the failed checks at the end.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const pkg = join(root, 'packages/urn-forge');
const args = process.argv.slice(2);
const quick = args.includes('--quick');
const baseAt = args.indexOf('--base');
const base = baseAt >= 0 ? args[baseAt + 1] : undefined;
if (baseAt >= 0 && (!base || base.startsWith('--'))) {
  console.error('usage: npm run check -- [--base <git ref>] [--quick]');
  process.exit(2);
}
const ci = process.env.GITHUB_ACTIONS === 'true';

/** The checks, in order: a name, a command, and the folder to run it in. */
const checks = [
  // No secret in a file of the repository, and no known vulnerability in a dependency that the package ships.
  ['secrets', 'npx', ['secretlint', '**/*'], root],
  ['audit', 'npm', ['audit', '--omit=dev'], root],
  // The format of Prettier, then oxlint and ESLint. A problem that eslint-suppressions.json records stays allowed
  // until it is fixed; a new one fails. Run npm run lint:prune after a fix, so that the record only gets shorter.
  ['format', 'npx', ['prettier', '--check', '.'], root],
  ['lint', 'npm', ['run', '-s', 'lint'], root],
  // The Markdown, and the ASD-STE100 of the docs of users and agents, against its record (scripts/ste-check.ts).
  ['markdown', 'npx', ['markdownlint-cli2'], root],
  ['prose', 'node', ['scripts/ste-check.ts'], root],
  // The tests, with the coverage of the pure modules at 100%; then no unused file, export or dependency.
  ['tests', 'npm', ['run', 'test:coverage', '--workspace', 'urn-forge'], root],
  ['dead code', 'npx', ['knip'], root],
  ['typecheck', 'npm', ['run', 'typecheck'], root],
  // With --base, gate 5 runs on self/: it compares its contract with the base.
  ['verify self', 'node', ['bin/urn-forge.js', 'verify', '--config', 'self/urn-forge.config.ts', ...(base ? ['--base', base] : [])], pkg],
  ['scenarios self', 'node', ['bin/urn-forge.js', 'test', '--config', 'self/urn-forge.config.ts'], pkg],
  // The domains here are test domains, which change on purpose: diff is a report, not a failure.
  ...(base ? [['diff against the base (report)', 'npm', ['run', '-s', 'diff:base', '--', base, '--report'], pkg]] : []),
  ...(quick
    ? []
    : [
        ['tarball', 'npm', ['run', '-s', 'test:tarball'], root],
        ['docs build', 'npm', ['run', '-s', 'docs:build'], root],
      ]),
];

const failed = [];
for (const [name, command, commandArgs, cwd] of checks) {
  console.log(ci ? `::group::${name}` : `\n=== ${name}`);
  const run = spawnSync(command, commandArgs, { cwd, stdio: 'inherit' });
  if (ci) console.log('::endgroup::');
  if (run.status !== 0) {
    failed.push(name);
    // A command that cannot start has no status, and its error says why.
    const why = run.error ? `: ${run.error.message}` : '';
    console.log(ci ? `::error::${name} failed${why}` : `--- ${name} failed${why}`);
  }
}
console.log(`\n${checks.length - failed.length} of ${checks.length} checks passed`);
if (failed.length > 0) {
  console.log(`failed: ${failed.join(', ')}`);
  process.exit(1);
}
