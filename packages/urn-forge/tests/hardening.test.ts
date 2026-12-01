/**
 * The findings of the portability work: a config that is not a plain object, the YAML that a
 * manifest does not allow, and the count of gate 2 after a shared problem. Each test is it.fails until its step.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { compileManifest } from '../src/compile.js';
import { summarizeVerify } from '../src/verify/summary.js';
import type { GateOutcome, GateProblem } from '../src/verify/types.js';

/** A finding of the plan that is not fixed yet: it.fails until its step, then it. */
const target = { config: it, yaml: it, count: it };

const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const BIN = fileURLToPath(new URL('../bin/urn-forge.js', import.meta.url));
const MANIFEST = readFileSync(join(FIXTURES, 'booking', 'booking.manifest.yaml'), 'utf8');
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function copy(): string {
  const dir = mkdtempSync(join(FIXTURES, '.cli-'));
  cpSync(join(FIXTURES, 'booking'), dir, { recursive: true });
  dirs.push(dir);
  return dir;
}

describe('the config', () => {
  target.config('refuses a default export that is not a plain object, such as a Promise', () => {
    const dir = copy();
    writeFileSync(join(dir, 'urn-forge.config.ts'), 'export default Promise.resolve({ shell: 1 });\n');
    const r = spawnSync(process.execPath, [BIN, 'compile'], { cwd: dir, encoding: 'utf8' });
    expect(r.status).toBe(1);
    expect(r.stdout).toMatch(
      /^urn-forge\.config\.ts {2}error {2}config-invalid {2}the config must be a plain object: export default defineConfig\(\{ … \}\)$/m,
    );
    expect(r.stdout).toMatch(/fix: Correct the config at the error that the message names/);
  });
});

/** The manifest of the fixture with these lines at the start of its definitions, at line 13. */
const withDefinitions = (lines: string): string => MANIFEST.replace(/^definitions:\n/m, `definitions:\n${lines}`);

describe('the YAML of a manifest', () => {
  const cases: [string, string, number, RegExp][] = [
    ['a tag that is not of the core schema', '  wrong: !!binary aGVsbG8=\n', 14, /!!binary is not a tag of a manifest/],
    ['a key that is not a scalar', '  ? [a, b]\n  : {description: X, type: string}\n', 14, /a key must be a name/],
    [
      'a merge key',
      '  base: &base {description: B, type: string}\n  other: {<<: *base}\n',
      15,
      /YAML merge keys \(<<\) are not allowed in a manifest; write the keys out/,
    ],
  ];
  for (const [name, lines, line, message] of cases) {
    target.yaml(`gives one problem at its line for ${name}`, () => {
      const errors = compileManifest(withDefinitions(lines)).diagnostics.filter((d) => d.severity === 'error');
      expect(errors.map((d) => [d.code, d.line])).toEqual([['manifest-shape', line]]);
      expect(errors[0]!.message).toMatch(message);
    });
  }

  target.yaml('writes no warning of Node on stderr for a key that is not a scalar', () => {
    const dir = copy();
    writeFileSync(join(dir, 'booking.manifest.yaml'), withDefinitions(cases[1]![1]));
    const r = spawnSync(process.execPath, [BIN, 'compile'], { cwd: dir, encoding: 'utf8' });
    expect([r.status, r.stderr]).toEqual([1, '']);
  });
});

describe('the count of gate 2', () => {
  target.count('counts the problems that a domain lists, and names the domain that shows a shared one', () => {
    const shared: GateProblem = { code: 'suppressed-check', severity: 'error', file: 'shell.ts', line: 1, message: '@ts-nocheck' };
    const summaryOf = (count: number): string => `1 core file(s), 1 shell file(s): ${count} problem(s)`;
    const boundary = (): GateOutcome => ({ gate: 2, name: 'boundary', pass: false, summary: summaryOf(1), problems: [shared], summaryOf });
    const s = summarizeVerify([
      { urn: 'urn:a:one', manifestWarnings: 0, outcomes: [boundary()] },
      { urn: 'urn:a:two', manifestWarnings: 0, outcomes: [boundary()] },
    ]);
    expect(s.domains.map((d) => d.outcomes[0]!.summary)).toEqual([
      '1 core file(s), 1 shell file(s): 1 problem(s)',
      '1 core file(s), 1 shell file(s): 0 problem(s); 1 shown under urn:a:one',
    ]);
  });
});
