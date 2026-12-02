/**
 * The named conditions of a manifest (planning/echolocation-improvements-plan.md, Change 6 C): each condition
 * parses and calls no condition that calls it back. `inPlace` puts them into a rule.
 */
import { CelSyntaxError, parseRule, type Expr } from './cel/parse.js';
import type { Diagnostics, Path } from './diagnostics.js';
import { calls, callsInPlace, type Expanded } from './expand.js';
import type { ManifestDecl } from './manifest.js';

export interface Named {
  /** The conditions that a rule can call, with the count of their parameters, for the parser. */
  readonly arity: ReadonlyMap<string, number>;
  /** A rule with each call of a condition in place. */
  readonly inPlace: (expr: Expr) => Expr;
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

export function namedParts(decl: ManifestDecl, diagnostics: Diagnostics): Named {
  const arity = new Map(decl.conditions.map((c) => [c.name, c.parameters.length]));
  const conditions = expandConditions(decl, arity, diagnostics);
  return { arity, inPlace: (expr) => callsInPlace(expr, conditions) };
}
