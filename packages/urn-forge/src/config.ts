/**
 * `urn-forge.config.ts`: the paths of a project, and its options.
 *
 *   import { defineConfig } from 'urn-forge/config';
 *   export default defineConfig({ domains: [{ shell: ['src/routes'] }] });
 *   export default defineConfig({ domains: [{ manifest: 'billing/billing.manifest.yaml', out: 'billing/generated', shell: [], … }] });
 *
 * Paths are relative to the config file. Flags on the command line override the config.
 */
import { pathToFileURL } from 'node:url';

/** One domain of a project: its manifest, its generated files, its core and its scenarios. */
export interface DomainConfig {
  /** The manifest, `<domain>.manifest.yaml`. Default: the one `*.manifest.yaml` of the folder of the config. */
  readonly manifest?: string;
  /** The directory of the generated files. Default: `src/generated`. */
  readonly out?: string;
  /** verify: the core, which exports `… satisfies DomainCore`. Default: `src/core.ts`. */
  readonly core?: string;
  /** verify: the directory of the `.feature` files. Default: `features`. */
  readonly features?: string;
  /**
   * verify: the files and the folders that can call the core, through `runOperation`. Gate 2 checks each of
   * them, and fails each other file that imports the core. An empty list for a domain that no file calls.
   */
  readonly shell: readonly string[];
}

export interface UrnForgeConfig {
  /** verify: the tsconfig of gate 1, for each domain. Default: `tsconfig.json`. */
  readonly tsconfig?: string;
  /** The domains of the project, each with its shell. */
  readonly domains: readonly DomainConfig[];
}

/** Types a config. It returns the config unchanged. */
export function defineConfig(config: UrnForgeConfig): UrnForgeConfig {
  return config;
}

export const CONFIG_FILE = 'urn-forge.config.ts';

const KEYS = ['tsconfig', 'domains'];
const DOMAIN_KEYS = ['manifest', 'out', 'core', 'features', 'shell'];

/** Options that urn-forge no longer has, or that moved, with what to do. */
const REMOVED: Readonly<Record<string, string>> = {
  coverage: 'config.coverage is removed: a gap in the scenarios is always an error; remove the option',
  ...Object.fromEntries(DOMAIN_KEYS.map((key) => [key, `config.${key} moved into domains: write domains: [{ ${key}: … }]`])),
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const isText = (value: unknown): boolean => typeof value === 'string' && value !== '';

/** The problems of a config, as messages. */
export function configProblems(config: unknown): string[] {
  // A plain object only: a Promise, a class instance or a function has no options to read.
  const proto = isRecord(config) ? Object.getPrototypeOf(config) : undefined;
  if (!isRecord(config) || (proto !== Object.prototype && proto !== null)) return ['the config must be a plain object: export default defineConfig({ … })'];
  const problems: string[] = [];
  for (const key of Object.keys(config)) {
    if (REMOVED[key]) problems.push(REMOVED[key]);
    else if (!KEYS.includes(key)) problems.push(`config.${key} is not an option; the options are ${KEYS.join(', ')}`);
  }
  if (config['tsconfig'] !== undefined && !isText(config['tsconfig'])) problems.push('config.tsconfig must be a path');
  const domains = config['domains'];
  if (domains === undefined) problems.push('config.domains is necessary: list each domain with its shell, for example domains: [{ shell: [] }]');
  else if (!Array.isArray(domains) || domains.length === 0) problems.push('config.domains must be a list of one or more domains');
  else domains.forEach((domain, i) => problems.push(...domainProblems(domain, `config.domains[${i}]`)));
  return problems;
}

/** The problems of one domain of a config. */
function domainProblems(domain: unknown, at: string): string[] {
  if (!isRecord(domain)) return [`${at} must be an object: { manifest, out, core, features, shell }`];
  const problems: string[] = [];
  for (const key of Object.keys(domain))
    if (!DOMAIN_KEYS.includes(key)) problems.push(`${at}.${key} is not an option; the options are ${DOMAIN_KEYS.join(', ')}`);
  for (const key of ['manifest', 'out', 'core', 'features'])
    if (domain[key] !== undefined && !isText(domain[key])) problems.push(`${at}.${key} must be a path`);
  const shell = domain['shell'];
  if (shell === undefined) problems.push(`${at}.shell is necessary: the files and the folders that call the core, or [] when no file calls it`);
  else if (!Array.isArray(shell) || !shell.every(isText)) problems.push(`${at}.shell must be a list of paths`);
  return problems;
}

/** Imports a config module (TypeScript, through tsx) and checks its default export. */
export async function loadConfig(
  path: string,
): Promise<{ readonly ok: true; readonly config: UrnForgeConfig } | { readonly ok: false; readonly problems: readonly string[] }> {
  let module: { default?: unknown };
  try {
    module = (await import(pathToFileURL(path).href)) as { default?: unknown };
  } catch (error) {
    return { ok: false, problems: [`cannot load the config: ${(error as Error).message}`] };
  }
  if (module.default === undefined) return { ok: false, problems: ['the config must export default the config'] };
  const problems = configProblems(module.default);
  return problems.length > 0 ? { ok: false, problems } : { ok: true, config: module.default as UrnForgeConfig };
}
