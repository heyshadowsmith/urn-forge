/**
 * The contract and its messages (planning/cli-audit-2-plan.md): gate 2 through a symlink, the --format
 * pre-scan, the messages of help, version and lists, JSON before the command, domain on the problems of a
 * broken manifest, and the verdict line of compile.
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { main } from '../src/cli.js';
import { run as entry } from '../src/entry.js';

const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const TSCONFIG = fileURLToPath(new URL('../tsconfig.json', import.meta.url));
const SRC = fileURLToPath(new URL('../src/', import.meta.url));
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

async function run(dir: string, argv: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await main(argv, { cwd: dir, stdout: (t) => out.push(t), stderr: (t) => err.push(t) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

async function before(argv: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await entry(argv, { cwd: '.', stdout: (t) => out.push(t), stderr: (t) => err.push(t) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

describe('gate 2 through a symlink', () => {
  it('counts each file once, as through its real path', async () => {
    const dir = copy();
    writeFileSync(
      join(dir, 'urn-forge.config.ts'),
      `import { defineConfig } from '${join(SRC, 'config.js')}';\n\nexport default defineConfig({\n  domains: [{ out: 'generated', core: 'core.ts', shell: ['features/support'] }],\n});\n`,
    );
    // A tsconfig of the project, which extends the package's by its absolute path, so that it reads the same through the link.
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ extends: TSCONFIG, include: ['**/*.ts'] }));
    const link = join(mkdtempSync(join(tmpdir(), 'urn-forge-link-')), 'project');
    dirs.push(join(link, '..'));
    symlinkSync(dir, link);
    const gate2 = (out: string): string => out.split('\n').find((l) => l.startsWith('gate 2'))!;
    const real = await run(dir, ['verify']);
    const linked = await run(link, ['verify', '--config', join(link, 'urn-forge.config.ts')]);
    expect(gate2(linked.out)).toBe(gate2(real.out));
    expect(gate2(real.out)).toMatch(/PASS  1 core file\(s\), /);
  });
});

describe('the messages of a wrong command line', () => {
  it('names the missing value of another option, not --format', async () => {
    expect((await run(copy(), ['compile', '--manifest', '--format'])).err).toMatch(/^urn-forge compile: --manifest needs a value\n/);
    expect((await run(copy(), ['compile', '--format'])).err).toMatch(/^urn-forge compile: --format needs a value\n/);
  });

  it('says -v is not --version, --help takes no value, suggests --help, and writes lists in words', async () => {
    expect((await before(['-v'])).err).toBe('urn-forge: unknown option -v; did you mean --version (-V)?\nRun urn-forge --help for the commands.');
    expect((await before(['--manifest', 'x'])).err).toMatch(/^urn-forge: put --manifest after the command\n/);
    expect((await before(['--frob'])).err).toMatch(/^urn-forge: unknown option --frob\n/);
    const dir = copy();
    expect((await run(dir, ['compile', '--help=1'])).err).toMatch(/^urn-forge compile: --help takes no value\n/);
    expect((await run(dir, ['compile', '--hlep'])).err).toMatch(/^urn-forge compile: unknown option --hlep; did you mean --help\?\n/);
    expect((await run(dir, ['diff', '--out', 'x'])).err).toMatch(
      /^urn-forge diff: --out is not an option of diff; it is an option of compile, verify and test\n/,
    );
  });

  it('writes the usage problem as JSON before a command is known, with --format json', async () => {
    const r = await before(['verfy', '--format', 'json']);
    expect(r.code).toBe(2);
    expect(JSON.parse(r.out)).toEqual({
      ok: false,
      problems: [{ code: 'usage', severity: 'error', message: 'unknown command verfy', fix: expect.stringMatching(/^Run urn-forge --help/) }],
    });
  });
});

describe('the report of init', () => {
  it('gives each file as JSON, and a refusal with its code and fix', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'urn-forge-init-'));
    dirs.push(dir);
    const first = await run(dir, ['init', '--format', 'json']);
    expect(first.code).toBe(0);
    const report = JSON.parse(first.out) as { ok: boolean; files: { status: string; path: string }[]; problems: unknown[] };
    expect(report.ok).toBe(true);
    expect(report.files).toContainEqual({ status: 'wrote', path: 'starter.manifest.yaml' });
    expect(report.files.at(-1)).toEqual({ status: 'wrote', path: 'package.json' });
    const again = await run(dir, ['init', '--format', 'json']);
    expect(again.code).toBe(1);
    expect(JSON.parse(again.out)).toMatchObject({
      ok: false,
      files: [],
      problems: [{ code: 'init-conflict', fix: expect.stringMatching(/^Run init in a folder/) }],
    });
  });
});

describe('the problems of a broken manifest', () => {
  it('carry the domain of its header', async () => {
    const dir = copy();
    const manifest = join(dir, 'booking.manifest.yaml');
    writeFileSync(manifest, readFileSync(manifest, 'utf8').replace('      - minimum: 1\n      - maximum: 12', '      - minimum: one\n      - maximum: 12'));
    const r = await run(dir, ['compile', '--format', 'json']);
    const problems = JSON.parse(r.out).problems as { code: string; domain?: string }[];
    expect(problems.find((p) => p.code === 'rule-argument')?.domain).toBe('urn:demo:booking');
  });
});
