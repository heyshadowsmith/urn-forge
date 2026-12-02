/**
 * Rules where they are applied. A definition, an output and an operation each list rules by name: a
 * rule of the manifest, or a standard rule. Each use gives the rule's parameters an argument, and the
 * rule is typed where it is used: `self` is the definition's value; `input` and `output` are the
 * operation's objects. A rule with a parameter's name reads the argument.
 */
import { asset } from './assets.js';
import { BOOL, checkRule, DOUBLE, INT, STRING, type CelType, type PropertyType, type Scope } from './cel/check.js';
import type { Expr } from './cel/parse.js';
import type { Expanded } from './expand.js';
import { Diagnostics, type Path } from './diagnostics.js';
import { propertyType, readManifest, RULE_NAME, type RuleUse } from './manifest.js';
import { variantsOf, buildModel, requiredOf, WHEN, type Definition, type Model, type Rule } from './model.js';
import { print } from './cel/print.js';

/** The standard set, loaded once, with the uses of its rules in its own definitions. A problem in it is a bug in urn-forge. */
let standardSet: { readonly model: Model; readonly applications: readonly Application[] } | undefined;

function loadStandard(): NonNullable<typeof standardSet> {
  if (standardSet) return standardSet;
  const diagnostics = new Diagnostics();
  const text = asset('standard.manifest.yaml');
  const decl = readManifest(text, diagnostics, { ruleName: RULE_NAME });
  const model = decl ? buildModel(decl, diagnostics) : undefined;
  if (!model || diagnostics.hasErrors) throw new Error(`the standard set has problems: ${JSON.stringify(diagnostics.list)}`);
  // The standard set's own uses are checked against itself.
  const applications = checkRules(model, model, diagnostics);
  if (diagnostics.hasErrors) throw new Error(`the standard set has problems: ${JSON.stringify(diagnostics.list)}`);
  standardSet = { model, applications };
  return standardSet;
}

/** The standard set of rules: the keywords of JSON Schema. */
export function standard(): Model {
  return loadStandard().model;
}

const callables = new WeakMap<Model, ReadonlyMap<string, Expanded>>();

/** The standard rules that a rule of a manifest can call, such as minimum(1) in a rule of a definition. */
export function standardCallables(): ReadonlyMap<string, Expanded> {
  const set = standard();
  const known = callables.get(set);
  if (known) return known;
  const made = new Map(Object.values(set.rules).flatMap((rule) => (rule.expr ? [[rule.name, { parameters: rule.parameters, expr: rule.expr }] as const] : [])));
  callables.set(set, made);
  return made;
}

/** The uses of rules in the standard set's own definitions, such as a count of 0 or more. */
export function standardApplications(): readonly Application[] {
  return loadStandard().applications;
}

/** The CEL type of a definition's value. */
function celType(definition: Definition, model: Model): CelType {
  switch (definition.base) {
    case 'integer':
      return INT;
    case 'number':
      return DOUBLE;
    case 'string':
      return STRING;
    case 'boolean':
      return BOOL;
    case 'object':
      return { kind: 'object', name: definition.root };
    case 'array': {
      const root = model.definitions[definition.root]!;
      const items = model.definitions[root.items!];
      // An unknown item type is reported by the model; it types as a string here, with no more problems.
      return { kind: 'list', of: items ? celType(items, model) : STRING };
    }
    case 'map': {
      const root = model.definitions[definition.root]!;
      const values = model.definitions[root.values!];
      return { kind: 'map', of: values ? celType(values, model) : STRING };
    }
    case 'union': {
      // A tagged union tells its variant by its tag. A union of base types has no form of the rule language that tells its JSON type, so it fits each type.
      const root = model.definitions[definition.root]!;
      return root.tag !== undefined ? { kind: 'union', name: definition.root } : { kind: 'any' };
    }
  }
}

