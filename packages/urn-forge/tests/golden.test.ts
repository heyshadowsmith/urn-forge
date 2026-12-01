/**
 * The output of each command, byte for byte: the text and
 * the JSON of compile, verify, diff and init over the cases that each path of the commands reaches. The
 * plan moves the decisions out of the shell, and this test shows that the output does not move with them.
 * Each case is a file in tests/golden/; a change of output is a change of that file, in the diff of its PR.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { main } from '../src/cli.js';

const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const BOOKING = join(FIXTURES, 'booking');
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function copy(): string {
  const dir = mkdtempSync(join(FIXTURES, '.golden-'));
  cpSync(BOOKING, dir, { recursive: true });
  dirs.push(dir);
  return dir;
}

const edit = (path: string, change: (text: string) => string): void => writeFileSync(path, change(readFileSync(path, 'utf8')));

/** The exit code, stdout and stderr of one command, as one text. */
async function run(dir: string, argv: string[]): Promise<string> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await main(argv, { cwd: dir, stdout: (t) => out.push(t), stderr: (t) => err.push(t) });
  return `$ urn-forge ${argv.join(' ')}\nexit ${code}\n--- stdout\n${out.map((l) => `${l}\n`).join('')}--- stderr\n${err.map((l) => `${l}\n`).join('')}`;
}

/** Each command line of a case, in text and with --format json when the command takes it. */
async function both(dir: string, argv: string[]): Promise<string> {
  return `${await run(dir, argv)}\n${await run(dir, [...argv, '--format', 'json'])}`;
}

const golden = (name: string, text: string): Promise<void> => expect(text).toMatchFileSnapshot(`golden/${name}.txt`);

/** Two copies of the booking fixture, booking and second, in folders of one project with one config. */
function twoDomains(): string {
  const dir = mkdtempSync(join(FIXTURES, '.golden-'));
  dirs.push(dir);
  for (const name of ['booking', 'second']) {
    mkdirSync(join(dir, name));
    for (const part of ['core.ts', 'booking.manifest.yaml', 'features', 'generated']) cpSync(join(BOOKING, part), join(dir, name, part), { recursive: true });
  }
  renameSync(join(dir, 'second', 'booking.manifest.yaml'), join(dir, 'second', 'second.manifest.yaml'));
  edit(join(dir, 'second', 'second.manifest.yaml'), (t) => t.replace('domain: booking', 'domain: second'));
  for (const file of ['core.ts', 'features/support/steps.ts']) edit(join(dir, 'second', file), (t) => t.replace('booking.generated', 'second.generated'));
  const domain = (name: string): string =>
    `{ manifest: '${name}/${name}.manifest.yaml', out: '${name}/generated', core: '${name}/core.ts', features: '${name}/features', shell: ['${name}/features/support', 'shell.ts'] }`;
  writeFileSync(
    join(dir, 'urn-forge.config.ts'),
    `import { defineConfig } from '../../../src/config.js';\n\nexport default defineConfig({\n  domains: [${domain('booking')}, ${domain('second')}],\n});\n`,
  );
  // The project's own tsconfig: the package's settings, and the files of this folder, which gate 2 reads for its shell.
  writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ extends: '../../../tsconfig.json', include: ['**/*.ts'] }));
  // One shell file of both domains, as it imports both cores, with a suppressed check that the gate 2 of each
  // domain finds: it is shown once.
  writeFileSync(
    join(dir, 'shell.ts'),
    "// @ts-nocheck\nimport { core } from './booking/core.js';\nimport { core as second } from './second/core.js';\n\nexport const seated = [core.seat_booking, second];\n",
  );
  return dir;
}

