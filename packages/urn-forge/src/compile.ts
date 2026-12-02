/**
 * Compiles a manifest: the model, the uses of its rules, and every diagnostic. Then the generated
 * files of a manifest that has no error.
 */
import { createHash } from 'node:crypto';
import { ts } from './ts.js';
import { Diagnostics, type Diagnostic } from './diagnostics.js';
import { checksModule, argumentsFile, generatedFile, type GeneratedFile } from './generate/code.js';
import type { Failure } from './generate/runtime.js';
import { propertyType, readManifest, type ManifestHeader } from './manifest.js';
import { buildModel, type Model } from './model.js';
import type { Shared } from './shared.js';
import { checkRules, standard, standardApplications, type Application } from './rules.js';

export interface Compiled {
  /** The model, when the manifest has no error. */
  readonly model: Model | undefined;
  /** The header, when it is valid: also when the rest of the manifest has an error, for the domain of its problems. */
  readonly header?: ManifestHeader;
  readonly applications: readonly Application[];
  readonly diagnostics: readonly Diagnostic[];
}

type Checks = Readonly<Record<string, (value: unknown, path: string, failures: Failure[]) => boolean>>;

/** The checks of a model, run in the compiler: the same code as the generated file. */
export function checksOf(model: Model, applications: readonly Application[]): Checks {
  const js = ts.transpileModule(checksModule(model, applications), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return (new Function(`return ${js.trim().replace(/;$/, '')}`)() as () => Checks)();
}

let standardChecks: Checks | undefined;

/** A named value breaks no rule of its definition. */
function checkValues(model: Model, applications: readonly Application[], diagnostics: Diagnostics): void {
  const values = Object.values(model.values);
  if (values.length === 0) return;
  const checks = checksOf(model, applications);
  for (const value of values) {
    const failures: Failure[] = [];
    // A shared value is checked in the manifest of its own domain.
    const check = value.from === undefined ? checks[value.type ?? ''] : undefined;
    if (!check || check(value.value, '', failures)) continue;
    for (const failure of failures) {
      diagnostics.error(
        'rule-argument',
        [...value.path, 'value'],
        `${value.name}: ${JSON.stringify(value.value)} breaks ${failure.rule} of ${value.type ?? ''}: ${failure.failure_message}`,
      );
    }
  }
}

/** An argument breaks no rule of its parameter's definition, such as a count of 0 or more. */
function checkArguments(model: Model, applications: readonly Application[], diagnostics: Diagnostics): void {
  checkValues(model, applications, diagnostics);
  const withArguments = applications.filter((a) => a.rule.parameters.length > 0);
  if (withArguments.length === 0) return;
  standardChecks ??= checksOf(standard(), standardApplications());
  let ownChecks: Checks | undefined;
  for (const application of withArguments) {
    const checks = application.owner === model ? (ownChecks ??= checksOf(model, applications)) : standardChecks;
    for (const [parameter, value] of Object.entries(application.arguments)) {
      const failures: Failure[] = [];
      // The checks of the definition of the parameter: its own name, or the one of a map of parameters.
      const definition = application.rule.parameterTypes[parameter] ?? parameter;
      if (checks[definition]!(value, '', failures)) continue;
      const path =
        application.rule.parameters.length === 1
          ? [...application.use.path, application.rule.name]
          : [...application.use.path, application.rule.name, parameter];
      for (const failure of failures) {
        diagnostics.error(
          'rule-argument',
          path,
          `${application.rule.name}: ${JSON.stringify(value)} breaks ${failure.rule} of ${definition}: ${failure.failure_message}`,
        );
      }
    }
  }
}

/** A live part that uses a deprecated part: a warning, so that the use can move before the part goes. */
function checkDeprecated(model: Model, diagnostics: Diagnostics): void {
  const deprecated = (name: string): boolean => model.definitions[name]?.deprecated === true;
  const warn = (path: Diagnostic['path'], user: string, used: string, kind: string): void =>
    diagnostics.warning('deprecated-use', path, `${user} uses the deprecated ${kind} ${used}`);
  for (const definition of Object.values(model.definitions)) {
    if (definition.deprecated) continue;
    if (!['string', 'number', 'integer', 'boolean', 'object', 'array'].includes(definition.type) && deprecated(definition.type)) {
      warn([...definition.path, 'type'], definition.name, definition.type, 'definition');
    }
    definition.properties?.forEach(
      (p, i) =>
        deprecated(propertyType(definition, p)) && warn([...definition.path, 'properties', i], definition.name, propertyType(definition, p), 'definition'),
    );
    if (definition.items && deprecated(definition.items)) warn([...definition.path, 'items'], definition.name, definition.items, 'definition');
    for (const use of definition.rules) if (model.rules[use.rule]?.deprecated) warn(use.path, definition.name, use.rule, 'rule');
  }
  for (const operation of Object.values(model.operations)) {
    if (operation.deprecated) continue;
    if (deprecated(operation.input)) warn([...operation.path, 'input'], operation.name, operation.input, 'definition');
    for (const output of operation.outputs) {
      if (output.definition !== undefined && deprecated(output.definition)) warn(output.path, operation.name, output.definition, 'definition');
      for (const use of output.rules) if (model.rules[use.rule]?.deprecated) warn(use.path, operation.name, use.rule, 'rule');
    }
    for (const use of operation.rules) if (model.rules[use.rule]?.deprecated) warn(use.path, operation.name, use.rule, 'rule');
  }
}

/** Reads a manifest, checks it, and gives its model and the uses of its rules. */
export function compileManifest(text: string, options: { readonly base?: boolean; readonly shared?: Shared } = {}): Compiled {
  const diagnostics = new Diagnostics();
  const decl = readManifest(text, diagnostics, options);
  const model = decl ? buildModel(decl, diagnostics, options.shared) : undefined;
  let applications: Application[] = [];
  if (model) {
    applications = checkRules(model, standard(), diagnostics);
    if (!diagnostics.hasErrors) checkArguments(model, applications, diagnostics);
    checkDeprecated(model, diagnostics);
  }
  return { model: diagnostics.hasErrors ? undefined : model, ...(decl ? { header: decl.header } : {}), applications, diagnostics: diagnostics.list };
}

/** The name of the generated file of a domain: `<domain>.generated.ts`. */
export function generatedFileName(domain: string): string {
  return `${domain}.generated.ts`;
}

/** The name of the manifest of a domain: `<domain>.manifest.yaml`. */
export function manifestFileName(domain: string): string {
  return `${domain}.manifest.yaml`;
}

/** The fingerprint of a generated file: the SHA-256 of its body. */
export function fingerprint(body: string): string {
  return `sha256:${createHash('sha256').update(body).digest('hex')}`;
}

/** The name of the arguments file of a domain: `<domain>.arguments.ts`. */
export function argumentsFileName(domain: string): string {
  return `${domain}.arguments.ts`;
}

/** The generated files of a compiled manifest: the harness and the arguments. `source` is the manifest's path, for the header. */
export function generate(compiled: Compiled & { readonly model: Model }, source: string): GeneratedFile[] {
  const { model, applications } = compiled;
  const args = argumentsFileName(model.header.domain);
  return [
    { path: generatedFileName(model.header.domain), content: generatedFile(model, applications, source, fingerprint) },
    { path: args, content: argumentsFile(model, applications, source, fingerprint) },
  ];
}
