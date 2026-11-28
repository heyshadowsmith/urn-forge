/**
 * `urn-forge init`: writes a starter project into a directory, from templates/starter/. The starter is
 * a small domain (split a bill) whose scenarios cover every operation, output and rule, so `verify`
 * passes with no warning before the first change. It writes no file when a starter file exists
 * already, except AGENTS.md and the skill, the instructions for coding agents: it keeps these when
 * they exist. It makes package.json an ES module package with three scripts, and keeps the rest of it.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { SKILL_FILE, starterFiles } from './assets.js';
import { NAME, NAMESPACE } from './manifest.js';


/**
 * The instructions of a project for coding agents: init keeps a file that exists, and writes the
 * others. The value is what init says when it keeps the file.
 */
const INSTRUCTIONS = new Map([
  ['AGENTS.md', 'point it at node_modules/urn-forge/AGENTS.md'],
  [SKILL_FILE, 'compare it with node_modules/urn-forge/skills/urn-forge/SKILL.md'],
]);

export const STARTER_SCRIPTS = { compile: 'urn-forge compile', verify: 'urn-forge verify', 'test:features': 'cucumber-js' } as const;

export function nameProblem(flag: string, value: string): string | undefined {
  if (flag === '--namespace') {
    return NAMESPACE.test(value) ? undefined : `${flag} "${value}" must be a URN namespace: 2 to 32 lowercase letters, digits and hyphens, starting with a letter`;
  }
  return NAME.test(value) ? undefined : `${flag} "${value}" must be lowercase snake_case that starts with a letter (at most 63 characters)`;
}

/** What init does in a folder, from what is there: a pure decision, which reads and writes no file. */
export interface InitInput {
  /** The files of the starter, by their path in the project, with their text. */
  readonly templates: ReadonlyMap<string, string>;
  /** The paths of the starter that exist in the folder. */
  readonly present: ReadonlySet<string>;
  /** The text of package.json, if it exists. */
  readonly packageJson?: string;
  /** The name of the folder, for the name of a new package.json. */
  readonly folder: string;
  readonly namespace: string;
  readonly domain: string;
}

export type InitPlan = { readonly ok: true; readonly writes: readonly { readonly path: string; readonly text: string }[]; readonly lines: readonly string[] } | { readonly ok: false; readonly message: string };

export function planInit(input: InitInput): InitPlan {
  const present = [...input.templates.keys()].filter((file) => !INSTRUCTIONS.has(file) && input.present.has(file));
  if (present.length > 0) return { ok: false, message: `init writes no file: these exist already: ${present.join(', ')}` };
  // package.json is checked before any write, so that init writes all of its files or none.
  let existing: Record<string, unknown> | undefined;
  if (input.packageJson !== undefined) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(input.packageJson);
    } catch (error) {
      return { ok: false, message: `init writes no file: package.json is not valid JSON: ${(error as Error).message}` };
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return { ok: false, message: 'init writes no file: package.json must be a JSON object' };
    existing = parsed as Record<string, unknown>;
  }
  const writes: { path: string; text: string }[] = [];
  const lines: string[] = [];
  for (const [file, template] of input.templates) {
    if (INSTRUCTIONS.has(file) && input.present.has(file)) {
      lines.push(`kept       ${file} (it exists: ${INSTRUCTIONS.get(file)})`);
      continue;
    }
    writes.push({ path: file, text: template.replaceAll('{{namespace}}', input.namespace).replaceAll('{{domain}}', input.domain) });
    lines.push(`wrote      ${file}`);
  }
  const pkg: Record<string, unknown> = existing ?? { name: input.folder.toLowerCase().replace(/[^a-z0-9-]/g, '-') || 'app', private: true };
  pkg['type'] = 'module';
  pkg['scripts'] = { ...((pkg['scripts'] as Record<string, string> | undefined) ?? {}), ...STARTER_SCRIPTS };
  writes.push({ path: 'package.json', text: `${JSON.stringify(pkg, null, 2)}\n` });
  lines.push(`${existing ? 'updated   ' : 'wrote     '} package.json`);
  return { ok: true, writes, lines };
}

const exists = (path: string): Promise<boolean> => readFile(path).then(() => true, () => false);

/** Gathers what is in the folder, plans, and writes the plan. */
export async function initProject(options: { readonly cwd: string; readonly namespace: string; readonly domain: string }): Promise<{ ok: true; lines: readonly string[] } | { ok: false; message: string }> {
  const templates = starterFiles();
  const at = (path: string): string => join(options.cwd, ...path.split('/'));
  const present = new Set<string>();
  for (const file of templates.keys()) if (await exists(at(file))) present.add(file);
  const packageJson = await readFile(at('package.json'), 'utf8').catch(() => undefined);
  const plan = planInit({ templates, present, ...(packageJson !== undefined ? { packageJson } : {}), folder: basename(options.cwd), namespace: options.namespace, domain: options.domain });
  if (!plan.ok) return plan;
  for (const write of plan.writes) {
    await mkdir(dirname(at(write.path)), { recursive: true });
    await writeFile(at(write.path), write.text);
  }
  return { ok: true, lines: plan.lines };
}
