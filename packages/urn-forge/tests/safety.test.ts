/**
 * Data safety (planning/cli-audit-2-plan.md): an empty flag value, text of the manifest in the comments of
 * the generated file, an alias bomb, init that writes all of its files or none, and the report of compile
 * after a write that fails.
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { main } from '../src/cli.js';
import { compileManifest, generate } from '../src/compile.js';
import { ts } from '../src/ts.js';

const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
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

function empty(): string {
  const dir = mkdtempSync(join(tmpdir(), 'urn-forge-safety-'));
  dirs.push(dir);
  return dir;
}

async function run(dir: string, argv: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await main(argv, { cwd: dir, stdout: (t) => out.push(t), stderr: (t) => err.push(t) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

describe('an empty value', () => {
  it('is a usage error, and compile --out "" removes no file of the working directory', async () => {
    const dir = copy();
    writeFileSync(join(dir, 'important.generated.ts'), 'keep me');
    const r = await run(dir, ['compile', '--out', '']);
    expect([r.code, r.err]).toEqual([2, 'urn-forge compile: --out needs a value, not an empty string\nRun urn-forge compile --help for its options.']);
    expect(readFileSync(join(dir, 'important.generated.ts'), 'utf8')).toBe('keep me');
    expect((await run(dir, ['verify', '--base='])).code).toBe(2);
    expect((await run(dir, ['compile', '--config', ''])).code).toBe(2);
    expect((await run(dir, ['diff', '', 'booking.manifest.yaml'])).err).toMatch(/^urn-forge diff: an argument is an empty string/);
  });
});

describe('text of the manifest in the generated file', () => {
  it('cannot close a comment, so it adds no code, and the file has no error of TypeScript', () => {
    const text = MANIFEST.replace('description: The reference of a booking', 'description: "The reference */ export const pwned = 1; /*\\nof a booking"');
    const compiled = compileManifest(text);
    expect(compiled.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const [file] = generate(compiled as Parameters<typeof generate>[0], 'booking.manifest.yaml');
    expect(file!.content).not.toMatch(/^\s*export const pwned/m);
    expect(file!.content).toContain('/** The reference *\\/ export const pwned = 1; /*\n * of a booking */');
    const out = ts.transpileModule(file!.content, { reportDiagnostics: true, compilerOptions: { target: ts.ScriptTarget.ES2022 } });
    expect(out.diagnostics).toEqual([]);
  });
});

describe('an alias bomb', () => {
  it('is a problem of the manifest, manifest-shape with exit 1, not a failure of urn-forge', async () => {
    const dir = copy();
    const levels = ['a: &a [x, x, x, x, x, x, x, x, x]'];
    for (const [i, name] of ['b', 'c', 'd', 'e', 'f'].entries()) levels.push(`${name}: &${name} [${Array(9).fill(`*${'abcde'[i]}`).join(', ')}]`);
    writeFileSync(join(dir, 'bomb.yaml'), `${levels.join('\n')}\n`);
    const r = await run(dir, ['compile', '--manifest', 'bomb.yaml', '--format', 'json']);
    expect(r.code).toBe(1);
    expect(JSON.parse(r.out).problems.map((p: { code: string }) => p.code)).toEqual(['manifest-shape']);
  });
});

describe('init writes all of its files or none', () => {
  it('writes none when a folder of the starter is a file, and runs once the file is gone', async () => {
    const dir = empty();
    writeFileSync(join(dir, 'features'), 'x');
    const r = await run(dir, ['init']);
    expect([r.code, r.out.split('\n')[0]]).toEqual([1, 'error  init-conflict  init writes no file: features is a file, not a folder']);
    expect(readdirSync(dir)).toEqual(['features']);
    rmSync(join(dir, 'features'));
    expect((await run(dir, ['init'])).code).toBe(0);
  });

  it('counts a folder at the path of a file of the starter as there', async () => {
    const dir = empty();
    mkdirSync(join(dir, 'starter.manifest.yaml'));
    const r = await run(dir, ['init']);
    expect([r.code, r.out.split('\n')[0]]).toEqual([1, 'error  init-conflict  init writes no file: these exist already: starter.manifest.yaml']);
    expect(readdirSync(dir)).toEqual(['starter.manifest.yaml']);
  });
});

describe('compile after a write that fails', () => {
  it('reports each file written before the failure', async () => {
    const dir = mkdtempSync(join(FIXTURES, '.cli-'));
    dirs.push(dir);
    for (const name of ['booking', 'second']) {
      mkdirSync(join(dir, name));
      for (const part of ['core.ts', 'booking.manifest.yaml', 'features']) cpSync(join(FIXTURES, 'booking', part), join(dir, name, part), { recursive: true });
    }
    writeFileSync(join(dir, 'second', 'second.manifest.yaml'), MANIFEST.replace('domain: booking', 'domain: second'));
    writeFileSync(join(dir, 'blocker'), 'a file where a folder would be');
    const domain = (name: string, out: string): string =>
      `{ manifest: '${name}/${name}.manifest.yaml', out: '${out}', core: '${name}/core.ts', features: '${name}/features', shell: ['${name}/features/support'] }`;
    writeFileSync(
      join(dir, 'urn-forge.config.ts'),
      `import { defineConfig } from '../../../src/config.js';\n\nexport default defineConfig({\n  domains: [${domain('booking', 'booking/generated')}, ${domain('second', 'blocker/generated')}],\n});\n`,
    );
    // The project's own tsconfig: the package's settings, and the files of this folder, which gate 2 reads for its shell.
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ extends: '../../../tsconfig.json', include: ['**/*.ts'] }));
    const r = await run(dir, ['compile', '--format', 'json']);
    expect(r.code).toBe(1);
    const report = JSON.parse(r.out) as { files: { path: string; status: string }[]; problems: { code: string }[] };
    expect(report.files).toEqual([
      { domain: 'urn:demo:booking', status: 'wrote', path: 'booking/generated/booking.generated.ts' },
      { domain: 'urn:demo:booking', status: 'wrote', path: 'booking/generated/booking.arguments.ts' },
    ]);
    expect(report.problems.map((p) => p.code)).toEqual(['deprecated-use', 'deprecated-use', 'io-error']);
    expect(existsSync(join(dir, 'booking', 'generated', 'booking.generated.ts'))).toBe(true);
  });
});
