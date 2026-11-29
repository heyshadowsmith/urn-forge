/** A broken install: the CLI cannot load. It is a failure of urn-forge, exit 3, with the one JSON object. */
import { expect, it, vi } from 'vitest';

vi.mock('../src/cli.js', () => {
  throw new Error("Cannot find package 'yaml'");
});

const { run } = await import('../src/entry.js');

it('gives exit 3, and with --format json one internal-error object on stdout', async () => {
  const out: string[] = [];
  const err: string[] = [];
  const io = { cwd: '.', stdout: (t: string) => out.push(t), stderr: (t: string) => err.push(t) };
  expect(await run(['compile', '--format', 'json'], io)).toBe(3);
  const report = JSON.parse(out.join('')) as { ok: boolean; problems: { code: string; message: string }[] };
  expect([report.ok, report.problems.map((p) => p.code)]).toEqual([false, ['internal-error']]);
  expect(report.problems[0]!.message).toMatch(/^cannot load urn-forge: /);
  expect(err).toEqual([]);
  out.length = 0;
  expect(await run(['compile'], io)).toBe(3);
  expect(err.join('')).toMatch(/^urn-forge: internal-error: cannot load urn-forge: /);
});
