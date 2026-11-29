/**
 * The paths of a project, from its config and the flags of the command line: a pure decision, which reads
 * no file. A path of the config is relative to the config; a path of a flag to the working directory.
 */
import { dirname, resolve } from 'node:path';
import type { UrnForgeConfig } from './config.js';

/** One domain of a project, with its paths resolved. */
export interface DomainProject {
  readonly manifestPath: string;
  readonly outDir: string;
  readonly corePath: string;
  readonly featuresPath: string;
}

export interface Project {
  readonly configPath: string;
  readonly base: string;
  readonly tsconfigPath: string;
  readonly shell: readonly string[];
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
}

/** The project; or a usage error, for a flag of one domain with several; or the clashes of two domains. */
export type ResolvedProject =
  | { readonly ok: true; readonly project: Project }
  | { readonly ok: false; readonly usage: string }
  | { readonly ok: false; readonly problems: readonly string[] };

export function resolveProject(config: UrnForgeConfig, flags: ProjectFlags, at: ProjectPlace): ResolvedProject {
  const domains = config.domains ?? [{}];
  const given = DOMAIN_FLAGS.filter((flag) => flags[flag] !== undefined);
  if (given.length > 0 && domains.length > 1) {
    return { ok: false, usage: `--${given[0]} names the path of one domain, and the config has ${domains.length} domains: change the config` };
  }
  const base = dirname(at.configPath);
  const path = (flag: string | undefined, option: string | undefined, fallback: string): string =>
    flag !== undefined ? resolve(at.cwd, flag) : resolve(base, option ?? fallback);
  const resolved: DomainProject[] = domains.map((d) => ({
    manifestPath: path(flags.manifest, d.manifest, 'domain.manifest.yaml'),
    outDir: path(flags.out, d.out, 'src/generated'),
    corePath: path(flags.core, d.core, 'src/core.ts'),
    featuresPath: path(flags.features, d.features, 'features'),
  }));
  // Two domains must not share a manifest, a folder of generated files or a folder of scenarios.
  const clashes: [keyof DomainProject, string][] = [
    ['manifestPath', 'read the manifest'],
    ['outDir', 'write to'],
    ['featuresPath', 'read the scenarios of'],
  ];
  const problems: string[] = [];
  for (const [key, what] of clashes) {
    const seen = new Set<string>();
    for (const d of resolved) {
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
      shell: (config.shell ?? []).map((s) => resolve(base, s)),
      domains: resolved,
    },
  };
}
