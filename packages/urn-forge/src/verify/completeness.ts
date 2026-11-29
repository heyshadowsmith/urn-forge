/**
 * Gate 1: the core is complete. tsc type-checks the core with the project's tsconfig, and the core
 * exports a value that `satisfies DomainCore` of the generated file. A missing or wrongly typed
 * function of an operation is then a type error. Without the second check, deleting `satisfies`
 * would switch the gate off.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import { sweepSync, writeAtomicSync } from '../atomic.js';
import { dirname, join, resolve } from 'node:path';
import type * as TS from 'typescript';
import { ts } from '../ts.js';
import { VERSION } from '../version.js';
import { gateOutcome, type GateOutcome, type GateProblem } from './types.js';

export interface CoreOptions {
  readonly corePath: string;
  readonly generatedPath: string;
  readonly tsconfigPath: string;
  /** A path as the output shows it. */
  readonly show: (path: string) => string;
  /** The folder of the cache of gate 1, when the project may have one: node_modules/.cache/urn-forge. */
  readonly cacheDir?: string;
  /**
   * The files that the programs of one run parsed, by name: the domains of a run share one tsconfig, so the
   * second domain parses again none of the libraries and types that the first one read.
   */
  readonly sourceFiles?: SourceFiles;
}

/** Parsed files, shared by the programs of one run that have the same compiler options. */
export type SourceFiles = Map<string, TS.SourceFile>;

/** A host that gives a file parsed before from the shared files, and adds each file that it parses. */
function sharing(host: TS.CompilerHost, files: SourceFiles | undefined): TS.CompilerHost {
  if (files === undefined) return host;
  const parse = host.getSourceFile.bind(host);
  host.getSourceFile = (name, version, onError, shouldCreate) => {
    const key = `${name}\0${typeof version === 'object' ? `${version.languageVersion}/${version.impliedNodeFormat}` : version}`;
    let file = files.get(key);
    if (file === undefined) {
      file = parse(name, version, onError, shouldCreate);
      if (file) files.set(key, file);
    }
    return file;
  };
  return host;
}

/** The program of the core, and its diagnostics: from the cache of earlier runs, when there is one. */
export interface CoreProgram {
  readonly program: TS.Program;
  /** The diagnostics of the program, as getPreEmitDiagnostics gives them; it writes the cache, when there is one. */
  readonly diagnostics: () => readonly TS.Diagnostic[];
}

/**
 * The cache file of one tsconfig and one core. Its name holds the versions of urn-forge and of TypeScript,
 * so that a new version of either starts a new cache.
 */
function cacheFile(options: CoreOptions): string | undefined {
  if (options.cacheDir === undefined) return undefined;
  const key = createHash('sha256')
    .update([resolve(options.tsconfigPath), resolve(options.corePath), VERSION, ts.version].join('\n'))
    .digest('hex');
  return join(options.cacheDir, `${key.slice(0, 16)}.tsbuildinfo`);
}

/** Writes the cache through a temporary file and a rename. A cache that cannot be written is no problem. */
function writeCache(path: string, text: string): void {
  try {
    mkdirSync(dirname(path), { recursive: true });
    writeAtomicSync(path, text);
    sweepSync(dirname(path));
  } catch {
    // The cache only makes verify faster: the next run checks the whole program again.
  }
}

/** The program of the core, with the project's tsconfig, or the error of the tsconfig. */
export function coreProgram(options: CoreOptions): CoreProgram | string {
  const config = ts.readConfigFile(options.tsconfigPath, ts.sys.readFile);
  // The message names the tsconfig as the output shows each path, not by its absolute path.
  if (config.error) return ts.flattenDiagnosticMessageText(config.error.messageText, '\n').split(options.tsconfigPath).join(options.show(options.tsconfigPath));
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, dirname(options.tsconfigPath));
  const compilerOptions = { ...parsed.options, noEmit: true };
  const file = cacheFile(options);
  if (file !== undefined) {
    // A cache file that TypeScript cannot read is removed, and the program is checked as if there were none.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return incremental(options.corePath, { ...compilerOptions, incremental: true, tsBuildInfoFile: file }, options.sourceFiles);
      } catch {
        rmSync(file, { force: true });
      }
    }
  }
  const program = ts.createProgram({
    rootNames: [options.corePath],
    options: compilerOptions,
    host: sharing(ts.createCompilerHost(compilerOptions), options.sourceFiles),
  });
  return { program, diagnostics: () => ts.getPreEmitDiagnostics(program) };
}

