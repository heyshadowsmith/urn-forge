/**
 * `urn-forge test`: the scenarios of the booking fixture, run with its core and the steps of urn-forge.
 * Each case changes a copy of the fixture so that one thing fails, and checks the code of the problem.
 */
import { cpSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { main } from '../src/cli.js';

const FIXTURES = new URL('fixtures/', import.meta.url).pathname;
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A copy of the booking fixture, which the case can change. */
function copy(): string {
  const dir = mkdtempSync(path.join(FIXTURES, '.test-'));
  cpSync(path.join(FIXTURES, 'booking'), dir, { recursive: true });
  dirs.push(dir);
  return dir;
}

/**
 * Two domains in one project: the booking fixture, and a second one whose operation is admit_booking, with
 * its own core, features and generated file.
 */
function twoDomains(): string {
  const dir = mkdtempSync(path.join(FIXTURES, '.test-'));
  dirs.push(dir);
  for (const name of ['booking', 'second']) {
    for (const part of ['core.ts', 'booking.manifest.yaml', 'features', 'generated'])
      cpSync(path.join(FIXTURES, 'booking', part), path.join(dir, name, part), { recursive: true });
  }
  renameSync(path.join(dir, 'second', 'booking.manifest.yaml'), path.join(dir, 'second', 'second.manifest.yaml'));
  for (const file of ['second.manifest.yaml', 'core.ts', 'features/seat.feature', 'features/support/steps.ts']) {
    const at = path.join(dir, 'second', file);
    writeFileSync(
      at,
      readFileSync(at, 'utf8')
        .replaceAll('seat_booking', 'admit_booking')
        .replace('domain: booking', 'domain: second')
        .replace('booking.generated', 'second.generated'),
    );
  }
  const domain = (name: string): string =>
    `{ manifest: '${name}/${name}.manifest.yaml', out: '${name}/generated', core: '${name}/core.ts', features: '${name}/features', shell: ['${name}/features/support'] }`;
  writeFileSync(
    path.join(dir, 'urn-forge.config.ts'),
    `import { defineConfig } from '../../../src/config.js';\n\nexport default defineConfig({\n  domains: [${domain('booking')}, ${domain('second')}],\n});\n`,
  );
  // The project's own tsconfig: the package's settings, and the files of this folder, which gate 2 reads for its shell.
  writeFileSync(path.join(dir, 'tsconfig.json'), JSON.stringify({ extends: '../../../tsconfig.json', include: ['**/*.ts'] }));
  return dir;
}

/** Changes one text of a file of the copy. */
function change(dir: string, file: string, from: string, to: string): void {
  const text = readFileSync(path.join(dir, file), 'utf8');
  expect(text, file).toContain(from);
  writeFileSync(
    path.join(dir, file),
    text.replace(from, () => to),
  );
}

async function test(dir: string, ...args: string[]): Promise<{ code: number; out: string; json: Record<string, unknown> }> {
  const lines: string[] = [];
  const push = (t: string): void => {
    lines.push(t);
  };
  const io = { cwd: dir, stdout: push, stderr: push };
  const code = await main(['test', ...args], io);
  const jsonLines: string[] = [];
  await main(['test', ...args, '--format', 'json'], {
    ...io,
    stdout: (t: string) => {
      jsonLines.push(t);
    },
  });
  return { code, out: lines.join('\n'), json: JSON.parse(jsonLines.join('')) as Record<string, unknown> };
}

/** The errors of a report: the fixture has a deprecated part, whose warning each run reports. */
const problems = (json: Record<string, unknown>): { code: string; file?: string; line?: number; message: string }[] =>
  (json['problems'] as { code: string; severity: string; file?: string; line?: number; message: string }[]).filter((p) => p.severity === 'error');

describe('urn-forge test', () => {
  it('passes each scenario of the booking fixture, and reports the counts', async () => {
    const r = await test(copy());
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/^urn:demo:booking {2}PASS {2}29 scenario\(s\), 58 step\(s\)$/m);
    expect(r.out.split('\n').at(-1)).toBe('test passed');
    expect(r.json['ok']).toBe(true);
    expect(r.json['domains']).toEqual([{ domain: 'urn:demo:booking', scenarios: 29, passed: 29, failed: 0, steps: 58 }]);
  });

  it('gives contract-violation, with the operation and the rule, when the core breaks a rule', async () => {
    const dir = copy();
    change(dir, 'core.ts', "state: 'seated'", "state: 'confirmed'");
    const r = await test(dir);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/^urn:demo:booking {2}FAIL {2}29 scenario\(s\): 28 passed, 1 failed$/m);
    expect(problems(r.json)).toEqual([
      expect.objectContaining({
        code: 'contract-violation',
        file: expect.stringMatching(/features\/seat\.feature$/) as unknown,
        line: 3,
        message: expect.stringMatching(/^A confirmed booking is seated: seat_booking broke is_seated of seat_booking: The booking is not seated$/) as unknown,
      }),
    ]);
    expect(r.out.split('\n').at(-1)).toBe('test failed: 1 of 29 scenario(s) failed');
  });

  it('gives a scenario that fails before it calls the core its own code, after a scenario that broke a rule', async () => {
    const dir = copy();
    change(dir, 'core.ts', "state: 'seated'", "state: 'confirmed'");
    // A scenario after the first one, which fails at its first step: it names an operation that is not there.
    change(
      dir,
      'features/seat.feature',
      '  Scenario Outline: A booking that is not confirmed is refused',
      '  Scenario: An unknown operation\n    When I run "unseat_booking" with:\n      | reference |\n      | ABCDEFGH  |\n    Then the output is "booking"\n\n  Scenario Outline: A booking that is not confirmed is refused',
    );
    expect(problems((await test(dir)).json).map((p) => [p.code, p.line])).toEqual([
      ['contract-violation', 3],
      ['scenario-failed', 11],
    ]);
  });

  it('gives core-threw, not internal-error, when the core throws', async () => {
    const dir = copy();
    change(dir, 'core.ts', 'stored_booking.state ===', "(() => { throw new Error('no table'); })() ||");
    const r = await test(dir);
    expect(r.code).toBe(1);
    const found = problems(r.json).map((p) => p.code);
    expect(new Set(found)).toEqual(new Set(['core-threw']));
    expect(problems(r.json)[0]?.message).toBe('A confirmed booking is seated: seat_booking threw: no table');
  });

  it('gives scenario-failed when the answer is not the one that the scenario expects', async () => {
    const dir = copy();
    change(dir, 'features/seat.feature', '| ABCDEFGH  | 4          | seated |', '| ABCDEFGH  | 5          | seated |');
    const r = await test(dir);
    expect(problems(r.json)).toEqual([
      expect.objectContaining({ code: 'scenario-failed', line: 3, message: 'A confirmed booking is seated: booking.party_size is 4, not 5' }),
    ]);
  });

  it('gives the line of the row of examples of a scenario outline that fails', async () => {
    const dir = copy();
    change(dir, 'features/seat.feature', '      | completed |', '      | confirmed |');
    const r = await test(dir);
    expect(problems(r.json)).toEqual([expect.objectContaining({ code: 'scenario-failed', line: 22 })]);
  });

  it('gives undefined-step for a step that is not a step of urn-forge', async () => {
    const dir = copy();
    change(
      dir,
      'features/seat.feature',
      '    Then the output is "invalid_state"\n\n  Scenario: A request',
      '    Then the table is set\n\n  Scenario: A request',
    );
    const r = await test(dir);
    expect(problems(r.json)).toEqual([
      expect.objectContaining({ code: 'undefined-step', message: 'A seated booking is refused: the step "the table is set" is not a step of urn-forge' }),
    ]);
  });

  it('gives drift, and runs no scenario, when the manifest changed after compile', async () => {
    const dir = copy();
    change(dir, 'booking.manifest.yaml', 'description: Seat the party of a booking', 'description: Seat the whole party of a booking');
    const r = await test(dir);
    expect(r.code).toBe(1);
    expect(problems(r.json).map((p) => p.code)).toEqual(['drift']);
    expect(r.json['domains']).toEqual([{ domain: 'urn:demo:booking', scenarios: 0, passed: 0, failed: 0, steps: 0 }]);
    expect(r.out.split('\n').at(-1)).toBe('test failed: the generated file is not current');
  });

  it('gives core-load-failed when the core throws as it loads, and core-not-found when it is missing', async () => {
    const dir = copy();
    writeFileSync(path.join(dir, 'core.ts'), `${readFileSync(path.join(dir, 'core.ts'), 'utf8')}\nthrow new Error('no database');\n`);
    const r = await test(dir);
    expect(problems(r.json)).toEqual([expect.objectContaining({ code: 'core-load-failed', message: 'the core does not load: no database' })]);
    expect(r.out.split('\n').at(-1)).toBe('test failed: the core did not load');
    const missing = await test(copy(), '--core', 'nothing.ts');
    expect(problems(missing.json)).toEqual([expect.objectContaining({ code: 'core-not-found', file: 'nothing.ts' })]);
  });

  it('gives core-load-failed when no export has a function for each operation', async () => {
    const dir = copy();
    change(dir, 'core.ts', '  seat_booking: ', '  seat: ');
    writeFileSync(path.join(dir, 'core.ts'), `${readFileSync(path.join(dir, 'core.ts'), 'utf8')}\nexport const half = {};\n`);
    const r = await test(dir);
    expect(problems(r.json)).toEqual([
      expect.objectContaining({ code: 'core-load-failed', message: 'no export of the core has a function for each operation: seat_booking' }),
    ]);
  });

  it('gives feature-syntax for a feature file that does not parse, and missing-input for a features path that does not exist', async () => {
    const dir = copy();
    writeFileSync(path.join(dir, 'features/broken.feature'), 'Scenario: with no feature\n    When I run "seat_booking" with:\n');
    const r = await test(dir);
    expect(problems(r.json).map((p) => p.code)).toContain('feature-syntax');
    const missing = await test(copy(), '--features', 'nowhere');
    expect(problems(missing.json)).toEqual([expect.objectContaining({ code: 'missing-input', file: 'nowhere' })]);
  });

  it('gives no-scenarios for features with no scenario', async () => {
    const dir = copy();
    writeFileSync(path.join(dir, 'features/seat.feature'), 'Feature: Seat a booking\n');
    const r = await test(dir);
    expect(problems(r.json)).toEqual([expect.objectContaining({ code: 'no-scenarios', message: 'the features have no scenario to run' })]);
  });

  it('runs each domain with its own core, and a step of one domain does not match in another', async () => {
    const dir = twoDomains();
    const quiet = (): void => undefined;
    expect(await main(['compile'], { cwd: dir, stdout: quiet, stderr: quiet })).toBe(0);
    const r = await test(dir);
    expect(r.code).toBe(0);
    expect(r.json['domains']).toEqual([
      { domain: 'urn:demo:booking', scenarios: 29, passed: 29, failed: 0, steps: 58 },
      { domain: 'urn:demo:second', scenarios: 29, passed: 29, failed: 0, steps: 58 },
    ]);
    // The core of the second domain fails alone: each domain runs with its own core.
    change(dir, 'second/core.ts', "state: 'seated'", "state: 'confirmed'");
    const broken = await test(dir);
    expect(broken.out.split('\n').at(-1)).toBe('test failed: urn:demo:second: 1 of 29 scenario(s) failed');
    expect(problems(broken.json).map((p) => [p.code, p.file])).toEqual([['contract-violation', 'second/features/seat.feature']]);
    // A scenario of the first domain names an operation that the second does not have.
    cpSync(path.join(dir, 'booking/features/seat.feature'), path.join(dir, 'second/features/booking.feature'));
    const crossed = await test(dir);
    expect(
      problems(crossed.json).some(
        (p) => p.code === 'scenario-failed' && p.file === 'second/features/booking.feature' && p.message.includes('seat_booking is not an operation'),
      ),
    ).toBe(true);
  });

  it('runs only the scenarios whose name --name matches', async () => {
    const r = await test(copy(), '--name', 'is seated$');
    expect(r.json['domains']).toEqual([{ domain: 'urn:demo:booking', scenarios: 1, passed: 1, failed: 0, steps: 2 }]);
    const outline = await test(copy(), '--name', 'not confirmed');
    expect((outline.json['domains'] as { scenarios: number }[])[0]?.scenarios).toBe(3);
    const none = await test(copy(), '--name', 'no such scenario');
    expect(none.code).toBe(1);
    expect(problems(none.json)).toEqual([expect.objectContaining({ code: 'no-scenarios', message: 'no scenario has a name that --name matches' })]);
  });

  it('refuses a --name that is not a regular expression, with exit 2', async () => {
    const lines: string[] = [];
    const push = (t: string): void => {
      lines.push(t);
    };
    expect(await main(['test', '--name', '(unclosed'], { cwd: copy(), stdout: push, stderr: push })).toBe(2);
    expect(lines.join('\n')).toMatch(/^urn-forge test: --name is not a regular expression: \(unclosed$/m);
  });

  it('refuses an option of another command, with exit 2', async () => {
    const lines: string[] = [];
    const push = (t: string): void => {
      lines.push(t);
    };
    const code = await main(['test', '--base', 'main'], { cwd: copy(), stdout: push, stderr: push });
    expect(code).toBe(2);
    expect(lines.join('\n')).toMatch(/^urn-forge test: --base is not an option of test; it is an option of verify$/m);
  });
});
