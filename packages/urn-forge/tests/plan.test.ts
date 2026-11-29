/** The plan of the generated files, and the writer that follows it. */
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { planGenerated } from '../src/generate/plan.js';
import { writeGenerated, type WriterFiles } from '../src/write.js';

/** A process id with no process: above the largest that Linux and macOS give. */
const DEAD = 4194305;
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('planGenerated', () => {
  it('gives each file that is current, different, missing, or no longer made', () => {
    const existing = new Map([
      ['a.generated.ts', 'a'],
      ['b.generated.ts', 'old'],
      ['z.generated.ts', ''],
      ['old.generated.ts', ''],
    ]);
    const files = [
      { path: 'a.generated.ts', content: 'a' },
      { path: 'b.generated.ts', content: 'new' },
      { path: 'c.generated.ts', content: 'c' },
    ];
    expect(planGenerated(existing, files)).toEqual([
      { name: 'a.generated.ts', status: 'unchanged' },
      { name: 'b.generated.ts', status: 'write', existing: 'old', content: 'new' },
      { name: 'c.generated.ts', status: 'write', content: 'c' },
      { name: 'old.generated.ts', status: 'remove' },
      { name: 'z.generated.ts', status: 'remove' },
    ]);
  });
});

describe('the writer', () => {
  it('writes a file through a temporary file in the same folder, and a rename', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'urn-forge-plan-'));
    dirs.push(dir);
    const done: string[] = [];
    const recorded: WriterFiles = {
      mkdir: async () => undefined,
      readdir: async () => [],
      writeFile: async (path) => void done.push(`write ${path.slice(dir.length + 1)}`),
      rename: async (from, to) => void done.push(`rename ${from.slice(dir.length + 1)} ${to.slice(dir.length + 1)}`),
      rm: async (path) => void done.push(`rm ${path.slice(dir.length + 1)}`),
    };
    await writeGenerated(dir, [{ path: 'domain.generated.ts', content: 'x' }], recorded);
    const temporary = new RegExp(`^\\.domain\\.generated\\.ts\\.${process.pid}\\.[0-9a-f]{8}\\.tmp$`);
    expect(done).toHaveLength(2);
    const [, written] = /^write (\S+)$/.exec(done[0]!)!;
    expect(written).toMatch(temporary);
    expect(done[1]).toBe(`rename ${written} domain.generated.ts`);
  });

  it('removes a temporary file that a stopped compile left, and keeps one of a compile that runs', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'urn-forge-plan-'));
    dirs.push(dir);
    // A process that is gone left one; a process that runs (the parent of this one) writes the other.
    const gone = `.domain.generated.ts.${DEAD}.0badc0de.tmp`;
    const running = `.domain.generated.ts.${process.ppid}.0badc0de.tmp`;
    writeFileSync(join(dir, gone), 'half');
    writeFileSync(join(dir, running), 'in flight');
    const lines = await writeGenerated(dir, [{ path: 'domain.generated.ts', content: 'x' }]);
    expect(lines.map((l) => l.status)).toEqual(['wrote']);
    expect(readdirSync(dir).sort()).toEqual([running, 'domain.generated.ts'].sort());
  });
});