/** The program through TypeScript's incremental builder, which checks again only what changed since the cache. */
function incremental(corePath: string, options: TS.CompilerOptions, files: SourceFiles | undefined): CoreProgram {
  const host = sharing(ts.createIncrementalCompilerHost(options), files);
  const builder = ts.createIncrementalProgram({ rootNames: [corePath], options, host });
  return {
    program: builder.getProgram(),
    diagnostics: () => {
      // The diagnostics of getPreEmitDiagnostics, in its order.
      const all = [
        ...builder.getConfigFileParsingDiagnostics(),
        ...builder.getOptionsDiagnostics(),
        ...builder.getSyntacticDiagnostics(),
        ...builder.getGlobalDiagnostics(),
        ...builder.getSemanticDiagnostics(),
        ...(options.declaration || options.composite ? builder.getDeclarationDiagnostics() : []),
      ];
      // With noEmit, emit writes only the cache.
      builder.emit(undefined, (path, text) => writeCache(path, text));
      return ts.sortAndDeduplicateDiagnostics(all);
    },
  };
}

function unwrap(expression: TS.Expression): TS.Expression {
  let current = expression;
  while (ts.isParenthesizedExpression(current) || ts.isAsExpression(current)) current = current.expression;
  return current;
}

/** The exported names of the core whose value `satisfies DomainCore` of the generated file. */
function satisfyingExports(source: TS.SourceFile, checker: TS.TypeChecker, generatedPath: string): string[] {
  const satisfies = (expression: TS.Expression | undefined): boolean => {
    if (!expression) return false;
    const inner = unwrap(expression);
    if (!ts.isSatisfiesExpression(inner) || !ts.isTypeReferenceNode(inner.type)) return false;
    let symbol = checker.getSymbolAtLocation(inner.type.typeName);
    if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
    return symbol?.name === 'DomainCore' && (symbol.declarations ?? []).some((d) => resolve(d.getSourceFile().fileName) === resolve(generatedPath));
  };
  const found: string[] = [];
  const satisfying = new Set<string>();
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    const exported = ts.getModifiers(statement)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name) || !satisfies(declaration.initializer)) continue;
      satisfying.add(declaration.name.text);
      if (exported) found.push(declaration.name.text);
    }
  }
  for (const statement of source.statements) {
    if (ts.isExportDeclaration(statement) && !statement.moduleSpecifier && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
      for (const element of statement.exportClause.elements) if (satisfying.has((element.propertyName ?? element.name).text)) found.push(element.name.text);
    } else if (ts.isExportAssignment(statement) && !statement.isExportEquals) {
      const inner = unwrap(statement.expression);
      if (satisfies(statement.expression) || (ts.isIdentifier(inner) && satisfying.has(inner.text))) found.push('default');
    }
  }
  return found;
}

export function completenessGate(options: CoreOptions, core: CoreProgram | string): GateOutcome {
  if (typeof core === 'string') {
    return gateOutcome(1, 'the tsconfig cannot be read', [
      { code: 'tsconfig-unreadable', severity: 'error', file: options.show(options.tsconfigPath), message: core },
    ]);
  }
  const { program } = core;
  const source = program.getSourceFile(options.corePath);
  if (!source)
    return gateOutcome(1, 'no core', [
      { code: 'core-not-found', severity: 'error', file: options.show(options.corePath), message: 'the core file does not exist' },
    ]);
  const problems: GateProblem[] = core
    .diagnostics()
    .filter((d) => d.category === ts.DiagnosticCategory.Error)
    .map((d) => {
      const message = `TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, '\n')}`;
      if (!d.file) return { code: 'type-error', severity: 'error' as const, file: options.show(options.tsconfigPath), message };
      return {
        code: 'type-error',
        severity: 'error' as const,
        file: options.show(d.file.fileName),
        line: d.file.getLineAndCharacterOfPosition(d.start ?? 0).line + 1,
        message,
      };
    });
  const exported = satisfyingExports(source, program.getTypeChecker(), options.generatedPath);
  if (exported.length === 0) {
    problems.push({
      code: 'core-not-satisfying',
      severity: 'error',
      file: options.show(options.corePath),
      message: 'the core exports no value that satisfies DomainCore of the generated file: export const core = { … } satisfies DomainCore',
    });
  }
  const errors = problems.length;
  return gateOutcome(
    1,
    `tsc: ${errors} error(s) over ${options.show(options.corePath)}${exported.length > 0 ? `; ${exported.join(', ')} satisfies DomainCore` : ''}`,
    problems,
  );
}
