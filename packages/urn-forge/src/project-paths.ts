/**
 * The paths of a project, from its config and the flags of the command line: a pure decision, which reads
 * no file. A path of the config is relative to the config; a path of a flag to the working directory.
 */
import { dirname, resolve } from 'node:path';
import type { DomainConfig, UrnForgeConfig } from './config.js';

/** One domain of a project, with its paths resolved. */
export interface DomainProject {
  readonly manifestPath: string;
  /** Why no manifest is found, when neither a flag nor the config names one: none or several `*.manifest.yaml`. */
  readonly manifestProblem?: string;
  readonly outDir: string;
  readonly corePath: string;
  readonly featuresPath: string;
  /** The files and the folders of the shell; undefined with no config, which declares no shell. */
  readonly shellPaths?: readonly string[];
}

export interface Project {
  readonly configPath: string;
  readonly base: string;
  readonly tsconfigPath: string;
  readonly domains: readonly DomainProject[];
}

/** The flags that name the paths of one domain. */
const DOMAIN_FLAGS = ['manifest', 'out', 'core', 'features'] as const;

export type ProjectFlags = Partial<Record<(typeof DOMAIN_FLAGS)[number] | 'tsconfig', string>>;

export interface ProjectPlace {
  readonly cwd: string;
  readonly configPath: string;
  /** The key of a path, so that two names of one file or folder are equal. */
  readonly same: (path: string) => string;
  /** A path as the output shows it. */
  readonly show: (path: string) => string;
  /** The names of the `*.manifest.yaml` files of a folder. */
  readonly manifestsIn: (dir: string) => readonly string[];
}

/**
 * The manifest of a domain whose flag and config name none: the one `*.manifest.yaml` of the folder, or
 * the problem of a folder with none or several.
 */
function defaultManifest(base: string, at: ProjectPlace): Pick<DomainProject, 'manifestPath' | 'manifestProblem'> {
  const found = [...at.manifestsIn(base)].sort((a, b) => a.localeCompare(b, 'en'));
  const [only] = found;
  if (found.length === 1 && only !== undefined) return { manifestPath: resolve(base, only) };
  const fix = 'give --manifest, or manifest in the config';
  const manifestProblem =
    found.length === 0 ? `no *.manifest.yaml is in ${at.show(base)}; ${fix}` : `${at.show(base)} has ${found.length} manifests, ${found.join(', ')}; ${fix}`;
  return { manifestPath: base, manifestProblem };
}

/** The project; or a usage error, for a flag of one domain with several; or the clashes of two domains. */
export type ResolvedProject =
  | { readonly ok: true; readonly project: Project }
  | { readonly ok: false; readonly usage: string }
  | { readonly ok: false; readonly problems: readonly string[] };

/** A config, or the empty one of a project with no config: its domains, if any, have no shell. */
export type ProjectConfig = UrnForgeConfig | { readonly tsconfig?: undefined; readonly domains?: undefined };

export function resolveProject(config: ProjectConfig, flags: ProjectFlags, at: ProjectPlace): ResolvedProject {
  // With no config (an empty one), one domain at the default paths, with no declared shell.
  const domains: readonly Partial<DomainConfig>[] = config.domains ?? [{}];
  const given = DOMAIN_FLAGS.filter((flag) => flags[flag] !== undefined);
  if (given.length > 0 && domains.length > 1) {
    return { ok: false, usage: `--${given[0]} names the path of one domain, and the config has ${domains.length} domains: change the config` };
  }
  const base = dirname(at.configPath);
  const path = (flag: string | undefined, option: string | undefined, fallback: string): string =>
    flag !== undefined ? resolve(at.cwd, flag) : resolve(base, option ?? fallback);
  const resolved: DomainProject[] = domains.map((d) => ({
    ...(flags.manifest === undefined && d.manifest === undefined ? defaultManifest(base, at) : { manifestPath: path(flags.manifest, d.manifest, '') }),
    outDir: path(flags.out, d.out, 'src/generated'),
    corePath: path(flags.core, d.core, 'src/core.ts'),
    featuresPath: path(flags.features, d.features, 'features'),
    ...(d.shell ? { shellPaths: d.shell.map((p) => resolve(base, p)) } : {}),
  }));
  // Two domains must not share a manifest, a folder of generated files or a folder of scenarios.
  const clashes: ['manifestPath' | 'outDir' | 'featuresPath', string][] = [
    ['manifestPath', 'read the manifest'],
    ['outDir', 'write to'],
    ['featuresPath', 'read the scenarios of'],
  ];
  const problems: string[] = [];
  for (const [key, what] of clashes) {
    const seen = new Set<string>();
    // A domain whose manifest is not found has its problem; its folder is no manifest of a clash.
    for (const d of resolved.filter((r) => key !== 'manifestPath' || r.manifestProblem === undefined)) {
      const value = d[key];
      if (seen.has(at.same(value))) problems.push(`two domains ${what} ${at.show(value)}; give each domain its own`);
      seen.add(at.same(value));
    }
  }
  if (problems.length > 0) return { ok: false, problems };
  return {
    ok: true,
    project: {
      configPath: at.configPath,
      base,
      tsconfigPath: path(flags.tsconfig, config.tsconfig, 'tsconfig.json'),
      domains: resolved,
    },
  };
}
