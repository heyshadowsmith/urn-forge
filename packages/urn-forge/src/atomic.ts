/**
 * Files written in one step: a temporary file in the same folder, then a rename, so that a stopped write
 * leaves the old file or the new one, never half of one. A temporary file is named after its file and its
 * process, `.<name>.<pid>.<random>.tmp`, so that a sweep removes only the temporary files of a process that
 * is gone, never one that a run in parallel is writing.
 */
import { randomBytes } from 'node:crypto';
import { readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

/** The temporary file of a file, for this process. */
export function temporaryOf(path: string): string {
  return join(dirname(path), `.${basename(path)}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`);
}

/** The process of a temporary file of the writer, by its name; undefined for another file. */
export function ownerOf(name: string): number | undefined {
  const match = /^\..+\.(\d+)\.[0-9a-f]{8}\.tmp$/.exec(name);
  return match ? Number(match[1]) : undefined;
}

/** Whether a process runs: a signal 0 tests it and sends nothing. EPERM is a process of another user. */
export function alive(pid: number): boolean {
  if (pid === process.pid) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** Whether a temporary file is left by a process that is gone, and so is safe to remove. */
export const isLeftOver = (name: string): boolean => {
  const owner = ownerOf(name);
  return owner !== undefined && !alive(owner);
};

/** Writes a file in one step. On a failure, it removes its temporary file and throws. */
export function writeAtomicSync(path: string, text: string): void {
  const temporary = temporaryOf(path);
  try {
    writeFileSync(temporary, text);
    renameSync(temporary, path);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

/** Removes the temporary files of a folder that processes which are gone left. A folder that cannot be read is no problem. */
export function sweepSync(dir: string): void {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of names.filter(isLeftOver)) rmSync(join(dir, name), { force: true });
}
