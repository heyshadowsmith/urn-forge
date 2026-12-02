/**
 * The model of a manifest: its parts, with the names between them checked. A definition knows its
 * base type (one of JSON Schema's six) and its root: the definition that declares its structure. A
 * definition whose type names another definition has the structure of that definition, and adds rules.
 */
import type { Path } from './diagnostics.js';
import { CelSyntaxError, parseRule, type Expr } from './cel/parse.js';
import type { Diagnostics } from './diagnostics.js';
import {
  BASE_TYPES,
  type BaseType,
  type DefinitionDecl,
  type ManifestDecl,
  type ManifestHeader,
  type OperationDecl,
  type OutputDecl,
  type RuleDecl,
  type RuleUse,
  propertyType,
} from './manifest.js';
import { callableRules, WHEN, type Callables } from './named.js';
import type { Expanded } from './expand.js';

export interface Definition extends DefinitionDecl {
  /** One of JSON Schema's six types. */
  readonly base: BaseType;
  /** The definition that declares the structure: itself, or the end of the chain of `type` names. */
  readonly root: string;
}

export interface Rule extends RuleDecl {
  /** The parsed rule, with each call of a rule in place; undefined when it does not parse (rule-syntax). */
  readonly expr: Expr | undefined;
  /** The rules of the manifest that it calls, as it is written: for the warning of a deprecated rule. */
  readonly calls?: readonly string[];
}

export interface Model {
  readonly header: ManifestHeader;
  readonly definitions: Readonly<Record<string, Definition>>;
  readonly rules: Readonly<Record<string, Rule>>;
  readonly operations: Readonly<Record<string, OperationDecl>>;
}

/** The standard rule that lists the properties an object must have. */
const REQUIRED = 'required';

function isBase(type: string): type is BaseType {
  return (BASE_TYPES as readonly string[]).includes(type);
}

/** The properties that a `required` use of an object definition names. */
export function requiredOf(definition: Pick<DefinitionDecl, 'rules'>): ReadonlySet<string> {
  const names = new Set<string>();
  for (const use of definition.rules) {
    if (use.rule !== REQUIRED || !use.argument || !Array.isArray(use.argument.value)) continue;
    for (const name of use.argument.value) if (typeof name === 'string') names.add(name);
  }
  return names;
}

