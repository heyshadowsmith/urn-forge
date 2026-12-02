/** Writes generated files, and removes the generated files that compile no longer makes. */
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { GeneratedFile } from './generate/code.js';
import { planGenerated } from './generate/plan.js';
import { isLeftOver, temporaryOf } from './atomic.js';

/** A file that urn-forge generates: `*.generated.ts` or `*.generated.sql`; or `*.arguments.ts` of 0.6 drafts, which compile removes. */
const isGenerated = (name: string): boolean => /\.generated\.(ts|sql)$/.test(name) || name.endsWith('.arguments.ts');

async function listGenerated(dir: string): Promise<string[]> {
  try {
    return (await readdir(dir)).filter(isGenerated).sort();
  } catch {
    return [];
  }
}

/** The generated files of a folder, by name, and each file that compile makes now, if it is there. */
export async function readGenerated(dir: string, files: readonly GeneratedFile[]): Promise<Map<string, string>> {
  const existing = new Map<string, string>();
  for (const name of new Set([...files.map((f) => f.path), ...(await listGenerated(dir))])) {
    const text = await readFile(join(dir, name), 'utf8').catch(() => undefined);
    if (text !== undefined) existing.set(name, text);
  }
  return existing;
}

/** The file operations of the writer, which a test can record. */
export interface WriterFiles {
  mkdir(dir: string): Promise<unknown>;
  readdir(dir: string): Promise<string[]>;
  writeFile(path: string, text: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  rm(path: string): Promise<void>;
}

const NODE_FILES: WriterFiles = {
  mkdir: (dir) => mkdir(dir, { recursive: true }),
  readdir: (dir) => readdir(dir),
  writeFile: (path, text) => writeFile(path, text),
  rename: (from, to) => rename(from, to),
  rm: (path) => rm(path, { force: true }),
};

/** Writes a file through the port in one step. On a failure, it removes its temporary file and throws. */
export async function writeAtomic(fs: Pick<WriterFiles, 'writeFile' | 'rename' | 'rm'>, path: string, text: string): Promise<void> {
  const temporary = temporaryOf(path);
  try {
    await fs.writeFile(temporary, text);
    await fs.rename(temporary, path);
  } catch (error) {
    await fs.rm(temporary).catch(() => undefined);
    throw error;
  }
}

/** A line of the writer: what it did with one file. */
export interface WriteLine {
  readonly status: 'wrote' | 'unchanged' | 'removed';
  readonly path: string;
}

/**
 * Writes each file whose content changed, in one step each, so that a stopped compile leaves the old file or
 * the new one, never half of one. It gives each line to onLine as the file is done, so that a failure later
 * keeps the record of what is on disk. It removes the temporary files that a stopped compile left.
 */
export async function writeGenerated(
  dir: string,
  files: readonly GeneratedFile[],
  fs: WriterFiles = NODE_FILES,
  onLine: (line: WriteLine) => void = () => {},
): Promise<WriteLine[]> {
  await fs.mkdir(dir);
  const lines: WriteLine[] = [];
  const done = (line: WriteLine): void => {
    lines.push(line);
    onLine(line);
  };
  for (const entry of planGenerated(await readGenerated(dir, files), files)) {
    const path = join(dir, entry.name);
    if (entry.status === 'unchanged') done({ status: 'unchanged', path });
    else if (entry.status === 'write') {
      await writeAtomic(fs, path, entry.content);
      done({ status: 'wrote', path });
    } else {
      await fs.rm(path);
      done({ status: 'removed', path });
    }
  }
  for (const name of (await fs.readdir(dir)).filter(isLeftOver)) await fs.rm(join(dir, name));
  return lines;
}
