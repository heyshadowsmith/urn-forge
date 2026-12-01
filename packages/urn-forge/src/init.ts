/**
 * `urn-forge init`: writes a starter project into a directory, from templates/starter/. The starter is
 * a small domain (split a bill) whose scenarios cover every operation, output and rule, so `verify`
 * passes with no warning before the first change. It writes no file when a starter file exists
 * already, except AGENTS.md and the skill, the instructions for coding agents: it keeps these when
 * they exist. It makes package.json an ES module package with three scripts, and keeps the rest of it.
 */
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { writeAtomic } from './write.js';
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

const STARTER_SCRIPTS = { compile: 'urn-forge compile', verify: 'urn-forge verify', 'test:features': 'urn-forge test' } as const;

export function nameProblem(flag: string, value: string): string | undefined {
  if (flag === '--namespace') {
    return NAMESPACE.test(value)
      ? undefined
      : `${flag} "${value}" must be a URN namespace: 2 to 32 lowercase letters, digits and hyphens, starting with a letter`;
  }
  return NAME.test(value) ? undefined : `${flag} "${value}" must be lowercase snake_case that starts with a letter (at most 63 characters)`;
}

/** What init does in a folder, from what is there: a pure decision, which reads and writes no file. */
export interface InitInput {
  /** The files of the starter, by their path in the project, with their text. */
  readonly templates: ReadonlyMap<string, string>;
  /** The paths of the starter that exist in the folder, as a file or as anything else. */
  readonly present: ReadonlySet<string>;
  /** The folders of the starter's paths that exist as something that is not a folder, such as a file. */
  readonly notFolders?: ReadonlySet<string>;
  /** The text of package.json, if it exists. */
  readonly packageJson?: string;
  /** The name of the folder, for the name of a new package.json. */
  readonly folder: string;
  readonly namespace: string;
  readonly domain: string;
}

/** A file of the starter, and what init does with it. */
export interface InitFile {
  readonly status: 'wrote' | 'kept' | 'updated';
  readonly path: string;
}

/** Why init writes no file: a file of the starter is there, or package.json cannot be read as an object. */
export interface InitRefusal {
  readonly ok: false;
  readonly code: 'init-conflict' | 'package-json-invalid';
  readonly message: string;
}

export type InitPlan =
  | {
      readonly ok: true;
      readonly writes: readonly { readonly path: string; readonly text: string }[];
      readonly files: readonly InitFile[];
      readonly lines: readonly string[];
    }
  | InitRefusal;

export function planInit(input: InitInput): InitPlan {
  const present = [...input.templates.keys()].filter((file) => !INSTRUCTIONS.has(file) && input.present.has(file));
  if (present.length > 0) return { ok: false, code: 'init-conflict', message: `init writes no file: these exist already: ${present.join(', ')}` };
  // A folder of the starter that is a file stops a write half way: it is found before any write.
  const blocked = [...(input.notFolders ?? [])].sort();
  if (blocked.length > 0)
    return { ok: false, code: 'init-conflict', message: `init writes no file: ${blocked.map((path) => `${path} is a file, not a folder`).join('; ')}` };
  // package.json is checked before any write, so that init writes all of its files or none.
  let existing: Record<string, unknown> | undefined;
  if (input.packageJson !== undefined) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(input.packageJson);
    } catch (error) {
      return { ok: false, code: 'package-json-invalid', message: `init writes no file: package.json is not valid JSON: ${(error as Error).message}` };
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
      return { ok: false, code: 'package-json-invalid', message: 'init writes no file: package.json must be a JSON object' };
    existing = parsed as Record<string, unknown>;
  }
  const writes: { path: string; text: string }[] = [];
  const lines: string[] = [];
  const files: InitFile[] = [];
  for (const [file, template] of input.templates) {
    if (INSTRUCTIONS.has(file) && input.present.has(file)) {
      lines.push(`kept       ${file} (it exists: ${INSTRUCTIONS.get(file)})`);
      files.push({ status: 'kept', path: file });
      continue;
    }
    writes.push({ path: file, text: template.replaceAll('{{namespace}}', input.namespace).replaceAll('{{domain}}', input.domain) });
    lines.push(`wrote      ${file}`);
    files.push({ status: 'wrote', path: file });
  }
  const pkg: Record<string, unknown> = existing ?? { name: input.folder.toLowerCase().replace(/[^a-z0-9-]/g, '-') || 'app', private: true };
  pkg['type'] = 'module';
  pkg['scripts'] = { ...(pkg['scripts'] as Record<string, string> | undefined), ...STARTER_SCRIPTS };
  writes.push({ path: 'package.json', text: `${JSON.stringify(pkg, null, 2)}\n` });
  lines.push(`${existing ? 'updated   ' : 'wrote     '} package.json`);
  files.push({ status: existing ? 'updated' : 'wrote', path: 'package.json' });
  return { ok: true, writes, files, lines };
}

/** Whether a path exists, as a file or as anything else: a folder at the path of a file is there too. */
const exists = (path: string): Promise<boolean> =>
  stat(path).then(
    () => true,
    () => false,
  );
const isFolder = (path: string): Promise<boolean> =>
  stat(path).then(
    (s) => s.isDirectory(),
    () => true,
  );

/** Gathers what is in the folder, plans, and writes the plan. */
export async function initProject(options: {
  readonly cwd: string;
  readonly namespace: string;
  readonly domain: string;
}): Promise<{ ok: true; files: readonly InitFile[]; lines: readonly string[] } | InitRefusal> {
  // A path of the starter can name the domain, such as {{domain}}.manifest.yaml.
  const named = [...starterFiles()].map(([path, text]) => [path.split('{{domain}}').join(options.domain), text] as const);
  const templates = new Map(named.toSorted(([a], [b]) => a.localeCompare(b, 'en')));
  const at = (path: string): string => join(options.cwd, ...path.split('/'));
  const present = new Set<string>();
  for (const file of templates.keys()) if (await exists(at(file))) present.add(file);
  // Each folder of each path of the starter, up to the folder of the project: one that is a file blocks it.
  const notFolders = new Set<string>();
  for (const file of templates.keys()) {
    for (let folder = file.split('/').slice(0, -1); folder.length > 0; folder = folder.slice(0, -1)) {
      if (!(await isFolder(at(folder.join('/'))))) notFolders.add(folder.join('/'));
    }
  }
  const packageJson = await readFile(at('package.json'), 'utf8').catch(() => undefined);
  const plan = planInit({
    templates,
    present,
    notFolders,
    ...(packageJson !== undefined ? { packageJson } : {}),
    folder: basename(options.cwd),
    namespace: options.namespace,
    domain: options.domain,
  });
  if (!plan.ok) return plan;
  // Each file in one step. If a write still fails, the files that init wrote go, so that it wrote none.
  const written: string[] = [];
  try {
    for (const write of plan.writes) {
      await mkdir(dirname(at(write.path)), { recursive: true });
      const had = present.has(write.path) || (write.path === 'package.json' && packageJson !== undefined);
      await writeAtomic({ writeFile, rename, rm: (path) => rm(path, { force: true }) }, at(write.path), write.text);
      if (!had) written.push(at(write.path));
    }
  } catch (error) {
    for (const path of written) await rm(path, { force: true });
    throw error;
  }
  return { ok: true, files: plan.files, lines: plan.lines };
}
