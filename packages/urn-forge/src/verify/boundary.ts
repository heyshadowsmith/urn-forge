/**
 * Gate 2: the boundary. The shell runs the core only through the harness, which checks each input
 * and each answer. Each domain declares its shell: the files and the folders of `shell` in the config.
 * The gate checks the code against the declaration, in the two directions:
 *
 * - `outside-shell`: a file of the tsconfig imports the core or the generated file, or a file that exports
 *   one of them again, and is not in the shell. A file that imports neither cannot call the core.
 * - `missing-input`: a shell path does not exist, or has no TypeScript file, so it would check nothing.
 *
 * And over the core files (the core and the files it imports from its own directory) and the shell files,
 * also a shell file that the tsconfig does not include:
 *
 * - `direct-call`: a shell file reads a function of the core (`core.seat_booking`), which skips the
 *   harness. Passing `core` to runOperation is the boundary.
 * - `suppressed-check`: `@ts-ignore`, `@ts-expect-error` or `@ts-nocheck`, which can hide a broken contract.
 */
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import type * as TS from 'typescript';
import { filesUnder } from '../files.js';
import { ts } from '../ts.js';
import { gateOutcome, type GateOutcome, type GateProblem } from './types.js';

const SOURCE = /\.(?:ts|tsx|mts|cts)$/u;

/** The real path of a file, or its resolved path when it does not exist. */
const real = (path: string): string => (existsSync(path) ? realpathSync.native(path) : resolve(path));

/** The source files under a shell path, by their real paths. */
function sourcesUnder(path: string): string[] {
  return filesUnder(path, (name) => SOURCE.test(name) && !name.endsWith('.d.ts')).map(real);
}

/** One import of a file: the real path that it resolves to, and the line of the import. */
interface Import {
  readonly target: string;
  readonly line: number;
}

/** The imports of a file, read with the pre-parser of TypeScript and resolved as the compiler resolves them. */
function importsOf(file: string, text: string, options: TS.CompilerOptions): Import[] {
  return ts.preProcessFile(text, true, true).importedFiles.flatMap((imported) => {
    const found = ts.resolveModuleName(imported.fileName, file, options, ts.sys).resolvedModule?.resolvedFileName;
    return found === undefined ? [] : [{ target: real(found), line: text.slice(0, imported.pos).split('\n').length }];
  });
}

/**
 * Whether a file exports again a module of `targets`: `export … from` one of them, or an export of a name
 * that it imports from one of them (`export { core }`, `export default core`, `export const c = core`). An
 * export of types only is not: a type cannot call the core.
 */
function exportsAgain(file: string, text: string, options: TS.CompilerOptions, targets: ReadonlySet<string>): boolean {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false);
  const isTarget = (specifier: TS.Expression | undefined): boolean => {
    if (!specifier || !ts.isStringLiteral(specifier)) return false;
    const found = ts.resolveModuleName(specifier.text, file, options, ts.sys).resolvedModule?.resolvedFileName;
    return found !== undefined && targets.has(real(found));
  };
  const imported = new Set<string>();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !isTarget(statement.moduleSpecifier)) continue;
    const clause = statement.importClause;
    if (clause?.name) imported.add(clause.name.text);
    const bindings = clause?.namedBindings;
    if (bindings && ts.isNamespaceImport(bindings)) imported.add(bindings.name.text);
    if (bindings && ts.isNamedImports(bindings)) for (const element of bindings.elements) imported.add(element.name.text);
  }
  const names = (expression: TS.Expression | undefined): boolean => expression !== undefined && ts.isIdentifier(expression) && imported.has(expression.text);
  return source.statements.some((statement) => {
    // A type cannot call the core: export type is not a door.
    if (ts.isExportDeclaration(statement) && !statement.isTypeOnly) {
      const clause = statement.exportClause;
      const values = clause !== undefined && ts.isNamedExports(clause) ? clause.elements.filter((e) => !e.isTypeOnly) : undefined;
      if (values?.length === 0) return false;
      if (statement.moduleSpecifier) return isTarget(statement.moduleSpecifier);
      return values?.some((e) => imported.has((e.propertyName ?? e.name).text)) ?? false;
    }
    if (ts.isExportAssignment(statement)) return names(statement.expression);
    if (ts.isVariableStatement(statement) && statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword))
      return statement.declarationList.declarations.some((d) => names(d.initializer));
    return false;
  });
}

