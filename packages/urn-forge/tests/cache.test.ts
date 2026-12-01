/**
 * The cache of gate 1: TypeScript's incremental cache, in
 * node_modules/.cache/urn-forge of the folder of the config, only where that node_modules exists. A warm
 * run gives the output of a cold run; a change of a file or of the tsconfig is checked again; a cache that
 * cannot be read or written is ignored. A test of the target is it.fails until its step.
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { main } from '../src/cli.js';

const target = { cache: it };

const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A copy of the booking fixture with its own tsconfig, and a node_modules when asked. */
function project(withNodeModules = true): string {
  const dir = mkdtempSync(join(FIXTURES, '.cli-'));
  dirs.push(dir);
  cpSync(join(FIXTURES, 'booking'), dir, { recursive: true });
  writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ extends: '../../../tsconfig.json', include: [] }));
  writeFileSync(
    join(dir, 'urn-forge.config.ts'),
    readFileSync(join(dir, 'urn-forge.config.ts'), 'utf8').replace("tsconfig: '../../../tsconfig.json'", "tsconfig: 'tsconfig.json'"),
  );
  if (withNodeModules) mkdirSync(join(dir, 'node_modules'));
  return dir;
}

const CACHE = (dir: string): string => join(dir, 'node_modules', '.cache', 'urn-forge');
const cacheFiles = (dir: string): string[] => (existsSync(CACHE(dir)) ? readdirSync(CACHE(dir)).filter((f) => f.endsWith('.tsbuildinfo')) : []);

async function verify(dir: string): Promise<{ code: number; out: string }> {
  const out: string[] = [];
  const code = await main(['verify'], { cwd: dir, stdout: (t) => out.push(t), stderr: (t) => out.push(`stderr: ${t}`) });
  return { code, out: out.join('\n') };
}

const edit = (path: string, change: (text: string) => string): void => writeFileSync(path, change(readFileSync(path, 'utf8')));

describe('the cache of gate 1', () => {
  target.cache('gives on a warm run the output of a cold run', async () => {
    const dir = project();
    const cold = await verify(dir);
    expect(cacheFiles(dir)).toHaveLength(1);
    expect(await verify(dir)).toEqual(cold);
    expect(cold.code).toBe(0);
  });

  target.cache('finds a type error made after a warm run', async () => {
    const dir = project();
    await verify(dir);
    expect(cacheFiles(dir)).toHaveLength(1);
    edit(join(dir, 'core.ts'), (t) => `${t}\nexport const wrong: number = 'text';\n`);
    const r = await verify(dir);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/core\.ts:\d+ {2}error {2}type-error {2}TS2322/);
  });

  target.cache('checks again after a change of the tsconfig', async () => {
    const dir = project();
    edit(join(dir, 'core.ts'), (t) => `${t}\nfunction unused(): void {}\n`);
    expect((await verify(dir)).code).toBe(0);
    expect(cacheFiles(dir)).toHaveLength(1);
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ extends: '../../../tsconfig.json', include: [], compilerOptions: { noUnusedLocals: true } }));
    const r = await verify(dir);
    expect(r.out).toMatch(/type-error {2}TS6133/);
  });

  target.cache('ignores a cache file that cannot be read, and writes it again', async () => {
    const dir = project();
    const cold = await verify(dir);
    const [file] = cacheFiles(dir);
    writeFileSync(join(CACHE(dir), file!), '{ not json');
    expect(await verify(dir)).toEqual(cold);
    expect(JSON.parse(readFileSync(join(CACHE(dir), file!), 'utf8'))).toBeTypeOf('object');
  });

  it('keeps one cache for each core, and finds a type error in the second after warm runs', async () => {
    const dir = mkdtempSync(join(FIXTURES, '.cli-'));
    dirs.push(dir);
    for (const name of ['booking', 'second']) {
      mkdirSync(join(dir, name));
      for (const part of ['core.ts', 'booking.manifest.yaml', 'features']) cpSync(join(FIXTURES, 'booking', part), join(dir, name, part), { recursive: true });
    }
    renameSync(join(dir, 'second', 'booking.manifest.yaml'), join(dir, 'second', 'second.manifest.yaml'));
    edit(join(dir, 'second', 'second.manifest.yaml'), (t) => t.replace('domain: booking', 'domain: second'));
    for (const file of ['core.ts', 'features/support/steps.ts']) edit(join(dir, 'second', file), (t) => t.replace('booking.generated', 'second.generated'));
    const domain = (name: string): string =>
      `{ manifest: '${name}/${name}.manifest.yaml', out: '${name}/generated', core: '${name}/core.ts', features: '${name}/features', shell: ['${name}/features/support'] }`;
    writeFileSync(
      join(dir, 'urn-forge.config.ts'),
      `import { defineConfig } from '../../../src/config.js';\n\nexport default defineConfig({\n  domains: [${domain('booking')}, ${domain('second')}],\n});\n`,
    );
    // The project's own tsconfig: the package's settings, and the files of this folder, which gate 2 reads for its shell.
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ extends: '../../../tsconfig.json', include: ['**/*.ts'] }));
    mkdirSync(join(dir, 'node_modules'));
    await main(['compile'], { cwd: dir, stdout: () => {}, stderr: () => {} });
    expect((await verify(dir)).code).toBe(0);
    expect((await verify(dir)).code).toBe(0);
    expect(cacheFiles(dir)).toHaveLength(2);
    edit(join(dir, 'second', 'core.ts'), (t) => `${t}\nexport const wrong: number = 'text';\n`);
    const r = await verify(dir);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/second\/core\.ts:\d+ {2}error {2}type-error {2}TS2322/);
  });

  // Guards, which pass with no cache too: the cache must not change them.
  it('ignores a cache folder that cannot be written', async () => {
    const dir = project();
    mkdirSync(join(dir, 'node_modules', '.cache'));
    writeFileSync(CACHE(dir), 'a file where the folder would be');
    const r = await verify(dir);
    expect(r.code).toBe(0);
    expect(r.out).not.toMatch(/cache|stderr/);
  });

  it('writes no cache in a folder with no node_modules', async () => {
    const dir = project(false);
    expect((await verify(dir)).code).toBe(0);
    expect(existsSync(join(dir, 'node_modules'))).toBe(false);
  });
});
