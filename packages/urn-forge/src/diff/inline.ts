/**
 * The meaning of a use of a rule, as text: the rule with each argument in place of its parameter, and each
 * number in one form, so that `700` and `700.0` are equal. Two uses with the same text accept the same
 * values, whatever the text of their rules or the names of their parameters. `diff` and gate 5 compare
 * uses by it before they compare names and arguments.
 */
import type { Expr } from '../cel/parse.js';
import { print } from '../cel/print.js';
import type { Application } from '../rules.js';
import { normal, numberText } from './normal.js';

/** A literal for an argument: a number, a string, a bool or a list of them; another value as its JSON. */
function literal(value: unknown): Expr {
  if (typeof value === 'number') return number(value, 0);
  if (typeof value === 'string') return { kind: 'string', value, at: 0 };
  if (typeof value === 'boolean') return { kind: 'bool', value, at: 0 };
  if (Array.isArray(value)) return { kind: 'list', items: value.map(literal), at: 0 };
  return { kind: 'name', name: JSON.stringify(value), at: 0 };
}

/** The bindings inside a macro or cel.bind, which give its names another value. */
function without(bindings: ReadonlyMap<string, Expr>, names: readonly (string | undefined)[]): ReadonlyMap<string, Expr> {
  if (names.every((n) => n === undefined || !bindings.has(n))) return bindings;
  const inner = new Map(bindings);
  for (const name of names) if (name !== undefined) inner.delete(name);
  return inner;
}

/** A number in one form: `700` and `700.0` print the same. */
const number = (value: number, at: number): Expr => ({ kind: 'double', value, text: numberText(value), at });

/** `expr` with each name of `bindings` in place, except where a macro or cel.bind gives the name another value. */
function substitute(expr: Expr, bindings: ReadonlyMap<string, Expr>): Expr {
  const sub = (e: Expr): Expr => substitute(e, bindings);
  switch (expr.kind) {
    case 'list':
      return { ...expr, items: expr.items.map(sub) };
    case 'select':
      return { ...expr, operand: sub(expr.operand) };
    case 'index':
      return { ...expr, operand: sub(expr.operand), index: sub(expr.index) };
    case 'call':
      return { ...expr, ...(expr.target ? { target: sub(expr.target) } : {}), args: expr.args.map(sub) };
    case 'macro':
      return substituteMacro(expr, bindings);
    case 'unary':
      return { ...expr, operand: sub(expr.operand) };
    case 'binary':
      return { ...expr, left: sub(expr.left), right: sub(expr.right) };
    case 'bind':
      return { ...expr, value: sub(expr.value), body: substitute(expr.body, without(bindings, [expr.name])) };
    case 'conditional':
      return { ...expr, condition: sub(expr.condition), whenTrue: sub(expr.whenTrue), otherwise: sub(expr.otherwise) };
    default:
      return leaf(expr, bindings);
  }
}

/** A name, with its argument in place, or a literal, with a number in one form. */
function leaf(expr: Extract<Expr, { kind: 'name' | 'int' | 'double' | 'string' | 'bool' }>, bindings: ReadonlyMap<string, Expr>): Expr {
  if (expr.kind === 'name') return bindings.get(expr.name) ?? expr;
  return expr.kind === 'int' || expr.kind === 'double' ? number(expr.value, expr.at) : expr;
}

function substituteMacro(expr: Extract<Expr, { kind: 'macro' }>, bindings: ReadonlyMap<string, Expr>): Expr {
  const inner = without(bindings, [expr.variable, expr.index]);
  return {
    ...expr,
    target: substitute(expr.target, bindings),
    ...(expr.filter ? { filter: substitute(expr.filter, inner) } : {}),
    body: substitute(expr.body, inner),
  };
}

/** The text of a use of a rule with its arguments in place: `self >= 1` for `- minimum: 1`. */
export function inlined(application: Application): string {
  return meaningOf(application.rule.expr, application.rule.parameters, application.arguments);
}

/** The meaning of a rule as text: each argument in place of its parameter, and the rule in its normal form. */
export function meaningOf(expr: Expr, parameters: readonly string[], args: Readonly<Record<string, unknown>>): string {
  const bindings = new Map(parameters.map((p) => [p, literal(args[p])]));
  return print(normal(substitute(expr, bindings)));
}

/** The uses of one place on two sides, paired: first by the same meaning, then by the name of the rule. */
export interface Paired<T> {
  /** Pairs whose meaning differs: the same rule, with other arguments or another text. */
  readonly changed: readonly (readonly [before: T, after: T])[];
  readonly removed: readonly T[];
  readonly added: readonly T[];
}

export function pairUses<T extends { readonly application: Application }>(before: readonly T[], after: readonly T[]): Paired<T> {
  const left = [...before];
  const right: T[] = [];
  // The same meaning is the same use, whatever its rule is named.
  for (const use of after) {
    const text = inlined(use.application);
    const index = left.findIndex((b) => inlined(b.application) === text);
    if (index === -1) right.push(use);
    else left.splice(index, 1);
  }
  const changed: [T, T][] = [];
  const added: T[] = [];
  for (const use of right) {
    const index = left.findIndex((b) => b.application.rule.name === use.application.rule.name);
    const [previous] = index === -1 ? [] : left.splice(index, 1);
    if (previous) changed.push([previous, use]);
    else added.push(use);
  }
  return { changed, removed: left, added };
}

/** Whether the rule of two uses has the same text: then a change of meaning is a change of an argument. */
export function sameText(before: Application, after: Application): boolean {
  return before.rule.parameters.join(',') === after.rule.parameters.join(',') && print(before.rule.expr) === print(after.rule.expr);
}