describe('the output of compile', () => {
  it('a pass, a manifest error, and a config error', async () => {
    const dir = copy();
    let text = await both(dir, ['compile']);
    const broken = copy();
    edit(join(broken, 'booking.manifest.yaml'), (t) => t.replace('      - minimum: 1\n      - maximum: 12', '      - minimum: one\n      - maximum: 12'));
    text += `\n${await both(broken, ['compile'])}`;
    text += `\n${await both(broken, ['compile', '--manifest', 'generated'])}`;
    const config = copy();
    edit(join(config, 'urn-forge.config.ts'), (t) => t.replace('  domains:', '  plugins: [],\n  domains:'));
    text += `\n${await both(config, ['compile'])}`;
    await golden('compile', text);
  });

  it('writes, removes, and leaves a file that is current', async () => {
    const dir = copy();
    writeFileSync(join(dir, 'generated', 'old.generated.ts'), '');
    edit(join(dir, 'generated', 'booking.generated.ts'), (t) => `${t}// edited\n`);
    let text = await run(dir, ['compile']);
    text += `\n${await run(dir, ['compile'])}`;
    await golden('compile-writes', text);
  });
});

describe('the output of verify', () => {
  it('a pass', async () => {
    await golden('verify-pass', await both(copy(), ['verify']));
  });

  // Eight runs of verify, two for each of four projects: under coverage in CI it takes up to the default limit.
  it('each gate that fails', async () => {
    const gate1 = copy();
    edit(join(gate1, 'core.ts'), (t) => t.replace('} satisfies DomainCore;', '};'));
    const gate2 = copy();
    writeFileSync(join(gate2, 'shell.ts'), "import { core } from './core.js';\n\nexport const seated = core.seat_booking;\n");
    edit(join(gate2, 'urn-forge.config.ts'), (t) => t.replace("shell: ['features/support']", "shell: ['features/support', 'shell.ts']"));
    const gate3 = copy();
    edit(join(gate3, 'features', 'seat.feature'), (t) => t.replace(/^.*\| maxLength .*\n/m, ''));
    const gate4 = copy();
    edit(join(gate4, 'generated', 'booking.generated.ts'), (t) => t.replace('Must be at least', 'Must be at minimum'));
    writeFileSync(join(gate4, 'generated', 'old.generated.ts'), '');
    let text = '';
    for (const dir of [gate1, gate2, gate3, gate4]) text += `${await both(dir, ['verify'])}\n`;
    await golden('verify-gates', text);
  }, 60_000);

  it('a config, a manifest and an input that cannot be used', async () => {
    const dir = copy();
    let text = await both(dir, ['verify', '--config', 'nope.config.ts']);
    text += `\n${await both(dir, ['verify', '--manifest', 'generated'])}`;
    text += `\n${await both(dir, ['verify', '--features', 'nope'])}`;
    await golden('verify-inputs', text);
  });

  it('two domains, with one shared shell problem', async () => {
    const dir = twoDomains();
    await run(dir, ['compile']);
    await golden('verify-domains', await both(dir, ['verify']));
  });

  it('gate 5 against a git ref', async () => {
    const dir = copy();
    const git = (...args: string[]): string => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
    git('init', '-q', '-b', 'main');
    git('add', '.');
    git('-c', 'user.name=test', '-c', 'user.email=test@example.com', 'commit', '-q', '-m', 'base');
    let text = await both(dir, ['verify', '--base', 'HEAD']);
    edit(join(dir, 'booking.manifest.yaml'), (t) => t.replace('      - minimum: 1\n      - maximum: 12', '      - minimum: 1'));
    edit(join(dir, 'features', 'seat.feature'), (t) => t.replace(/^.*\| maximum .*\n/m, '').replace(/Scenario: /, 'Scenario: Renamed '));
    await run(dir, ['compile']);
    text += `\n${await both(dir, ['verify', '--base', 'HEAD'])}`;
    text += `\n${await both(dir, ['verify', '--base', 'nope'])}`;
    await golden('verify-base', text);
  });
});

