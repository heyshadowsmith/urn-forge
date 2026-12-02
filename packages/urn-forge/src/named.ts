/**
 * Rules that a rule or a `when` can call (planning/echolocation-improvements-plan.md, Change 6 C): each rule parses,
 * calls no rule that calls it back, and has no name of a function of the rule language. `inPlace` puts each call
 * in place, so that the type checker, the generated code, gate 5 and `diff` read plain rules.
 */
import { CelSyntaxError, parseRule, type Expr } from './cel/parse.js';
import { isFunction } from './cel/functions.js';
import type { Diagnostics } from './diagnostics.js';
import { calls, callsInPlace, type Expanded } from './expand.js';
import type { RuleDecl } from './manifest.js';

/** The functions of the rule language that are not in its list of functions. */
const SPECIAL = new Set(['has', 'duration']);

export interface Callables {
  /** The rules that a rule can call, with the count of their parameters, for the parser. */
  readonly arity: ReadonlyMap<string, number>;
  /** Each rule of the manifest with the rules that it calls in place; absent when it does not parse or calls itself. */
  readonly expanded: ReadonlyMap<string, Expr>;
  /** The rules of the manifest that a rule calls, as it is written. */
  readonly called: ReadonlyMap<string, readonly string[]>;
  /** An expression with each call of a rule in place. */
  readonly inPlace: (expr: Expr) => Expr;
  /** The rules of the manifest that an expression calls, as it is written. */
  readonly callsOf: (expr: Expr) => readonly string[];
}

/**
 * The callable rules of a manifest, and the standard rules, which `standard` gives already in place. A cycle, a
 * syntax error and the name of a function are each reported at the rule.
 */
export function callableRules(rules: readonly RuleDecl[], standard: ReadonlyMap<string, Expanded>, diagnostics: Diagnostics): Callables {
  const arity = new Map<string, number>();
  for (const [name, rule] of standard) arity.set(name, rule.parameters.length);
  for (const rule of rules) {
    if (isFunction(rule.name, false) || SPECIAL.has(rule.name)) {
      diagnostics.error('manifest-shape', rule.path, `${rule.name} is a function of the rule language; give the rule another name`);
    } else {
      arity.set(rule.name, rule.parameters.length);
    }
  }
  const own = new Set(rules.map((r) => r.name));
  const callsOf = (expr: Expr): readonly string[] => [...calls(expr, own)];
  const parsed = new Map<string, { readonly rule: RuleDecl; readonly expr: Expr }>();
  for (const rule of rules) {
    try {
      parsed.set(rule.name, { rule, expr: parseRule(rule.text, arity) });
    } catch (error) {
      if (!(error instanceof CelSyntaxError)) throw error;
      diagnostics.error('rule-syntax', [...rule.path, 'rule'], `${rule.name}: ${error.message}, at column ${error.at + 1} of the rule`);
    }
  }
  const done = new Map<string, Expanded>(standard);
  const expanded = new Map<string, Expr>();
  const visit = (name: string, stack: readonly string[]): boolean => {
    if (expanded.has(name)) return true;
    const found = parsed.get(name);
    if (!found) return false;
    if (stack.includes(name)) {
      const loop = [...stack.slice(stack.indexOf(name)), name].join(' → ');
      diagnostics.error('rule-syntax', [...found.rule.path, 'rule'], `${name} calls itself: ${loop}`);
      return false;
    }
    for (const callee of callsOf(found.expr)) if (!visit(callee, [...stack, name])) return false;
    const expr = callsInPlace(found.expr, done);
    done.set(name, { parameters: found.rule.parameters, expr });
    expanded.set(name, expr);
    return true;
  };
  for (const name of parsed.keys()) visit(name, []);
  const called = new Map([...parsed].map(([name, { expr }]) => [name, callsOf(expr)]));
  return { arity, expanded, called, inPlace: (expr) => callsInPlace(expr, done), callsOf };
}
