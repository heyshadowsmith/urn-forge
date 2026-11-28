/**
 * The project of a command: the config, the paths of each domain, and the manifest of each domain, compiled.
 */
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { compileManifest, generate, type Compiled } from './compile.js';
import { CONFIG_FILE, loadConfig, type UrnForgeConfig } from './config.js';
import { UsageError } from './options.js';
import { display, showDiagnostics, unreadable, type CliIo, type Report } from './report.js';
import { domainUrn } from './urn.js';

/**
 * The key of a path, so that two names of one file or folder are equal: its real path through each
 * symlink (for a path that does not exist yet, the real path of the nearest folder that exists, and the
 * rest), in lower case where the file system ignores case, as on macOS and Windows.
 */
function samePath(path: string): string {
  let existing = path;
  const rest: string[] = [];
  while (!existsSync(existing) && dirname(existing) !== existing) {
    rest.unshift(basename(existing));
    existing = dirname(existing);
  }
  const real = join(realpathSync.native(existing), ...rest);
  return process.platform === 'darwin' || process.platform === 'win32' ? real.toLowerCase() : real;
}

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

export async function project(io: CliIo, report: Report, values: Record<string, string | undefined>): Promise<Project | undefined> {
  const configPath = values['config'] ? resolve(io.cwd, values['config']) : join(io.cwd, CONFIG_FILE);
  let config: UrnForgeConfig = {};
  if (values['config'] || existsSync(configPath)) {
    try {
      readFileSync(configPath);
    } catch (error) {
      report.problem({ code: 'config-unreadable', severity: 'error', file: display(io, configPath), message: unreadable('config', error) });
      return undefined;
    }
    const loaded = await loadConfig(configPath);
    if (!loaded.ok) {
      for (const problem of loaded.problems) report.problem({ code: 'config-invalid', severity: 'error', file: display(io, configPath), message: problem });
      return undefined;
    }
    config = loaded.config;
  }
  const domains = config.domains ?? [{}];
  const flags = DOMAIN_FLAGS.filter((flag) => values[flag] !== undefined);
  if (flags.length > 0 && domains.length > 1) {
    throw new UsageError(`--${flags[0]} names the path of one domain, and the config has ${domains.length} domains: change the config`);
  }
  // A path of the config is relative to the config; a path of a flag to the working directory.
  const base = dirname(configPath);
  const path = (flag: string | undefined, option: string | undefined, fallback: string): string =>
    flag !== undefined ? resolve(io.cwd, flag) : resolve(base, option ?? fallback);
  const resolved: DomainProject[] = domains.map((d) => ({
    manifestPath: path(values['manifest'], d.manifest, 'domain.manifest.yaml'),
    outDir: path(values['out'], d.out, 'src/generated'),
    corePath: path(values['core'], d.core, 'src/core.ts'),
    featuresPath: path(values['features'], d.features, 'features'),
  }));
  // Two domains must not share a manifest, a folder of generated files or a folder of scenarios.
  const clashes: [keyof DomainProject, string][] = [
    ['manifestPath', 'read the manifest'],
    ['outDir', 'write to'],
    ['featuresPath', 'read the scenarios of'],
  ];
  let clash = false;
  for (const [key, what] of clashes) {
    const seen = new Set<string>();
    for (const d of resolved) {
      const value = d[key] as string;
      if (seen.has(samePath(value))) {
        report.problem({ code: 'config-invalid', severity: 'error', file: display(io, configPath), message: `two domains ${what} ${display(io, value)}; give each domain its own` });
        clash = true;
      }
      seen.add(samePath(value));
    }
  }
  if (clash) return undefined;
  return {
    configPath,
    base,
    tsconfigPath: path(values['tsconfig'], config.tsconfig, 'tsconfig.json'),
    shell: (config.shell ?? []).map((s) => resolve(base, s)),
    domains: resolved,
  };
}

export interface CompiledDomain {
  readonly domain: DomainProject;
  readonly urn: string;
  readonly compiled: Compiled & { model: NonNullable<Compiled['model']> };
  readonly files: ReturnType<typeof generate>;
  readonly text: string;
}

/** Reads and compiles the manifest of a domain; shows its diagnostics. Undefined when it cannot be read or has an error. */
function compileDomain(io: CliIo, report: Report, p: Project, d: DomainProject): CompiledDomain | undefined {
  let text: string;
  try {
    text = readFileSync(d.manifestPath, 'utf8');
  } catch (error) {
    report.problem({ code: 'manifest-unreadable', severity: 'error', file: display(io, d.manifestPath), message: unreadable('manifest', error) });
    return undefined;
  }
  const compiled = compileManifest(text);
  showDiagnostics(report, display(io, d.manifestPath), text, compiled.diagnostics, compiled.model ? domainUrn(compiled.model.header) : undefined);
  if (!compiled.model) return undefined;
  // The header names the manifest relative to the config, so that it does not depend on the working directory.
  const source = relative(p.base, d.manifestPath).split('\\').join('/');
  const model = compiled as Compiled & { model: NonNullable<Compiled['model']> };
  const files = generate(model, source);
  return { domain: d, urn: domainUrn(compiled.model.header), compiled: model, files, text };
}

/** Compiles each domain. Undefined when one of them has an error, or when two have one URN. */
export function compileProject(io: CliIo, report: Report, p: Project): CompiledDomain[] | undefined {
  const results = p.domains.map((d) => compileDomain(io, report, p, d));
  if (results.some((r) => r === undefined)) return undefined;
  const compiled = results as CompiledDomain[];
  const seen = new Set<string>();
  let clash = false;
  for (const c of compiled) {
    if (seen.has(c.urn)) {
      report.problem({ code: 'config-invalid', severity: 'error', file: display(io, p.configPath), message: `two domains have the URN ${c.urn}; give each a namespace and a domain of its own` });
      clash = true;
    }
    seen.add(c.urn);
  }
  return clash ? undefined : compiled;
}
