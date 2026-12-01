/**
 * The real binary, bin/urn-forge.js, in a child process: its exit code, its stdout and its stderr, each
 * checked apart. The in-process tests call main() with a fake output; these tests also cover the bin
 * itself (tsx, the exit code, the handling of a closed or full stdout), which is where a crash shows.
 *
 * The findings of the plan "output that an agent can trust" are it.fails
 * until their step. The copies sit next to the fixture, so that their relative imports of src resolve.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

/** A finding of the plan that is not fixed yet: it.fails until its step, then it. */
const finding = { D1: it, A1: it, D3: it, A11: it, D2: it, D4: it };

const BIN = fileURLToPath(new URL('../bin/urn-forge.js', import.meta.url));
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const VERSION = (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }).version;
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function copy(): string {
  const dir = mkdtempSync(join(FIXTURES, '.bin-'));
  cpSync(join(FIXTURES, 'booking'), dir, { recursive: true });
  dirs.push(dir);
  return dir;
}

function empty(): string {
  const dir = mkdtempSync(join(FIXTURES, '.bin-'));
  dirs.push(dir);
  return dir;
}

/** Runs the binary: its exit code, and its stdout and stderr apart. */
function bin(cwd: string, args: readonly string[]): { code: number | null; out: string; err: string } {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

/** Runs the binary through sh, for a pipe or a redirect of its stdout. */
function sh(cwd: string, command: string): { code: number | null; out: string; err: string } {
  const r = spawnSync('sh', ['-c', command.replace('$BIN', `"${process.execPath}" "${BIN}"`)], { cwd, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

/** The one JSON object that --format json writes, or a failure that says what stdout was. */
function oneObject(out: string): Record<string, unknown> {
  const lines = out.split('\n').filter((l) => l !== '');
  expect(lines, `stdout: ${out}`).toHaveLength(1);
  return JSON.parse(lines[0]!) as Record<string, unknown>;
}

const noStack = (text: string): void => expect(text).not.toMatch(/\n\s+at /);

describe('the binary', () => {
  it('prints its version on stdout, and exits 0', () => {
    expect(bin(empty(), ['--version'])).toEqual({ code: 0, out: `${VERSION}\n`, err: '' });
  });

  it('prints its usage on stdout for --help, and exits 0', () => {
    const r = bin(empty(), ['--help']);
    expect([r.code, r.err]).toEqual([0, '']);
    expect(r.out).toMatch(/^urn-forge /);
  });

  it('refuses an unknown command on stderr, with exit 2', () => {
    const r = bin(empty(), ['build']);
    expect([r.code, r.out]).toEqual([2, '']);
    expect(r.err).toBe('urn-forge: unknown command build\nRun urn-forge --help for the commands.\n');
  });

  it('refuses an unknown option, with exit 2', () => {
    const r = bin(copy(), ['compile', '--bogus']);
    expect([r.code, r.out]).toEqual([2, '']);
    expect(r.err).toBe('urn-forge compile: unknown option --bogus\nRun urn-forge compile --help for its options.\n');
  });

  it('compiles, verifies and diffs the fixture, with exit 0', () => {
    const dir = copy();
    const compile = bin(dir, ['compile']);
    // The fixture uses a deprecated definition, which compile reports as a warning of its report.
    expect([compile.code, compile.err]).toEqual([0, '']);
    expect(compile.out).toMatch(/^booking\.manifest\.yaml:\d+  warning  deprecated-use /);
    expect(compile.out).toMatch(/unchanged +generated\/booking\.generated\.ts/);
    const verify = bin(dir, ['verify']);
    expect(verify.code).toBe(0);
    noStack(verify.err);
    expect(verify.out).toMatch(/^verify passed/m);
    expect(bin(dir, ['diff', 'booking.manifest.yaml', 'booking.manifest.yaml']).code).toBe(0);
  });

  it('writes one JSON object on stdout with --format json, and nothing on stderr', () => {
    const r = bin(copy(), ['verify', '--format', 'json']);
    expect([r.code, r.err]).toEqual([0, '']);
    expect(oneObject(r.out)).toMatchObject({ ok: true, problems: [{ code: 'deprecated-use', severity: 'warning' }] });
    const usage = bin(copy(), ['compile', '--format', 'json', '--bogus']);
    expect([usage.code, usage.err]).toEqual([2, '']);
    expect(oneObject(usage.out)).toMatchObject({ ok: false, problems: [{ code: 'usage' }] });
  });

  it('stops quietly when the reader of its output stops early', () => {
    const r = sh(empty(), '$BIN --help | head -1');
    expect([r.code, r.err]).toEqual([0, '']);
    expect(r.out).toMatch(/^urn-forge /);
  });
});

describe('the findings of the plan', () => {
  finding.D1('refuses a config with shell at its top, as the shell is of each domain, and says why', () => {
    const dir = copy();
    writeFileSync(
      join(dir, 'urn-forge.config.ts'),
      readFileSync(join(dir, 'urn-forge.config.ts'), 'utf8').replace('  domains:', "  shell: ['shell.ts'],\n  domains:"),
    );
    const r = bin(dir, ['verify']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/config-invalid {2}config\.shell moved into domains: write domains: \[\{ shell: … \}\]/);
  });

  finding.D1('fails verify when the features path does not exist, or is not a .feature file', () => {
    const dir = copy();
    const missing = bin(dir, ['verify', '--features', 'no-such-folder']);
    expect(missing.code).toBe(1);
    expect(missing.out).toMatch(/error  missing-input  the features path does not exist/);
    const notFeature = bin(dir, ['verify', '--features', 'core.ts']);
    expect(notFeature.code).toBe(1);
    expect(notFeature.out).toMatch(/error  missing-input  the features path is a file, and not a \.feature file/);
  });

  it('does not check a file that imports no core, as it cannot call one', () => {
    const dir = copy();
    writeFileSync(join(dir, 'tool.ts'), '// @ts-nocheck\nexport const value = 1;\n');
    const r = bin(dir, ['verify']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/^gate 2 {2}boundary {6}PASS {2}1 core file\(s\), 1 shell file\(s\): 0 problem\(s\)$/m);
  });

  finding.D1('fails a file of the tsconfig that imports the core outside the shell, also in a deeper folder', () => {
    const dir = copy();
    mkdirSync(join(dir, 'app', 'screens'), { recursive: true });
    writeFileSync(join(dir, 'app', 'screens', 'seat.ts'), "import { core } from '../../core.js';\n\nexport const seated = core.seat_booking;\n");
    const r = bin(dir, ['verify']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(
      /app\/screens\/seat\.ts:1 {2}error {2}outside-shell {2}app\/screens\/seat\.ts imports core\.ts, and is not in the shell of its domain/,
    );
  });

  finding.A1('refuses a flag of another command, with exit 2', () => {
    const r = bin(copy(), ['compile', '--base', 'main']);
    expect([r.code, r.out]).toEqual([2, '']);
    expect(r.err).toMatch(/^urn-forge compile: --base is not an option of compile; it is an option of verify\n/);
    const init = bin(empty(), ['init', '--config', 'x.ts']);
    expect([init.code, init.out]).toEqual([2, '']);
    expect(init.err).toMatch(/^urn-forge init: --config is not an option of init; it is an option of compile, verify and test\n/);
    const json = bin(copy(), ['verify', '--format', 'json', '--namespace', 'zz']);
    expect(json.code).toBe(2);
    expect(oneObject(json.out)).toMatchObject({
      ok: false,
      problems: [{ code: 'usage', message: '--namespace is not an option of verify; it is an option of init' }],
    });
  });

  finding.D3('reports a filesystem error as one JSON object, with exit 1 and no stack', () => {
    const dir = copy();
    writeFileSync(join(dir, 'a-file'), '');
    const r = bin(dir, ['compile', '--format', 'json', '--out', 'a-file/x']);
    expect([r.code, r.err]).toEqual([1, '']);
    const report = oneObject(r.out) as { ok: boolean; problems: { code: string; file?: string; message: string }[] };
    expect(report.ok).toBe(false);
    expect(report.problems).toContainEqual(expect.objectContaining({ code: 'io-error', file: 'a-file/x', message: 'mkdir failed: ENOTDIR' }));
    const text = bin(dir, ['compile', '--out', 'a-file/x']);
    expect(text.code).toBe(1);
    noStack(text.err);
  });

  finding.A11('reports a stdout that cannot be written in one line on stderr, with exit 1 and no stack', () => {
    // stdout opened for reading only: each write fails, on Linux and on macOS (which has no /dev/full).
    const r = sh(empty(), '$BIN --help 1</dev/null');
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/^urn-forge: cannot write the output: /);
    noStack(r.err);
  });

  finding.D2('refuses two domains whose out folders are one folder through a symlink', () => {
    const dir = copy();
    cpSync(join(dir, 'booking.manifest.yaml'), join(dir, 'second.manifest.yaml'));
    writeFileSync(join(dir, 'second.manifest.yaml'), readFileSync(join(dir, 'second.manifest.yaml'), 'utf8').replace(/domain: booking/, 'domain: booking_two'));
    cpSync(join(dir, 'features'), join(dir, 'features2'), { recursive: true });
    mkdirSync(join(dir, 'gen'));
    symlinkSync('gen', join(dir, 'genlink'));
    writeFileSync(
      join(dir, 'urn-forge.config.ts'),
      "import { defineConfig } from 'urn-forge/config';\nexport default defineConfig({ domains: [{ manifest: 'booking.manifest.yaml', out: 'gen', core: 'core.ts', shell: [] }, { manifest: 'second.manifest.yaml', out: 'genlink', core: 'core.ts', features: 'features2', shell: [] }] });\n",
    );
    const r = bin(dir, ['compile']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/config-invalid  two domains write/);
  });

  finding.D4('writes no file when package.json is not a JSON object', () => {
    const dir = empty();
    writeFileSync(join(dir, 'package.json'), '[1, 2]');
    const r = bin(dir, ['init']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/^package\.json {2}error {2}package-json-invalid {2}init writes no file: package\.json must be a JSON object/);
    expect(existsSync(join(dir, 'booking.manifest.yaml'))).toBe(false);
    writeFileSync(join(dir, 'package.json'), '{ "name": "x", }');
    const invalid = bin(dir, ['init']);
    expect(invalid.code).toBe(1);
    expect(invalid.out).toMatch(/^package\.json {2}error {2}package-json-invalid {2}init writes no file: package\.json is not valid JSON: /);
    noStack(invalid.err);
    expect(existsSync(join(dir, 'booking.manifest.yaml'))).toBe(false);
  });
});

/** The findings of the plan of ergonomics: it.fails until their step. */
const ergonomics = { A3: it, A9: it, A5: it, D8: it, A6: it, A4: it, A7: it, A10: it, D10: it };

describe('the findings of the plan of ergonomics', () => {
  ergonomics.A3('prints the help of one command on stdout, with exit 0', () => {
    for (const args of [
      ['compile', '--help'],
      ['compile', '-h'],
      ['help', 'compile'],
    ]) {
      const r = bin(empty(), args);
      expect([r.code, r.err], args.join(' ')).toEqual([0, '']);
      expect(r.out, args.join(' ')).toMatch(/^urn-forge compile /);
      expect(r.out).toMatch(/--manifest <file>/);
      expect(r.out).not.toMatch(/--base/);
    }
    expect(bin(empty(), ['--help']).out).toMatch(/Run urn-forge <command> --help for its options/);
  });

  ergonomics.A9('takes -V and version as --version, and refuses an argument after it', () => {
    expect(bin(empty(), ['-V'])).toEqual({ code: 0, out: `${VERSION}\n`, err: '' });
    expect(bin(empty(), ['version'])).toEqual({ code: 0, out: `${VERSION}\n`, err: '' });
    const extra = bin(empty(), ['--version', 'extra']);
    expect([extra.code, extra.out]).toEqual([2, '']);
  });

  ergonomics.A5('reads --format as an option of its command, and stops at --', () => {
    const before = bin(copy(), ['--format', 'json', 'verify']);
    expect(before.code).toBe(2);
    expect(before.err).toMatch(/put --format after the command/);
    // With --format json, also the one object, as no command is known.
    expect(JSON.parse(before.out)).toMatchObject({ ok: false, problems: [{ code: 'usage', message: 'put --format after the command' }] });
    // After --, --format is a manifest name: three manifests for diff.
    const after = bin(copy(), ['diff', 'booking.manifest.yaml', 'booking.manifest.yaml', '--', '--format']);
    expect(after.code).toBe(2);
    expect(after.err).toMatch(/^urn-forge diff: takes two manifests/);
  });

  ergonomics.D8('refuses an option given two times', () => {
    const r = bin(copy(), ['compile', '--manifest', 'a.yaml', '--manifest', 'booking.manifest.yaml']);
    expect([r.code, r.out]).toEqual([2, '']);
    expect(r.err).toMatch(/--manifest is given two times/);
    expect(bin(copy(), ['compile', '--format', 'json', '--format', 'text']).code).toBe(2);
  });

  ergonomics.A6('says a usage error in one line, with the help of its command and the nearest option', () => {
    const r = bin(copy(), ['compile', '--manfest', 'x']);
    expect([r.code, r.out]).toEqual([2, '']);
    expect(r.err).toBe('urn-forge compile: unknown option --manfest; did you mean --manifest?\nRun urn-forge compile --help for its options.\n');
    const short = bin(copy(), ['compile', '-c', 'x']);
    expect(short.err).toBe('urn-forge compile: unknown option -c\nRun urn-forge compile --help for its options.\n');
  });

  ergonomics.A4('writes the whole report on stdout, and nothing on stderr for a failure of the project', () => {
    const dir = copy();
    const compile = bin(dir, ['compile']);
    expect([compile.code, compile.err]).toEqual([0, '']);
    expect(compile.out).toMatch(/warning  deprecated-use/);
    writeFileSync(join(dir, 'shell.ts'), "import { core } from './core.js';\n\nexport const seated = core.seat_booking;\n");
    const verify = bin(dir, ['verify']);
    expect([verify.code, verify.err]).toEqual([1, '']);
    expect(verify.out).toMatch(/^verify failed: gate 2$/m);
  });

  ergonomics.A7('gives each key of its command in each JSON report', () => {
    const dir = copy();
    expect(Object.keys(oneObject(bin(dir, ['verify', '--format', 'json', '--nope']).out)).sort()).toEqual(['domains', 'gates', 'ok', 'problems', 'warnings']);
    expect(Object.keys(oneObject(bin(dir, ['compile', '--format', 'json', '--manifest', 'nope.yaml']).out)).sort()).toEqual(['files', 'ok', 'problems']);
    expect(Object.keys(oneObject(bin(dir, ['diff', '--format', 'json']).out)).sort()).toEqual(['changes', 'ok', 'problems']);
  });

  ergonomics.A10('says why a path cannot be read, and shows a path outside the folder as absolute', () => {
    const dir = copy();
    const folder = bin(dir, ['compile', '--manifest', 'generated']);
    expect(folder.code).toBe(1);
    expect(folder.out).toMatch(/generated  error  manifest-unreadable  the manifest is a folder, not a file/);
    const outside = bin(dir, ['verify', '--core', '/dev/null']);
    expect(outside.out).toMatch(/^    \/dev\/null  error  core-not-found/m);
  });

  ergonomics.D10('gives the line of a problem of a manifest in diff', () => {
    const dir = copy();
    writeFileSync(
      join(dir, 'bad.manifest.yaml'),
      readFileSync(join(dir, 'booking.manifest.yaml'), 'utf8').replace(
        /^definitions:$/m,
        'definitions:\n  wrong: {description: Wrong, type: string, colour: red}',
      ),
    );
    const r = bin(dir, ['diff', 'bad.manifest.yaml', 'booking.manifest.yaml']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/^bad\.manifest\.yaml:\d+  error  manifest-shape  /m);
  });
});

describe('the help of each command', () => {
  it('names each option of the command in its Options section, and no other', async () => {
    const { HELP } = await import('../src/usage.js');
    const { COMMAND_OPTIONS } = await import('../src/options.js');
    for (const [command, options] of Object.entries(COMMAND_OPTIONS)) {
      // The lines of its Options section, each of which starts with the option.
      const section = HELP[command as keyof typeof HELP].split('\nOptions:\n')[1]!.split('\n\n')[0]!;
      const named = [...section.matchAll(/^ {2}--([a-z][a-z-]*)/gm)].map((m) => m[1]).sort();
      expect(named, command).toEqual(Object.keys(options).sort());
    }
  });
});