/**
 * The files of the tsconfig that import the core or the generated file (`targets`), each with its first such
 * import. A file that exports one of them again is a target too, until no new one is found.
 */
function importersOf(tsconfigPath: string, options: TS.CompilerOptions, targets: ReadonlySet<string>): Map<string, Import> {
  const config = ts.readConfigFile(tsconfigPath, (file) => ts.sys.readFile(file));
  const files = ts
    .parseJsonConfigFileContent(config.config, ts.sys, dirname(tsconfigPath))
    .fileNames.filter((file) => !file.endsWith('.d.ts') && !file.includes(`${sep}node_modules${sep}`) && !targets.has(real(file)));
  const read = new Map(files.map((file) => [file, readFileSync(file, 'utf8')]));
  const imports = new Map(files.map((file) => [file, importsOf(file, read.get(file) ?? '', options)]));
  const doors = new Set(targets);
  const importers = new Map<string, Import>();
  for (let grew = true; grew;) {
    grew = false;
    for (const file of files) {
      if (importers.has(real(file))) continue;
      const first = imports.get(file)?.find((i) => doors.has(i.target));
      if (!first) continue;
      importers.set(real(file), first);
      if (exportsAgain(file, read.get(file) ?? '', options, doors)) doors.add(real(file));
      grew = true;
    }
  }
  return importers;
}

/**
 * The program of gate 1 with the shell files too. Its host gives each file that gate 1 already parsed,
 * the libraries and the core included, so that only the shell files are parsed again: as the watch mode
 * of TypeScript shares files between two programs.
 */
function withShell(coreProgram: TS.Program, rootNames: readonly string[]): TS.Program {
  const options = coreProgram.getCompilerOptions();
  const base = ts.createCompilerHost(options);
  const host: TS.CompilerHost = {
    ...base,
    getSourceFile: (fileName, languageVersion, onError, shouldCreate) =>
      coreProgram.getSourceFile(fileName) ?? base.getSourceFile(fileName, languageVersion, onError, shouldCreate),
  };
  return ts.createProgram({ rootNames, options, host, oldProgram: coreProgram });
}

export interface BoundaryOptions {
  readonly corePath: string;
  readonly generatedPath: string;
  /** The files and the folders of the shell, as the config declares them. */
  readonly shell: readonly string[];
  readonly tsconfigPath: string;
  readonly show: (path: string) => string;
}

/**
 * The problems of the declaration: a shell path that checks no file, which would pass, and each file that imports
 * the core, or the generated file, and is not in the shell.
 */
function declarationProblems(options: BoundaryOptions, importers: ReadonlyMap<string, Import>, inShell: (file: string) => boolean): GateProblem[] {
  const problems: GateProblem[] = [];
  const missing = (path: string, message: string): void => {
    problems.push({ code: 'missing-input', severity: 'error', file: options.show(path), message });
  };
  for (const path of options.shell) {
    if (!existsSync(path)) missing(path, 'the shell path does not exist, so gate 2 would check no file of it');
    else if (sourcesUnder(path).length === 0) missing(path, 'the shell path has no TypeScript file, so gate 2 would check no file of it');
  }
  for (const [file, { target, line }] of importers) {
    if (inShell(file)) continue;
    problems.push({
      code: 'outside-shell',
      severity: 'error',
      file: options.show(file),
      line,
      message: `${options.show(file)} imports ${options.show(target)}, and is not in the shell of its domain; add it to shell in the config, or remove the import`,
    });
  }
  return problems;
}

