/**
 * The project of a command: the config, the paths of each domain, and the manifest of each domain, compiled.
 */
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { sharedValues, type Shared } from './shared.js';
import { compileManifest, generate, manifestFileName, type Compiled } from './compile.js';
import { CONFIG_FILE, loadConfig } from './config.js';
import { UsageError } from './options.js';
import { display, showDiagnostics, unreadable, type CliIo, type Report } from './report.js';
import { domainUrn } from './urn.js';
import { resolveProject, type DomainProject, type Project, type ProjectConfig } from './project-paths.js';
export type { Project } from './project-paths.js';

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

export async function project(io: CliIo, report: Report, values: Record<string, string | undefined>): Promise<Project | undefined> {
  const configPath = values['config'] !== undefined ? resolve(io.cwd, values['config']) : join(io.cwd, CONFIG_FILE);
  // With no config, one domain at the default paths: enough for compile and test, which need no shell.
  let config: ProjectConfig = {};
  if (values['config'] !== undefined || existsSync(configPath)) {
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
  const resolved = resolveProject(config, values, { cwd: io.cwd, configPath, same: samePath, show: (path) => display(io, path), manifestsIn });
  if ('usage' in resolved) throw new UsageError(resolved.usage);
  if ('problems' in resolved) {
    for (const message of resolved.problems) report.problem({ code: 'config-invalid', severity: 'error', file: display(io, configPath), message });
    return undefined;
  }
  return resolved.project;
}

export interface CompiledDomain {
  readonly domain: DomainProject;
  readonly urn: string;
  readonly compiled: Compiled & { model: NonNullable<Compiled['model']> };
  readonly files: ReturnType<typeof generate>;
  readonly text: string;
}

/** The `*.manifest.yaml` files of a folder; none when it cannot be read. */
function manifestsIn(dir: string): string[] {
  try {
    return readdirSync(dir).filter((name) => name.endsWith('.manifest.yaml') && statSync(join(dir, name)).isFile());
  } catch {
    return [];
  }
}

/** Reads and compiles the manifest of a domain; shows its diagnostics. Undefined when it cannot be read or has an error. */
function compileDomain(
  io: CliIo,
  report: Report,
  d: DomainProject,
  { p, shared }: { readonly p: Project; readonly shared: Shared },
): CompiledDomain | undefined {
  if (d.manifestProblem !== undefined) {
    report.problem({ code: 'manifest-unreadable', severity: 'error', file: display(io, d.manifestPath), message: d.manifestProblem });
    return undefined;
  }
  let text: string;
  try {
    text = readFileSync(d.manifestPath, 'utf8');
  } catch (error) {
    report.problem({ code: 'manifest-unreadable', severity: 'error', file: display(io, d.manifestPath), message: unreadable('manifest', error) });
    return undefined;
  }
  const compiled = compileManifest(text, { shared });
  showDiagnostics(report, display(io, d.manifestPath), text, compiled.diagnostics, compiled.header ? domainUrn(compiled.header) : undefined);
  if (!compiled.model) return undefined;
  // The file is named for its domain, so that a reader and a tool find a domain by its name.
  const expected = manifestFileName(compiled.model.header.domain);
  if (basename(d.manifestPath) !== expected) {
    report.problem({
      code: 'manifest-name',
      severity: 'error',
      file: display(io, d.manifestPath),
      message: `the manifest of the domain ${compiled.model.header.domain} must be named ${expected}, not ${basename(d.manifestPath)}`,
      domain: domainUrn(compiled.model.header),
    });
    return undefined;
  }
  // The header names the manifest relative to the config, so that it does not depend on the working directory.
  const source = relative(p.base, d.manifestPath).split('\\').join('/');
  const model = compiled as Compiled & { model: NonNullable<Compiled['model']> };
  const files = generate(model, source);
  return { domain: d, urn: domainUrn(compiled.model.header), compiled: model, files, text };
}

/** The values of every domain of the config, by URN, for a value with from. */
function sharedOf(p: Project): Shared {
  const texts: string[] = [];
  for (const d of p.domains) {
    if (d.manifestProblem !== undefined) continue;
    try {
      texts.push(readFileSync(d.manifestPath, 'utf8'));
    } catch {
      // compileDomain reports a manifest that cannot be read.
    }
  }
  return sharedValues(texts);
}

/** Compiles each domain. Undefined when one of them has an error, or when two have one URN. */
export function compileProject(io: CliIo, report: Report, p: Project): CompiledDomain[] | undefined {
  const shared = sharedOf(p);
  const results = p.domains.map((d) => compileDomain(io, report, d, { p, shared }));
  if (results.some((r) => r === undefined)) return undefined;
  const compiled = results as CompiledDomain[];
  const seen = new Set<string>();
  let clash = false;
  for (const c of compiled) {
    if (seen.has(c.urn)) {
      report.problem({
        code: 'config-invalid',
        severity: 'error',
        file: display(io, p.configPath),
        message: `two domains have the URN ${c.urn}; give each a namespace and a domain of its own`,
      });
      clash = true;
    }
    seen.add(c.urn);
  }
  return clash ? undefined : compiled;
}

/** Why a project stopped before its gates or its files, from the codes of its problems: for the verdict line. */
export function stopped(report: Report, stage: 'config' | 'manifest'): string {
  const unreadable = report.problems.some((x) => x.code === `${stage}-unreadable`);
  if (stage === 'config') return unreadable ? 'the config cannot be read' : 'the config is not valid';
  return unreadable ? 'the manifest cannot be read' : 'the manifest does not compile';
}
