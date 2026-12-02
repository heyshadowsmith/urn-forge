/**
 * The named values and conditions of a manifest (planning/echolocation-improvements-plan.md, Change 6 A and C):
 * each value fits its definition, each condition parses and calls no condition that calls it back, and no name of
 * a value is the name of a parameter, `input`, `output` or `self`. `inPlace` puts them into a rule.
 */
import { CelSyntaxError, parseRule, type Expr } from './cel/parse.js';
import type { Diagnostics, Path } from './diagnostics.js';
import { calls, callsInPlace, substitute, type Expanded } from './expand.js';
import type { ManifestDecl, ValueDecl } from './manifest.js';
import type { Definition } from './model.js';

/** The names that a rule reads already: a value cannot have one of them. */
const TAKEN = new Set(['input', 'output', 'self', 'now', 'caller']);

export interface Named {
  readonly values: Readonly<Record<string, ValueDecl>>;
  /** The conditions that a rule can call, with the count of their parameters, for the parser. */
  readonly arity: ReadonlyMap<string, number>;
  /** A rule with each call of a condition and each name of a value in place. */
  readonly inPlace: (expr: Expr) => Expr;
}

/** A value as a literal of the rule language, by the base of its definition; undefined for an object or a map. */
function literal(value: unknown, definition: Definition | undefined, definitions: Readonly<Record<string, Definition>>): Expr | undefined {
  const base = definition?.base;
  if (typeof value === 'number') return base === 'integer' ? { kind: 'int', value, at: 0 } : { kind: 'double', value, text: String(value), at: 0 };
  if (typeof value === 'string') return { kind: 'string', value, at: 0 };
  if (typeof value === 'boolean') return { kind: 'bool', value, at: 0 };
  if (!Array.isArray(value)) return undefined;
  const items = value.map((item) => literal(item, definitions[definition?.items ?? ''], definitions));
  const defined = items.filter((i): i is Expr => i !== undefined);
  return defined.length === items.length ? { kind: 'list', items: defined, at: 0 } : undefined;
}

/** The checked values: each with a definition, and with a name that no rule reads already. */
function checkValues(decl: ManifestDecl, definitions: Readonly<Record<string, Definition>>, diagnostics: Diagnostics): Record<string, ValueDecl> {
  const values: Record<string, ValueDecl> = {};
  const parameters = new Set([...decl.rules, ...decl.conditions].flatMap((r) => r.parameters));
  for (const value of decl.values) {
    if (!Object.hasOwn(definitions, value.type)) {
      diagnostics.error('unknown-definition', [...value.path, 'type'], `${value.type} is not a definition of this manifest`);
    } else if (TAKEN.has(value.name) || parameters.has(value.name)) {
      diagnostics.error(
        'manifest-shape',
        value.path,
        `${value.name} is the name of a parameter or of a name of the rule language; give the value another name`,
      );
    } else {
      values[value.name] = value;
    }
  }
  return values;
}

/** The conditions, each with the conditions that it calls in place; a cycle is rule-syntax. */
function expandConditions(decl: ManifestDecl, arity: ReadonlyMap<string, number>, diagnostics: Diagnostics): Map<string, Expanded> {
  const parsed = new Map<string, { readonly parameters: readonly string[]; readonly expr: Expr; readonly path: Path }>();
  for (const condition of decl.conditions) {
    try {
      parsed.set(condition.name, { parameters: condition.parameters, expr: parseRule(condition.text, arity), path: condition.path });
    } catch (error) {
      if (!(error instanceof CelSyntaxError)) throw error;
      diagnostics.error('rule-syntax', [...condition.path, 'condition'], `${condition.name}: ${error.message}, at column ${error.at + 1}`);
    }
  }
  const names = new Set(parsed.keys());
  const expanded = new Map<string, Expanded>();
  const visit = (name: string, stack: readonly string[]): boolean => {
    if (expanded.has(name)) return true;
    const condition = parsed.get(name);
    if (!condition) return false;
    if (stack.includes(name)) {
      diagnostics.error('rule-syntax', [...condition.path, 'condition'], `${name} calls itself: ${[...stack.slice(stack.indexOf(name)), name].join(' → ')}`);
      return false;
    }
    for (const callee of calls(condition.expr, names)) if (!visit(callee, [...stack, name])) return false;
    expanded.set(name, { parameters: condition.parameters, expr: callsInPlace(condition.expr, expanded) });
    return true;
  };
  for (const name of names) visit(name, []);
  return expanded;
}

export function namedParts(decl: ManifestDecl, definitions: Readonly<Record<string, Definition>>, diagnostics: Diagnostics): Named {
  const values = checkValues(decl, definitions, diagnostics);
  const arity = new Map(decl.conditions.map((c) => [c.name, c.parameters.length]));
  const conditions = expandConditions(decl, arity, diagnostics);
  const literals = new Map<string, Expr>();
  for (const value of Object.values(values)) {
    const found = literal(value.value, definitions[value.type], definitions);
    if (found) literals.set(value.name, found);
  }
  return { values, arity, inPlace: (expr) => substitute(callsInPlace(expr, conditions), literals) };
}