/** The properties of each object of a model, with their types and whether they can be absent. */
function propertiesOf(model: Model): Scope['properties'] {
  return (name) => {
    const root = model.definitions[name];
    if (!root?.properties) return undefined;
    const required = requiredOf(root);
    const properties: Record<string, PropertyType> = {};
    for (const property of root.properties) {
      const definition = model.definitions[propertyType(root, property)];
      if (definition) properties[property] = { type: celType(definition, model), optional: !required.has(property) };
    }
    return properties;
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Why `value` is not a value of `definition`, or undefined when it is one. Rules are checked later, by the generated code. */
function notAValue(value: unknown, definition: Definition, model: Model): string | undefined {
  const root = model.definitions[definition.root]!;
  switch (definition.base) {
    case 'integer':
      return Number.isSafeInteger(value) ? undefined : `${JSON.stringify(value)} is not an integer`;
    case 'number':
      return typeof value === 'number' && Number.isFinite(value) ? undefined : `${JSON.stringify(value)} is not a number`;
    case 'string':
      return typeof value === 'string' ? undefined : `${JSON.stringify(value)} is not a string`;
    case 'boolean':
      return typeof value === 'boolean' ? undefined : `${JSON.stringify(value)} is not true or false`;
    case 'array': {
      if (!Array.isArray(value)) return `${JSON.stringify(value)} is not a list`;
      const items = model.definitions[root.items!];
      for (const item of value) {
        const why = items && notAValue(item, items, model);
        if (why) return why;
      }
      return undefined;
    }
    case 'union': {
      for (const name of variantsOf(root)) {
        const variant = model.definitions[name];
        if (variant && notAValue(value, variant, model) === undefined) return undefined;
      }
      return `${JSON.stringify(value)} is not a value of a variant of ${root.name}`;
    }
    case 'map': {
      if (!isRecord(value)) return `${JSON.stringify(value)} is not a map`;
      const values = model.definitions[root.values!];
      for (const item of Object.values(value)) {
        const why = values && notAValue(item, values, model);
        if (why) return why;
      }
      return undefined;
    }
    case 'object': {
      if (!isRecord(value)) return `${JSON.stringify(value)} is not a map`;
      for (const key of Object.keys(value)) if (!root.properties?.includes(key)) return `${key} is not a property of ${root.name}`;
      for (const name of requiredOf(root)) if (!Object.hasOwn(value, name)) return `it has no ${name}`;
      for (const [key, item] of Object.entries(value)) {
        const property = model.definitions[propertyType(root, key)];
        const why = property && notAValue(item, property, model);
        if (why) return why;
      }
      return undefined;
    }
  }
}

/** Where a rule is applied: a definition, an output of an operation, or an operation. */
type Place =
  | { readonly kind: 'definition'; readonly definition: string }
  | { readonly kind: 'output'; readonly operation: string; readonly object: string }
  | { readonly kind: 'operation'; readonly operation: string };

/** A use of a rule that checks: the rule, its arguments by parameter, and the type of each node. */
export interface Application {
  readonly use: RuleUse;
  readonly rule: Rule & { readonly expr: Expr; readonly failureMessage: string };
  /** The model that declares the rule: the manifest, or the standard set. */
  readonly owner: Model;
  readonly place: Place;
  readonly arguments: Readonly<Record<string, unknown>>;
  readonly types: ReadonlyMap<Expr, CelType>;
}

/** Checks each use of a rule in `model`, and gives the uses that check. Rules are looked up in `model`, then in `standardSet`. */
export function checkRules(model: Model, standardSet: Model, diagnostics: Diagnostics): Application[] {
  const applications: Application[] = [];
  // A manifest's rule cannot take the name of a standard rule: a reader would not know which one applies.
  if (model !== standardSet) {
    for (const rule of Object.values(model.rules)) {
      if (Object.hasOwn(standardSet.rules, rule.name))
        diagnostics.error('standard-name', rule.path, `${rule.name} is a standard rule; give this rule another name`);
    }
  }
  for (const rule of Object.values(model.rules)) checkMessage(rule, diagnostics);

  const find = (name: string): { rule: Rule; owner: Model } | undefined => {
    if (Object.hasOwn(model.rules, name)) return { rule: model.rules[name]!, owner: model };
    if (Object.hasOwn(standardSet.rules, name)) return { rule: standardSet.rules[name]!, owner: standardSet };
    return undefined;
  };
  const properties = propertiesOf(model);
  // The guard of an output is a rule of that output, by the name when, which reads the input only.
  const guardOf = (name: string, place: Place): { rule: Rule; owner: Model } | undefined => {
    if (name !== WHEN || place.kind !== 'output') return undefined;
    const guard = model.operations[place.operation]?.outputs.find((o) => o.object === place.object)?.guard;
    if (!guard) return undefined;
    const rule: Rule = {
      name: WHEN,
      description: guard.message,
      parameters: [],
      parameterTypes: {},
      text: print(guard.expr),
      failureMessage: guard.message,
      deprecated: false,
      path: [],
      expr: guard.expr,
    };
    return { rule, owner: model };
  };

  // A rule applied two times at one place is one promise written two times, maybe with two arguments.
  const applied = new Set<string>();
  const unmessaged = new Set<string>();
  const apply = (use: RuleUse, names: Record<string, CelType>, where: string, place: Place): void => {
    const key = `${JSON.stringify(place)} ${use.rule}`;
    if (applied.has(key)) {
      diagnostics.error('manifest-shape', use.path, `${use.rule} is applied two times to ${where}; apply it once`);
      return;
    }
    applied.add(key);
    const found = guardOf(use.rule, place) ?? find(use.rule);
    if (!found) {
      diagnostics.error('unknown-rule', use.path, `${use.rule} is not a rule of this manifest or a standard rule`);
      return;
    }
    const { rule, owner } = found;
    // A rule that does not parse, or names a parameter that is not a definition, is reported where it is declared.
    if (!rule.expr || rule.parameters.some((p) => !Object.hasOwn(owner.definitions, rule.parameterTypes[p] ?? p))) return;
    const parameters = checkArgument(use, rule, owner, diagnostics);
    if (!parameters) return;
    const scope: Scope = {
      names: { ...names, ...Object.fromEntries(parameters.map((p) => [p, celType(parameterDefinition(rule, p, owner), owner)])) },
      properties,
      union: (name) => {
        const root = model.definitions[name];
        if (root?.tag === undefined || !root.variants || Array.isArray(root.variants)) return undefined;
        return { tag: root.tag, variants: root.variants as Readonly<Record<string, string>> };
      },
    };
    const { type, problems, types } = checkRule(rule.expr, scope);
    for (const problem of problems) {
      const hint = problem.code === 'rule-scope' ? ` (applied to ${where})` : '';
      diagnostics.error(problem.code, use.path, `${rule.name}: ${problem.message}${hint}`);
    }
    if (problems.length > 0 || !type) return;
    if (type.kind !== 'bool') {
      diagnostics.error('rule-type', use.path, `${rule.name} gives the type ${type.kind}; a rule must give a bool`);
      return;
    }
    if (rule.failureMessage === undefined) {
      // A rule that is applied tells its failure: it needs a failure message, which a rule that is only called does not.
      unmessaged.add(rule.name);
      return;
    }
    const args =
      parameters.length === 1 ? { [parameters[0]!]: use.argument!.value } : parameters.length === 0 ? {} : (use.argument!.value as Record<string, unknown>);
    applications.push({ use, rule: rule as Application['rule'], owner, place, arguments: args, types });
  };

  for (const definition of Object.values(model.definitions)) {
    for (const use of definition.rules)
      apply(use, { self: celType(definition, model) }, `the definition ${definition.name}`, { kind: 'definition', definition: definition.name });
  }
  // The rules of each output, and of the operation, which read the input and the value of the output.
  const applyOperation = (operation: Model['operations'][string]): void => {
    const object = (name: string): CelType | undefined => {
      const definition = model.definitions[name];
      return definition ? celType(definition, model) : undefined;
    };
    const input = object(operation.input);
    if (!input) return;
    for (const output of operation.outputs) {
      // An output with no value has no output name: its rules read the input only.
      const type = output.definition === undefined ? undefined : object(output.definition);
      if (output.definition !== undefined && !type) continue;
      if (output.guard) {
        apply({ rule: WHEN, path: [...output.path, output.object, WHEN] }, { input }, `the when of the output ${output.object} of ${operation.name}`, {
          kind: 'output',
          operation: operation.name,
          object: output.object,
        });
      }
      for (const use of output.rules) {
        apply(use, { input, ...(type ? { output: type } : {}) }, `the output ${output.object} of ${operation.name}`, {
          kind: 'output',
          operation: operation.name,
          object: output.object,
        });
      }
    }
    // The operation's own rules hold whichever output comes back: they read output only when there is one.
    const single = operation.outputs.length === 1 ? operation.outputs[0]!.definition : undefined;
    const only = single === undefined ? undefined : object(single);
    for (const use of operation.rules) {
      apply(use, { input, ...(only ? { output: only } : {}) }, `the operation ${operation.name}`, { kind: 'operation', operation: operation.name });
    }
  };
  for (const operation of Object.values(model.operations)) applyOperation(operation);
  for (const name of unmessaged) {
    const rule = model.rules[name];
    if (rule) diagnostics.error('manifest-shape', rule.path, `${name} is applied, so it needs failure_message: what a failure of it says`);
  }
  return applications;
}

/** The definition of a parameter of a rule: the one of a map of parameters, or the one of its name. */
function parameterDefinition(rule: Rule, parameter: string, owner: Model): Definition {
  return owner.definitions[rule.parameterTypes[parameter] ?? parameter]!;
}

/** The parameters of a use, when its argument fits them: none, one value, or a map by parameter name. */
function checkArgument(use: RuleUse, rule: Rule, owner: Model, diagnostics: Diagnostics): readonly string[] | undefined {
  const at: Path = [...use.path, use.rule];
  const wrong = (path: Path, message: string): undefined => {
    diagnostics.error('rule-argument', path, `${use.rule}: ${message}`);
    return undefined;
  };
  const fits = (value: unknown, parameter: string, path: Path): boolean => {
    const definition = parameterDefinition(rule, parameter, owner);
    const why = notAValue(value, definition, owner);
    if (why) wrong(path, `${why}; ${parameter} is ${definition.description.toLowerCase()}`);
    return why === undefined;
  };
  const { parameters } = rule;
  if (parameters.length === 0) {
    return use.argument ? wrong(at, `the rule has no parameter; write - ${use.rule}`) : parameters;
  }
  if (!use.argument) return wrong(use.path, `the rule has the parameters ${parameters.join(', ')}; write - ${use.rule}: <argument>`);
  if (parameters.length === 1) return fits(use.argument.value, parameters[0]!, at) ? parameters : undefined;
  const value = use.argument.value;
  if (!isRecord(value)) return wrong(at, `the rule has the parameters ${parameters.join(', ')}; give a map of each to its value`);
  let ok = true;
  for (const key of Object.keys(value))
    if (!parameters.includes(key)) ok = wrong([...at, key], `${key} is not a parameter; the parameters are ${parameters.join(', ')}`) ?? false;
  for (const parameter of parameters) {
    if (!Object.hasOwn(value, parameter)) ok = wrong(at, `the argument has no ${parameter}`) ?? false;
    else if (!fits(value[parameter], parameter, [...at, parameter])) ok = false;
  }
  return ok ? parameters : undefined;
}

/** A failure message names only the rule's parameters: `{bound}`. */
function checkMessage(rule: Rule, diagnostics: Diagnostics): void {
  for (const [, name] of (rule.failureMessage ?? '').matchAll(/\{([^{}]*)\}/g)) {
    if (!rule.parameters.includes(name!)) {
      const known = rule.parameters.length === 0 ? 'the rule has no parameter' : `the parameters are ${rule.parameters.join(', ')}`;
      diagnostics.error('invalid-message', [...rule.path, 'failure_message'], `{${name}} is not a parameter of ${rule.name}; ${known}`);
    }
  }
}
