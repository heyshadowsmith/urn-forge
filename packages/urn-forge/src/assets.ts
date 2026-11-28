/**
 * The files of the package that urn-forge reads at run time: the standard set of rules, the runtime that the
 * generated file holds, and the starter of init. The one module that reads them, each one once.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const FILES = {
  'standard.manifest.yaml': new URL('./standard.manifest.yaml', import.meta.url),
  'runtime.ts': new URL('./generate/runtime.ts', import.meta.url),
} as const;

const read = new Map<string, string>();

/** A file of the package, read once. */
export function asset(name: keyof typeof FILES): string {
  let text = read.get(name);
  if (text === undefined) read.set(name, (text = readFileSync(FILES[name], 'utf8')));
  return text;
}

const TEMPLATE_DIR = fileURLToPath(new URL('../templates/starter/', import.meta.url));
const SKILL = fileURLToPath(new URL('../skills/urn-forge/SKILL.md', import.meta.url));
/** Where init writes the skill of the package. */
export const SKILL_FILE = '.claude/skills/urn-forge/SKILL.md';

let starter: ReadonlyMap<string, string> | undefined;

/** The files of the starter, by their path in the project, with their text: the templates, and the skill. */
export function starterFiles(): ReadonlyMap<string, string> {
  if (starter) return starter;
  const files = readdirSync(TEMPLATE_DIR, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => [relative(TEMPLATE_DIR, join(e.parentPath, e.name)).split('\\').join('/'), readFileSync(join(e.parentPath, e.name), 'utf8')] as const);
  starter = new Map([...files, [SKILL_FILE, readFileSync(SKILL, 'utf8')] as const].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return starter;
}