/** Checks the names between the parts of a manifest, and gives its model. */
export function buildModel(decl: ManifestDecl, diagnostics: Diagnostics, standard: ReadonlyMap<string, Expanded> = new Map()): Model {
  const declared: Record<string, DefinitionDecl> = {};
  for (const definition of decl.definitions) declared[definition.name] = definition;
  const known = (name: string): boolean => Object.hasOwn(declared, name);
  const unknown = (name: string, path: RuleUse['path']): void => diagnostics.error('unknown-definition', path, `${name} is not a definition of this manifest`);

  // The base and the root of each definition: follow the chain of type names, and stop at a cycle.
  const definitions: Record<string, Definition> = {};
  for (const definition of decl.definitions) {
    const chain: string[] = [];
    let current: DefinitionDecl | undefined = definition;
    let resolved: { base: BaseType; root: string } | undefined;
    while (current) {
      if (chain.includes(current.name)) {
        diagnostics.error(
          'type-cycle',
          [...definition.path, 'type'],
          `${definition.name} has a cycle of types: ${[...chain.slice(chain.indexOf(current.name)), current.name].join(' → ')}`,
        );
        break;
      }
      chain.push(current.name);
      if (isBase(current.type)) {
        resolved = { base: current.type, root: current.name };
        break;
      }
      if (!known(current.type)) {
        if (current === definition) unknown(current.type, [...definition.path, 'type']);
        break;
      }
      current = declared[current.type];
    }
    if (resolved) definitions[definition.name] = { ...definition, ...resolved };
  }

  for (const definition of Object.values(definitions)) {
    const seen = new Set<string>();
    definition.properties?.forEach((name, index) => {
      const path = [...definition.path, 'properties', index];
      const type = propertyType(definition, name);
      if (!known(type)) unknown(type, type === name ? path : [...path, name]);
      else if (seen.has(name)) diagnostics.error('duplicate-property', path, `${definition.name} lists ${name} two times`);
      seen.add(name);
    });
    if (definition.items !== undefined && !known(definition.items)) unknown(definition.items, [...definition.path, 'items']);
    if (definition.values !== undefined && !known(definition.values)) unknown(definition.values, [...definition.path, 'values']);
    if (definition.variants !== undefined) checkUnion(definition, definitions, known, unknown, diagnostics);
    if (definition.keys !== undefined) {
      const keys = definitions[definition.keys];
      if (!known(definition.keys)) unknown(definition.keys, [...definition.path, 'keys']);
      else if (keys && keys.base !== 'string') {
        diagnostics.error(
          'manifest-shape',
          [...definition.path, 'keys'],
          `${definition.name}: the keys of a map are a string definition, and ${keys.name} is ${/^[aeiou]/.test(keys.base) ? 'an' : 'a'} ${keys.base}`,
        );
      }
    }
    for (const name of requiredOf(definition)) {
      if (definition.base === 'object' && !definitions[definition.root]?.properties?.includes(name)) {
        const use = definition.rules.find((u) => u.rule === REQUIRED)!;
        diagnostics.error('unknown-property', [...use.path, REQUIRED], `${name} is not a property of ${definition.name}`);
      }
    }
    if (definition.identifier !== undefined) checkIdentifier(definition, definitions, diagnostics);
  }

  const named = callableRules(decl.rules, standard, diagnostics);
  const rules: Record<string, Rule> = {};
  for (const rule of decl.rules) {
    rule.parameters.forEach((name, index) => {
      const type = rule.parameterTypes[name] ?? name;
      // A list names a definition at its index; a map names it at its parameter.
      if (!known(type)) unknown(type, [...rule.path, 'parameters', type === name ? index : name]);
    });
    rules[rule.name] = { ...rule, expr: named.expanded.get(rule.name), calls: named.called.get(rule.name) ?? [] };
  }

  const operations: Record<string, OperationDecl> = {};
  for (const operation of decl.operations) {
    const object = (name: string, path: RuleUse['path'], role: string): void => {
      if (!known(name)) return unknown(name, path);
      const base = definitions[name]?.base;
      if (base !== undefined && base !== 'object')
        diagnostics.error('not-an-object', path, `the ${role} of ${operation.name} must be an object; ${name} is of type ${base}`);
    };
    object(operation.input, [...operation.path, 'input'], 'input');
    const seen = new Set<string>();
    const outputs = operation.outputs.map((output) => {
      if (seen.has(output.object)) diagnostics.error('duplicate-output', output.path, `${operation.name} lists the output ${output.object} two times`);
      seen.add(output.object);
      const definition = outputDefinition(output, known);
      if (definition === undefined) return output;
      // `- run: velocity`: one value of any definition; `- booking`: the object of that name.
      if (output.value === undefined) object(definition, output.path, 'output');
      else if (!known(definition)) unknown(definition, [...output.path, output.object]);
      return { ...output, definition };
    });
    operations[operation.name] = { ...operation, outputs: guarded(operation.name, outputs, named, diagnostics) };
  }

  return { header: decl.header, definitions, rules, operations };
}

/** The identifier is a required property of the object, with one value: not an object or a list. */

/**
 * The outputs, each with its guard: its `when` and the negation of each earlier `when`; `otherwise` is the
 * negation of each. Thus the outputs exclude each other, and cover each input.
 */
function guarded(operation: string, outputs: readonly OutputDecl[], named: Callables, diagnostics: Diagnostics): OutputDecl[] {
  if (outputs.every((o) => o.when === undefined)) return [...outputs];
  const earlier: Expr[] = [];
  const texts: string[] = [];
  let broken = false;
  return outputs.map((output) => {
    const not = earlier.map((e): Expr => ({ kind: 'unary', op: '!', operand: e, at: 0 }));
    if (output.when === undefined) {
      return broken || not.length === 0 ? output : { ...output, guard: { expr: all(not), message: guardMessage(operation, output.object, undefined, texts) } };
    }
    let written: Expr;
    try {
      written = parseRule(output.when, named.arity);
    } catch (error) {
      if (!(error instanceof CelSyntaxError)) throw error;
      diagnostics.error('rule-syntax', [...output.path, output.object, WHEN], `${output.object}: ${error.message}, at column ${error.at + 1} of when`);
      broken = true;
      return output;
    }
    const expr = named.inPlace(written);
    earlier.push(expr);
    texts.push(output.when);
    const message = guardMessage(operation, output.object, output.when, []);
    return { ...output, guard: { expr: all([expr, ...not]), when: expr, message, calls: named.callsOf(written) } };
  });
}

