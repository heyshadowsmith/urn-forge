/** Writes generated files, and removes the generated files that compile no longer makes. */
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { GeneratedFile } from './generate/code.js';
import { planGenerated } from './generate/plan.js';

/** A file that urn-forge generates: `*.generated.ts` or `*.generated.sql`. */
export const isGenerated = (name: string): boolean => /\.generated\.(ts|sql)$/.test(name);

/** A temporary file of the writer: `.<name>.<pid>.tmp`. A stopped compile can leave one; the next removes it. */
const isTemporary = (name: string): boolean => /^\..+\.generated\.(ts|sql)\.\d+\.tmp$/.test(name);

export async function listGenerated(dir: string): Promise<string[]> {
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

/**
 * Writes each file whose content changed, through a temporary file in the same folder and a rename, so that
 * a stopped compile leaves the old file or the new one, never half of one. Gives a line for each file.
 */
export async function writeGenerated(
  dir: string,
  files: readonly GeneratedFile[],
  fs: WriterFiles = NODE_FILES,
): Promise<{ readonly status: 'wrote' | 'unchanged' | 'removed'; readonly path: string }[]> {
  await fs.mkdir(dir);
  const lines: { status: 'wrote' | 'unchanged' | 'removed'; path: string }[] = [];
  for (const entry of planGenerated(await readGenerated(dir, files), files)) {
    const path = join(dir, entry.name);
    if (entry.status === 'unchanged') lines.push({ status: 'unchanged', path });
    else if (entry.status === 'write') {
      const temporary = join(dir, `.${entry.name}.${process.pid}.tmp`);
      await fs.writeFile(temporary, entry.content);
      await fs.rename(temporary, path);
      lines.push({ status: 'wrote', path });
    } else {
      await fs.rm(path);
      lines.push({ status: 'removed', path });
    }
  }
  for (const name of (await fs.readdir(dir)).filter(isTemporary)) await fs.rm(join(dir, name));
  return lines;
}