export function boundaryGate(options: BoundaryOptions, coreProgram: TS.Program | string): GateOutcome {
  if (typeof coreProgram === 'string') {
    return gateOutcome(2, 'the tsconfig cannot be read', [
      { code: 'tsconfig-unreadable', severity: 'error', file: options.show(options.tsconfigPath), message: coreProgram },
    ]);
  }
  // Each path is compared by its real path: a project reached through a symlink has one file under two names.
  const coreDir = dirname(real(options.corePath)) + sep;
  const generated = real(options.generatedPath);
  // The arguments file is data that the generated file exports again: neither a core file nor a door to the core.
  const args = real(options.generatedPath.replace(/\.generated\.ts$/u, '.arguments.ts'));
  const coreFiles = coreProgram
    .getSourceFiles()
    .map((s) => resolve(s.fileName))
    .filter((f) => real(f).startsWith(coreDir) && real(f) !== generated && real(f) !== args && !f.includes(`${sep}node_modules${sep}`));
  const coreKeys = new Set(coreFiles.map(real));
  const declared = new Set(options.shell.flatMap(sourcesUnder).filter((f) => f !== generated && !coreKeys.has(f)));
  const shellFiles = [...declared];
  const importers = importersOf(options.tsconfigPath, coreProgram.getCompilerOptions(), new Set([real(options.corePath), generated]));
  const problems = declarationProblems(options, importers, (file) => declared.has(file) || coreKeys.has(file));
  const program = shellFiles.length === 0 ? coreProgram : withShell(coreProgram, [...coreFiles, ...shellFiles]);
  const checker = program.getTypeChecker();
  const at = (source: TS.SourceFile, position: number) => ({
    file: options.show(source.fileName),
    line: source.getLineAndCharacterOfPosition(position).line + 1,
  });

  // The exports of the core: a shell that reads a property of one calls the core directly.
  const coreSource = program.getSourceFile(resolve(options.corePath));
  const coreExports = new Set<TS.Symbol>();
  if (coreSource) {
    const moduleSymbol = checker.getSymbolAtLocation(coreSource);
    for (const symbol of moduleSymbol ? checker.getExportsOfModule(moduleSymbol) : [])
      coreExports.add(symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol);
  }

  for (const file of [...coreFiles, ...shellFiles]) {
    const source = program.getSourceFile(file);
    if (!source) continue;
    for (const match of source.text.matchAll(/@ts-(ignore|expect-error|nocheck)\b/g)) {
      problems.push({
        code: 'suppressed-check',
        severity: 'error',
        ...at(source, match.index),
        message: `@ts-${match[1]} can hide a broken contract; fix the type error`,
      });
    }
    if (!shellFiles.includes(file)) continue;
    const isCore = (expression: TS.Expression): boolean => {
      if (!ts.isIdentifier(expression)) return false;
      let symbol = checker.getSymbolAtLocation(expression);
      if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
      return symbol !== undefined && coreExports.has(symbol);
    };
    const visit = (node: TS.Node): void => {
      // const { quote_shipping } = core takes a function of the core out of it, as core.quote_shipping does.
      if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name) && node.initializer && isCore(node.initializer)) {
        problems.push({
          code: 'direct-call',
          severity: 'error',
          ...at(source, node.getStart()),
          message: `${node.getText()} takes a function of the core without the harness; call runOperation(${node.initializer.getText()}, …), which checks the input and the answer`,
        });
      }
      if ((ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) && ts.isIdentifier(node.expression)) {
        let symbol = checker.getSymbolAtLocation(node.expression);
        if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
        if (symbol && coreExports.has(symbol)) {
          problems.push({
            code: 'direct-call',
            severity: 'error',
            ...at(source, node.getStart()),
            message: `${node.getText()} runs the core without the harness; call runOperation(${node.expression.text}, …), which checks the input and the answer`,
          });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  const summaryOf = (count: number): string => `${coreFiles.length} core file(s), ${shellFiles.length} shell file(s): ${count} problem(s)`;
  return { ...gateOutcome(2, summaryOf(problems.length), problems), summaryOf };
}