/** What the failure of a guard says: the output that the operation must answer, and when. */
export function guardMessage(operation: string, output: string, when: string | undefined, earlier: readonly string[]): string {
  return when === undefined
    ? `${operation} must answer ${output} when no other output holds: not ${earlier.join(', not ')}`
    : `${operation} must answer ${output} when ${when}`;
}

/**
 * The definition of the value of an output: the one it names (`- run: velocity`), or the definition of its own
 * name (`- booking`); with neither, the output has no value.
 */
export function outputDefinition(output: { readonly object: string; readonly value?: string }, isDefinition: (name: string) => boolean): string | undefined {
  if (output.value !== undefined) return output.value;
  return isDefinition(output.object) ? output.object : undefined;
}

/** The conjunction of some expressions, from the left. */
function all(exprs: readonly Expr[]): Expr {
  return exprs.reduce((left, right) => ({ kind: 'binary', op: '&&', left, right, at: 0 }));
}

/** The JSON type of a base: a number is one JSON type, and so is an object or a map. */
function jsonType(base: BaseType): string {
  return base === 'integer' ? 'number' : base === 'map' ? 'object' : base === 'array' ? 'list' : base === 'boolean' ? 'bool' : base;
}

/** The names of the variants of a union, in their order. */
export function variantsOf(definition: Pick<DefinitionDecl, 'variants'>): string[] {
  const variants = definition.variants;
  if (!variants) return [];
  return Array.isArray(variants) ? [...variants] : Object.values(variants);
}

/** A union has one variant of each JSON type, or, with a tag, object variants that each have the tag. */
function checkUnion(
  definition: Definition,
  definitions: Readonly<Record<string, Definition>>,
  known: (name: string) => boolean,
  unknown: (name: string, path: Path) => void,
  diagnostics: Diagnostics,
): void {
  const names = variantsOf(definition);
  names.forEach((name) => {
    if (!known(name)) unknown(name, [...definition.path, 'variants']);
  });
  const typed = names.filter((n) => definitions[n]).map((n) => ({ name: n, type: jsonType(definitions[n]!.base) }));
  if (definition.tag === undefined) {
    for (const type of new Set(typed.map((t) => t.type))) {
      const same = typed.filter((t) => t.type === type);
      if (same.length < 2) continue;
      const fix = type === 'object' ? 'give the union a tag' : 'give a union one variant of each JSON type';
      diagnostics.error(
        'manifest-shape',
        [...definition.path, 'variants'],
        `${definition.name}: two variants are ${type === 'object' ? 'an' : 'a'} ${type}: ${same.map((t) => t.name).join(' and ')}; ${fix}`,
      );
    }
    return;
  }
  for (const { name, type } of typed) {
    const variant = definitions[name]!;
    const root = definitions[variant.root];
    if (type !== 'object' || variant.base !== 'object') {
      diagnostics.error(
        'manifest-shape',
        [...definition.path, 'variants'],
        `${definition.name}: the variant ${name} of a union with a tag is an object, not ${variant.base}`,
      );
    } else if (!root?.properties?.includes(definition.tag) || !requiredOf(root).has(definition.tag)) {
      diagnostics.error(
        'manifest-shape',
        [...definition.path, 'tag'],
        `${definition.name}: the tag ${definition.tag} is a required property of each variant, and ${name} has no required ${definition.tag}`,
      );
    }
  }
}

function checkIdentifier(definition: Definition, definitions: Readonly<Record<string, Definition>>, diagnostics: Diagnostics): void {
  const name = definition.identifier!;
  const path = [...definition.path, 'identifier'];
  const type = definitions[propertyType(definition, name)];
  const why = !definition.properties?.includes(name)
    ? `is not a property of ${definition.name}`
    : !requiredOf(definition).has(name)
      ? `is optional; list it in the required rule of ${definition.name}`
      : type && (type.base === 'object' || type.base === 'array' || type.base === 'map')
        ? `is of type ${type.base}; an identifier is one value`
        : undefined;
  if (why) diagnostics.error('invalid-identifier', path, `the identifier ${name} ${why}`);
}
