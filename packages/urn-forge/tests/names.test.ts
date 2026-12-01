/**
 * The names of the files of a domain: the manifest is <domain>.manifest.yaml, with the domain of its
 * header, and with no --manifest and no manifest in the config, it is the one *.manifest.yaml of the folder.
 */
import { cpSync, mkdtempSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { main } from '../src/cli.js';

const FIXTURES = new URL('fixtures/', import.meta.url).pathname;
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function copy(): string {
  const dir = mkdtempSync(path.join(FIXTURES, '.names-'));
  cpSync(path.join(FIXTURES, 'booking'), dir, { recursive: true });
  dirs.push(dir);
  return dir;
}

async function errors(dir: string, ...args: string[]): Promise<{ code: number; problems: { code: string; file?: string; message: string }[] }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await main([...args, '--format', 'json'], {
    cwd: dir,
    stdout: (t) => {
      out.push(t);
    },
    stderr: (t) => {
      err.push(t);
    },
  });
  expect(err).toEqual([]);
  const problems = (JSON.parse(out.join('')) as { problems: { code: string; severity: string; file?: string; message: string }[] }).problems;
  return { code, problems: problems.filter((p) => p.severity === 'error') };
}

describe('the name of a manifest', () => {
  it('is <domain>.manifest.yaml: another name is manifest-name, for compile, verify and test', async () => {
    const dir = copy();
    renameSync(path.join(dir, 'booking.manifest.yaml'), path.join(dir, 'movement.manifest.yaml'));
    for (const command of ['compile', 'verify', 'test']) {
      const r = await errors(dir, command);
      expect(r.code, command).toBe(1);
      expect(r.problems, command).toEqual([
        expect.objectContaining({
          code: 'manifest-name',
          file: 'movement.manifest.yaml',
          message: 'the manifest of the domain booking must be named booking.manifest.yaml, not movement.manifest.yaml',
        }),
      ]);
    }
  });

  it('is the one *.manifest.yaml of the folder, with no --manifest and no manifest in the config', async () => {
    const none = copy();
    rmSync(path.join(none, 'booking.manifest.yaml'));
    expect((await errors(none, 'compile')).problems).toEqual([
      expect.objectContaining({ code: 'manifest-unreadable', file: '.', message: 'no *.manifest.yaml is in .; give --manifest, or manifest in the config' }),
    ]);
    const two = copy();
    cpSync(path.join(two, 'booking.manifest.yaml'), path.join(two, 'other.manifest.yaml'));
    expect((await errors(two, 'compile')).problems).toEqual([
      expect.objectContaining({
        code: 'manifest-unreadable',
        message: '. has 2 manifests, booking.manifest.yaml, other.manifest.yaml; give --manifest, or manifest in the config',
      }),
    ]);
    // --manifest chooses one of them.
    expect((await errors(two, 'compile', '--manifest', 'booking.manifest.yaml')).code).toBe(0);
  });
});
