/**
 * The CLI on copies of the booking fixture: compile, then verify with each gate broken in turn.
 * The copies sit next to the fixture, so that their relative imports of src resolve.
 */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { lineOf, main, Report } from '../src/cli.js';

const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const copies: string[] = [];
afterEach(() => {
  for (const dir of copies.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function copy(): string {
  const dir = mkdtempSync(join(FIXTURES, '.cli-'));
  cpSync(join(FIXTURES, 'booking'), dir, { recursive: true });
  copies.push(dir);
  return dir;
}

async function run(dir: string, argv: string[]): Promise<{ code: number; out: string[]; err: string[] }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await main(argv, { cwd: dir, stdout: (t) => out.push(t), stderr: (t) => err.push(t) });
  return { code, out, err };
}

const edit = (path: string, change: (text: string) => string): void => writeFileSync(path, change(readFileSync(path, 'utf8')));

/** Adds paths to the shell of the copy, after its step glue. */
const declare = (dir: string, ...paths: string[]): void => {
  const list = JSON.stringify(['features/support', ...paths]).replaceAll('"', "'");
  const shell = `shell: ${list}`;
  edit(join(dir, 'urn-forge.config.ts'), (t) => t.replace("shell: ['features/support']", () => shell));
};

describe('compile', () => {
  it('writes nothing when the files are current', async () => {
    const dir = copy();
    const { code, out, err } = await run(dir, ['compile']);
    expect(code).toBe(0);
    // The report is on stdout: the warning of the deprecated note, with its fix, then the files.
    expect(out.filter((l) => !/^booking\.manifest\.yaml:\d+  warning|^  fix: /.test(l))).toEqual([
      'unchanged  generated/booking.generated.ts',
      'unchanged  generated/booking.arguments.ts',
      'compile passed: 0 written, 2 unchanged, 0 removed',
    ]);
    expect(err).toEqual([]);
  });

  it('reports a diagnostic at its line, and writes nothing', async () => {
    const dir = copy();
    edit(join(dir, 'booking.manifest.yaml'), (t) => t.replace('      - minimum: 1\n      - maximum: 12', '      - minimum: one\n      - maximum: 12'));
    const { code, err, out } = await run(dir, ['compile']);
    expect(code).toBe(1);
    expect(err).toEqual([]);
    expect(out).toContain('booking.manifest.yaml:24  error  rule-argument  minimum: "one" is not a number; bound is a number that a value is compared with');
  });

  it('reports a YAML error at its line', async () => {
    const dir = copy();
    edit(join(dir, 'booking.manifest.yaml'), (t) => t.replace('  invalid_state:\n', '  invalid_state:\n   bad: [\n'));
    const { out } = await run(dir, ['compile']);
    expect(out[0]).toMatch(/^booking\.manifest\.yaml:(\d+) {2}error {2}yaml-syntax {2}/);
    expect(Number(/:(\d+)/.exec(out[0]!)![1])).toBeGreaterThan(100);
  });

  it('removes a generated file that it no longer makes', async () => {
    const dir = copy();
    writeFileSync(join(dir, 'generated', 'old.generated.ts'), '');
    expect((await run(dir, ['compile'])).out.filter((l) => !/^booking\.manifest\.yaml:\d+  warning|^  fix: /.test(l))).toEqual([
      'unchanged  generated/booking.generated.ts',
      'unchanged  generated/booking.arguments.ts',
      'removed    generated/old.generated.ts',
      'compile passed: 0 written, 2 unchanged, 1 removed',
    ]);
  });
});

describe('verify', () => {
  it('passes the booking fixture, with the warning of its deprecated note', async () => {
    const { code, out } = await run(copy(), ['verify']);
    expect(code).toBe(0);
    expect(out.at(-1)).toBe('verify passed with 1 warning(s) (gates 1, 2, 3, 4)');
  });

  it('gate 1: fails a core that does not satisfy DomainCore', async () => {
    const dir = copy();
    edit(join(dir, 'core.ts'), (t) => t.replace('} satisfies DomainCore;', '};'));
    const { code, out } = await run(dir, ['verify']);
    expect(code).toBe(1);
    expect(out.at(-1)).toBe('verify failed: gate 1');
    expect(out).toContain(
      '    core.ts  error  core-not-satisfying  the core exports no value that satisfies DomainCore of the generated file: export const core = { … } satisfies DomainCore',
    );
  });

  it('gate 2: fails a shell that calls the core without the harness', async () => {
    const dir = copy();
    declare(dir, 'shell.ts');
    writeFileSync(join(dir, 'shell.ts'), "import { core } from './core.js';\n\nexport const seated = core.seat_booking;\n");
    const { code, out } = await run(dir, ['verify']);
    expect(code).toBe(1);
    expect(out).toContain(
      '    shell.ts:3  error  direct-call  core.seat_booking runs the core without the harness; call runOperation(core, …), which checks the input and the answer',
    );
  });

  it('gate 2: fails a shell that takes a function out of the core', async () => {
    const dir = copy();
    declare(dir, 'shell.ts');
    writeFileSync(join(dir, 'shell.ts'), "import { core } from './core.js';\n\nexport const { seat_booking } = core;\n");
    expect(
      (await run(dir, ['verify'])).out.some((l) =>
        l.includes('shell.ts:3  error  direct-call  { seat_booking } = core takes a function of the core without the harness'),
      ),
    ).toBe(true);
  });

  describe('gate 2: the declared shell', () => {
    interface Problem {
      readonly code: string;
      readonly file: string;
      readonly line?: number;
      readonly message: string;
    }
    const problems = async (dir: string): Promise<Problem[]> =>
      (JSON.parse((await run(dir, ['verify', '--format', 'json'])).out.join('')) as { problems: Problem[] }).problems.filter(
        (p) => p.code !== 'deprecated-use',
      );

    it('fails a file that imports the core through a file that exports it again, in each form', async () => {
      const dir = copy();
      writeFileSync(join(dir, 'from.ts'), "export { core } from './core.js';\n");
      writeFileSync(join(dir, 'named.ts'), "import { core } from './core.js';\n\nexport { core as booking };\n");
      writeFileSync(join(dir, 'value.ts'), "import { core } from './core.js';\n\nexport const booking = core;\n");
      writeFileSync(join(dir, 'whole.ts'), "import { core } from './core.js';\n\nexport default core;\n");
      for (const barrel of ['from', 'named', 'value', 'whole']) writeFileSync(join(dir, `use-${barrel}.ts`), `\nimport './${barrel}.js';\n`);
      declare(dir, 'from.ts', 'named.ts', 'value.ts', 'whole.ts');
      expect((await problems(dir)).map((p) => [p.code, p.file, p.line])).toEqual(
        ['from', 'named', 'value', 'whole'].map((barrel) => ['outside-shell', `use-${barrel}.ts`, 2]),
      );
    });

    it('does not count a file that exports only types of the generated file again as a door', async () => {
      const dir = copy();
      writeFileSync(
        join(dir, 'kinds.ts'),
        "export type { Booking } from './generated/booking.generated.js';\nexport { type SeatRequest } from './generated/booking.generated.js';\n",
      );
      writeFileSync(join(dir, 'screen.ts'), "import type { Booking } from './kinds.js';\n\nexport const none: Booking | undefined = undefined;\n");
      declare(dir, 'kinds.ts');
      expect(await problems(dir)).toEqual([]);
    });

    it('checks a file that uses the core through a barrel, when the shell has it', async () => {
      const dir = copy();
      writeFileSync(join(dir, 'barrel.ts'), "export { core } from './core.js';\n");
      writeFileSync(join(dir, 'screen.ts'), "import { core } from './barrel.js';\n\nexport const seated = core.seat_booking;\n");
      declare(dir, 'barrel.ts', 'screen.ts');
      expect((await problems(dir)).map((p) => [p.code, p.file, p.line])).toEqual([['direct-call', 'screen.ts', 3]]);
    });

    it('does not count a file that reads only the arguments file as a shell file; Arguments from the harness still counts', async () => {
      const dir = copy();
      writeFileSync(join(dir, 'tuning.ts'), "import { Arguments } from './generated/booking.arguments.js';\n\nexport const tuning = Arguments;\n");
      expect(await problems(dir)).toEqual([]);
      writeFileSync(join(dir, 'tuning.ts'), "import { Arguments } from './generated/booking.generated.js';\n\nexport const tuning = Arguments;\n");
      expect((await problems(dir)).map((p) => [p.code, p.file])).toEqual([['outside-shell', 'tuning.ts']]);
    });

    it('checks a shell file that the tsconfig does not include', async () => {
      const dir = copy();
      // The include of a tsconfig skips a folder whose name starts with a dot.
      mkdirSync(join(dir, '.out'));
      writeFileSync(join(dir, '.out', 'shell.ts'), "import { core } from '../core.js';\n\nexport const seated = core.seat_booking;\n");
      declare(dir, '.out/shell.ts');
      expect((await problems(dir)).map((p) => [p.code, p.file])).toEqual([['direct-call', '.out/shell.ts']]);
    });

    it('fails a shell path that does not exist, or has no TypeScript file', async () => {
      const dir = copy();
      mkdirSync(join(dir, 'empty'));
      declare(dir, 'nope', 'empty');
      expect((await problems(dir)).map((p) => [p.code, p.file, p.message])).toEqual([
        ['missing-input', 'nope', 'the shell path does not exist, so gate 2 would check no file of it'],
        ['missing-input', 'empty', 'the shell path has no TypeScript file, so gate 2 would check no file of it'],
      ]);
    });

    it('does not count a file that imports only a file of the core, such as its constants, as a shell file', async () => {
      const dir = copy();
      writeFileSync(join(dir, 'limits.ts'), 'export const MOST = 12;\n');
      edit(join(dir, 'core.ts'), (t) => `${t}\nexport { MOST } from './limits.js';\n`);
      writeFileSync(join(dir, 'screen.ts'), "import { MOST } from './limits.js';\n\nexport const most = MOST;\n");
      const { code, out } = await run(dir, ['verify']);
      expect(code).toBe(0);
      expect(out).toContain('gate 2  boundary      PASS  2 core file(s), 1 shell file(s): 0 problem(s)');
    });
  });

  it('counts the warnings of the manifest', async () => {
    const dir = copy();
    edit(join(dir, 'booking.manifest.yaml'), (t) =>
      t
        .replace('    deprecated: true\n', '    deprecated: true\n')
        .replace('  phone:\n    description: The phone number of a guest\n', '  phone:\n    description: The phone number of a guest\n    deprecated: true\n'),
    );
    await run(dir, ['compile']);
    const { out } = await run(dir, ['verify']);
    expect(out.at(-1)).toBe('verify passed with 2 warning(s) (gates 1, 2, 3, 4)');
  });

  it('gate 2: fails a suppressed type check', async () => {
    const dir = copy();
    edit(join(dir, 'core.ts'), (t) => `// @ts-nocheck\n${t}`);
    expect((await run(dir, ['verify'])).out).toContain('    core.ts:1  error  suppressed-check  @ts-nocheck can hide a broken contract; fix the type error');
  });

  it('gate 3: needs no scenario that breaks required, and still runs one', async () => {
    const dir = copy();
    const feature = join(dir, 'features', 'seat.feature');
    // Each scenario, or outline with its examples, is a block that starts with Scenario.
    const blocks = readFileSync(feature, 'utf8').split(/\n(?= {2}Scenario)/u);
    const kept = blocks.filter((b) => !b.includes('by "required"'));
    expect(kept.length).toBeLessThan(blocks.length);
    writeFileSync(feature, kept.join('\n'));
    const { code, out } = await run(dir, ['verify']);
    expect(out.find((l) => l.startsWith('gate 3'))).toMatch(/^gate 3 {2}gherkin {7}PASS/u);
    expect(code).toBe(0);
  });

  it('gate 3: fails a gap', async () => {
    const dir = copy();
    edit(join(dir, 'features', 'seat.feature'), (t) => t.replace(/^.*\| maxLength .*\n/m, ''));
    const { out } = await run(dir, ['verify']);
    expect(out.at(-1)).toBe('verify failed: gate 3');
    expect(out.some((l) => l.includes('error  uncovered-rule  no scenario breaks maxLength of note'))).toBe(true);
  });

  it('gate 4: fails a generated file that is not current', async () => {
    const dir = copy();
    edit(join(dir, 'generated', 'booking.generated.ts'), (t) => t.replace('Must be at least', 'Must be at minimum'));
    const { out } = await run(dir, ['verify']);
    expect(out.at(-1)).toBe('verify failed: gate 4');
    expect(out.find((l) => l.includes('error  drift'))).toMatch(
      /^ {4}generated\/booking\.generated\.ts:\d+ {2}error {2}drift {2}the generated file is not current; run urn-forge compile$/,
    );
  });
});

describe('diff', () => {
  it('passes a manifest against itself', async () => {
    const dir = copy();
    expect((await run(dir, ['diff', 'booking.manifest.yaml', 'booking.manifest.yaml'])).out).toEqual(['diff passed: 0 change(s), 0 breaking, 0.1.0 → 0.1.0']);
  });

  it('fails a breaking change within one major version, and passes it across a new one', async () => {
    const dir = copy();
    const manifest = join(dir, 'booking.manifest.yaml');
    edit(manifest, (t) => t.replace('version: 0.1.0', 'version: 1.0.0'));
    cpSync(manifest, join(dir, 'old.yaml'));
    edit(manifest, (t) => t.replace('version: 1.0.0', 'version: 1.1.0').replace('      - maximum: 12', '      - maximum: 10'));
    const minor = await run(dir, ['diff', 'old.yaml', 'booking.manifest.yaml']);
    expect(minor.code).toBe(1);
    expect(minor.err).toEqual([]);
    expect(minor.out).toEqual([
      'breaking    urn:demo:booking:definition:party_size  maximum is now 10, not 12: it accepts less',
      'diff failed: 1 change(s), 1 breaking, 1.0.0 → 1.1.0: 1.0.0 → 1.1.0 keeps the major version 1; a breaking change needs a new major version',
    ]);
    edit(manifest, (t) => t.replace('version: 1.1.0', 'version: 2.0.0'));
    expect((await run(dir, ['diff', 'old.yaml', 'booking.manifest.yaml'])).out.at(-1)).toBe(
      'diff passed: 1 change(s), 1 breaking, 1.0.0 → 2.0.0: allowed, as 2.0.0 is a new major version',
    );
  });
});

describe('the command line', () => {
  it('reports a config option that does not exist', async () => {
    const dir = copy();
    edit(join(dir, 'urn-forge.config.ts'), (t) => t.replace('  domains:', '  plugins: [],\n  domains:'));
    expect((await run(dir, ['compile'])).out).toEqual([
      'urn-forge.config.ts  error  config-invalid  config.plugins is not an option; the options are tsconfig, domains',
      '  fix: Correct the config at the error that the message names: it must load, and use only the options of defineConfig, with their types.',
      'compile failed: the config is not valid',
    ]);
  });

  it('needs the shell of each domain, and the domains of a config', async () => {
    const problems = async (config: string): Promise<string[]> => {
      const dir = copy();
      writeFileSync(join(dir, 'urn-forge.config.ts'), `import { defineConfig } from '../../../src/config.js';\n\nexport default ${config};\n`);
      const { code, out } = await run(dir, ['compile', '--format', 'json']);
      expect(code).toBe(1);
      return (JSON.parse(out.join('')) as { problems: { message: string }[] }).problems.map((p) => p.message);
    };
    expect(await problems("{ domains: [{ out: 'generated', core: 'core.ts' }] }")).toEqual([
      'config.domains[0].shell is necessary: the files and the folders that call the core, or [] when no file calls it',
    ]);
    expect(await problems("{ domains: [{ out: 'generated', shell: 'features' }] }")).toEqual(['config.domains[0].shell must be a list of paths']);
    expect(await problems("{ domains: [{ out: 'generated', shell: [''] }] }")).toEqual(['config.domains[0].shell must be a list of paths']);
    expect(await problems("{ tsconfig: 'tsconfig.json' }")).toEqual([
      'config.domains is necessary: list each domain with its shell, for example domains: [{ shell: [] }]',
    ]);
  });

  it('runs verify only with a config, as gate 2 checks the declared shell; compile needs none', async () => {
    const dir = copy();
    rmSync(join(dir, 'urn-forge.config.ts'));
    expect((await run(dir, ['compile', '--out', 'generated'])).code).toBe(0);
    expect((await run(dir, ['verify', '--out', 'generated', '--core', 'core.ts'])).out).toEqual([
      'urn-forge.config.ts  error  config-invalid  verify needs urn-forge.config.ts, with the shell of each domain: export default defineConfig({ domains: [{ shell: [] }] })',
      '  fix: Correct the config at the error that the message names: it must load, and use only the options of defineConfig, with their types.',
      'verify failed: the config is not valid',
    ]);
  });

  it('names an unknown command in one line, with exit code 2', async () => {
    const { code, err } = await run(copy(), ['build']);
    expect(code).toBe(2);
    expect(err).toEqual(['urn-forge: unknown command build\nRun urn-forge --help for the commands.']);
  });

  it('finds the line of a path, or of the nearest part of it that exists', () => {
    const text = 'a:\n  b:\n    c: 1\n  d: 2\n';
    expect(lineOf(text, ['a', 'b', 'c'])).toBe(3);
    expect(lineOf(text, ['a', 'd', 'missing'])).toBe(4);
  });

  it('reports a JSON report that breaks its definition as internal-contract, with exit 3', () => {
    const out: string[] = [];
    const report = new Report({ cwd: '.', stdout: (t) => out.push(t), stderr: () => {} }, 'json', 'compile');
    expect(report.end(0, { files: 'not a list' })).toBe(3);
    const value = JSON.parse(out[0]!) as { ok: boolean; files: unknown; problems: { code: string }[] };
    expect([value.ok, value.files, value.problems.map((p) => p.code)]).toEqual([false, [], ['internal-contract']]);
  });
});
