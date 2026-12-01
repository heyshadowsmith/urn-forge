#!/usr/bin/env node
// The path a person takes outside this repository: pack urn-forge, install the tarball in a new
// project, run `urn-forge init`, then compile, verify and test. Each step must succeed.
// Then a wrong core must fail test, and a hand edit of a generated file must fail verify,
// so a green run is not an accident. Then the same project with pnpm, which does not put the bin of a
// dependency of a dependency in node_modules/.bin: test runs the scenarios with the copy of the test
// runner of urn-forge, and the project depends on no test runner of its own.
//
// Run with `npm run test:tarball`. It needs the npm registry for urn-forge's dependencies, and corepack for pnpm.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const packageDir = fileURLToPath(new URL('..', import.meta.url));
const work = mkdtempSync(join(tmpdir(), 'urn-forge-tarball-'));
const project = join(work, 'my-domain');
let failed = false;

/** The temporary folder goes also when the script is stopped: Node runs no finally on a signal. */
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    rmSync(work, { recursive: true, force: true });
    console.error(`\nstopped by ${signal}: removed ${work}`);
    process.exit(signal === 'SIGINT' ? 130 : 143);
  });
}

/** Runs a command; gives its exit code and its output (stdout and stderr together). */
// Each command runs asynchronously, so that the handler of a signal runs while a command runs.
async function run(command, args, cwd) {
  console.log(`\n$ ${[command, ...args].join(' ')}`);
  try {
    const { stdout, stderr } = await promisify(execFile)(command, args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const output = `${stdout}${stderr}`;
    process.stdout.write(output);
    return { code: 0, output, stdout };
  } catch (error) {
    const output = `${error.stdout ?? ''}${error.stderr ?? ''}`;
    process.stdout.write(output);
    return { code: typeof error.code === 'number' ? error.code : 1, output };
  }
}

/** Records a check: ok, or FAIL, which fails the script at its end. */
function check(label, condition) {
  console.log(`${condition ? 'ok  ' : 'FAIL'}  ${label}`);
  if (!condition) failed = true;
}

try {
  const packed = await run('npm', ['pack', '--pack-destination', work], packageDir);
  const tarball = join(work, (packed.stdout ?? '').trim().split('\n').at(-1));
  check('npm pack makes a tarball', packed.code === 0 && tarball.endsWith('.tgz'));

  mkdirSync(project);
  check('npm init', (await run('npm', ['init', '-y'], project)).code === 0);
  check('npm install <tarball>', (await run('npm', ['install', '--no-audit', '--no-fund', tarball], project)).code === 0);

  const init = await run('npx', ['urn-forge', 'init', '--namespace', 'acme', '--domain', 'billing'], project);
  check('urn-forge init', init.code === 0 && init.output.includes('next: npm install, then npx urn-forge compile, then npx urn-forge verify'));
  check('init installs the Claude Code skill', readFileSync(join(project, '.claude/skills/urn-forge/SKILL.md'), 'utf8').startsWith('---\nname: urn-forge\n'));
  check('package.json is an ES module package', JSON.parse(readFileSync(join(project, 'package.json'), 'utf8')).type === 'module');

  check('compile', (await run('npm', ['run', 'compile'], project)).code === 0);
  const verify = await run('npm', ['run', 'verify'], project);
  check('verify passes with no warning', verify.code === 0 && verify.output.includes('verify passed (gates 1, 2, 3, 4)'));

  const features = await run('npm', ['run', 'test:features'], project);
  check('every scenario passes', features.code === 0 && features.output.includes('urn:acme:billing  PASS  11 scenario(s), 22 step(s)'));
  check('the project depends on no test runner', !readFileSync(join(project, 'package.json'), 'utf8').includes('"@cucumber/cucumber"'));

  // A changed rule in the core: the harness must catch it.
  const corePath = join(project, 'src/core.ts');
  writeFileSync(corePath, readFileSync(corePath, 'utf8').replace('total_cents / people.length', 'total_cents / people.length + 1'));
  const broken = await run('npm', ['run', 'test:features'], project);
  check(
    'a wrong core fails the scenarios',
    broken.code !== 0 &&
      broken.output.includes('contract-violation') &&
      broken.output.includes('broke shares_add_up of split: The shares do not add up to the total'),
  );

  // A hand edit of a generated file: verify must fail at gate 4.
  const generated = join(project, 'src/generated/billing.generated.ts');
  writeFileSync(generated, `${readFileSync(generated, 'utf8')}// edited\n`);
  const drift = await run('npm', ['run', 'verify'], project);
  check('a hand-edited generated file fails gate 4', drift.code !== 0 && drift.output.includes('the generated file is not current'));
  const stale = await run('npm', ['run', 'test:features'], project);
  check('test runs no scenario on a generated file that is not current', stale.code !== 0 && stale.output.includes('FAIL  the generated file is not current'));

  // pnpm: the same steps in a new project, with the bin of urn-forge only.
  const pnpmProject = join(work, 'my-pnpm-domain');
  mkdirSync(pnpmProject);
  writeFileSync(join(pnpmProject, 'package.json'), '{ "name": "my-pnpm-domain", "private": true }\n');
  /** @param {string[]} args */
  const pnpm = (args) => run('corepack', ['pnpm', ...args], pnpmProject);
  // pnpm runs no build script of a dependency that the project does not allow, and newer versions fail on it.
  // esbuild, which tsx uses, has one, and works without it.
  check('pnpm add <tarball>', (await pnpm(['add', tarball, '--config.strict-dep-builds=false'])).code === 0);
  check('pnpm: urn-forge init', (await pnpm(['exec', 'urn-forge', 'init', '--namespace', 'acme', '--domain', 'billing'])).code === 0);
  check('pnpm: compile', (await pnpm(['exec', 'urn-forge', 'compile'])).code === 0);
  check('pnpm: verify', (await pnpm(['exec', 'urn-forge', 'verify'])).code === 0);
  const pnpmTest = await pnpm(['run', 'test:features']);
  check('pnpm: every scenario passes', pnpmTest.code === 0 && pnpmTest.output.includes('urn:acme:billing  PASS  11 scenario(s), 22 step(s)'));
} finally {
  rmSync(work, { recursive: true, force: true });
}

console.log(failed ? '\ntarball test failed' : '\ntarball test passed');
process.exitCode = failed ? 1 : 0;