describe('the output of the inputs at an edge', () => {
  it('a tsconfig that does not exist, an empty flag value, a name that init refuses, and manifests with a BOM or aliases', async () => {
    const dir = copy();
    let text = await both(dir, ['verify', '--tsconfig', 'nope.json']);
    text += `\n${await both(dir, ['compile', '--out', ''])}`;
    const fresh = mkdtempSync(join(tmpdir(), 'urn-forge-golden-'));
    dirs.push(fresh);
    text += `\n${await both(fresh, ['init', '--namespace', 'Bad_Name'])}`;
    const manifest = readFileSync(join(dir, 'booking.manifest.yaml'), 'utf8');
    writeFileSync(join(dir, 'bom.yaml'), `\uFEFF${manifest}`);
    // A manifest with aliases, named for its domain in a folder of its own.
    mkdirSync(join(dir, 'alias'));
    writeFileSync(
      join(dir, 'alias', 'booking.manifest.yaml'),
      manifest
        .replace('description: The reference of a booking', 'description: &text The reference of a booking')
        .replace('description: The number of guests', 'description: *text'),
    );
    text += `\n${await both(dir, ['diff', 'booking.manifest.yaml', 'bom.yaml'])}`;
    text += `\n${await both(dir, ['compile', '--manifest', 'alias/booking.manifest.yaml', '--out', 'alias'])}`;
    await golden('inputs-edge', text);
  });
});

describe('the output of diff, init and a wrong command line', () => {
  it('diff', async () => {
    const dir = copy();
    const manifest = join(dir, 'booking.manifest.yaml');
    edit(manifest, (t) => t.replace('version: 0.1.0', 'version: 1.0.0'));
    cpSync(manifest, join(dir, 'old.yaml'));
    edit(manifest, (t) => t.replace('version: 1.0.0', 'version: 1.1.0').replace('      - maximum: 12', '      - maximum: 10'));
    writeFileSync(
      join(dir, 'bad.yaml'),
      readFileSync(manifest, 'utf8').replace(/^definitions:$/m, 'definitions:\n  wrong: {description: Wrong, type: string, colour: red}'),
    );
    let text = await both(dir, ['diff', 'old.yaml', 'booking.manifest.yaml']);
    text += `\n${await both(dir, ['diff', 'old.yaml', 'booking.manifest.yaml', '--report'])}`;
    text += `\n${await both(dir, ['diff', 'bad.yaml', 'nope.yaml'])}`;
    await golden('diff', text);
  });

  it('init', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'urn-forge-golden-'));
    dirs.push(dir);
    let text = await run(dir, ['init', '--namespace', 'acme', '--domain', 'billing']);
    text += `\n${await run(dir, ['init'])}`;
    const bad = mkdtempSync(join(tmpdir(), 'urn-forge-golden-'));
    dirs.push(bad);
    writeFileSync(join(bad, 'package.json'), '[]');
    text += `\n${await run(bad, ['init'])}`;
    await golden('init', text);
  });

  it('a wrong command line', async () => {
    const dir = copy();
    let text = await both(dir, ['compile', '--manfest', 'x']);
    text += `\n${await both(dir, ['verify', '--base'])}`;
    text += `\n${await both(dir, ['diff', 'one.yaml'])}`;
    text += `\n${await run(dir, ['build'])}`;
    await golden('usage', text);
  });
});

describe('the output of test', () => {
  it('a pass, and each code of a scenario, of the core and of the inputs', async () => {
    let text = await both(copy(), ['test']);
    const cases: [string, string, (t: string) => string][] = [
      ['contract-violation', 'core.ts', (t) => t.replace("state: 'seated'", "state: 'confirmed'")],
      ['core-threw', 'core.ts', (t) => t.replace('stored_booking.state ===', "(() => { throw new Error('no table'); })() ||")],
      ['scenario-failed', 'features/seat.feature', (t) => t.replace('| ABCDEFGH  | 4          | seated |', '| ABCDEFGH  | 5          | seated |')],
      ['undefined-step', 'features/seat.feature', (t) => t.replace('    Then the output is "invalid_state"\n\n', '    Then the table is set\n\n')],
      ['drift', 'booking.manifest.yaml', (t) => t.replace('Seat the party of a booking', 'Seat the whole party of a booking')],
      ['core-load-failed', 'core.ts', (t) => `${t}\nthrow new Error('no database');\n`],
      ['no-scenarios', 'features/seat.feature', () => 'Feature: Seat a booking\n'],
    ];
    for (const [, file, change] of cases) {
      const dir = copy();
      edit(join(dir, file), change);
      text += `\n${await both(dir, ['test'])}`;
    }
    await expect(text).toMatchFileSnapshot('golden/test.txt');
  });
});
