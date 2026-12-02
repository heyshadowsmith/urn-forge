/**
 * The named values and conditions of a manifest, in place in each rule: a call of a condition is its
 * expression with each argument in place of its parameter, and the name of a value is the value. Thus the type
 * checker, the generated code, gate 5 and `diff` read plain rules, and a change of a value or a condition is a
 * change of each rule that reads it.
 */
import type { Expr } from './cel/parse.js';

/** The names inside a macro or cel.bind, which give these names another value. */
function without(bindings: ReadonlyMap<string, Expr>, names: readonly (string | undefined)[]): ReadonlyMap<string, Expr> {
  if (names.every((n) => n === undefined || !bindings.has(n))) return bindings;
  const inner = new Map(bindings);
  for (const name of names) if (name !== undefined) inner.delete(name);
  return inner;
}

/** `expr` with each name of `bindings` in place, except where a macro or cel.bind gives the name another value. */
export function substitute(expr: Expr, bindings: ReadonlyMap<string, Expr>): Expr {
  if (bindings.size === 0) return expr;
  const sub = (e: Expr): Expr => substitute(e, bindings);
  switch (expr.kind) {
    case 'name':
      return bindings.get(expr.name) ?? expr;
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
      return expr;
  }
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

/** A condition, with its parameters, and its expression with the conditions that it calls already in place. */
export interface Expanded {
  readonly parameters: readonly string[];
  readonly expr: Expr;
}

/** Each call of a condition in `expr`, in place: the expanded condition with its arguments for its parameters. */
export function callsInPlace(expr: Expr, conditions: ReadonlyMap<string, Expanded>): Expr {
  const each = (e: Expr): Expr => callsInPlace(e, conditions);
  switch (expr.kind) {
    case 'call':
      return callInPlace(expr, conditions);
    case 'list':
      return { ...expr, items: expr.items.map(each) };
    case 'select':
      return { ...expr, operand: each(expr.operand) };
    case 'index':
      return { ...expr, operand: each(expr.operand), index: each(expr.index) };
    case 'macro':
      return { ...expr, target: each(expr.target), ...(expr.filter ? { filter: each(expr.filter) } : {}), body: each(expr.body) };
    case 'unary':
      return { ...expr, operand: each(expr.operand) };
    case 'binary':
      return { ...expr, left: each(expr.left), right: each(expr.right) };
    case 'bind':
      return { ...expr, value: each(expr.value), body: each(expr.body) };
    case 'conditional':
      return { ...expr, condition: each(expr.condition), whenTrue: each(expr.whenTrue), otherwise: each(expr.otherwise) };
    default:
      return expr;
  }
}

/** A call: a condition's expression with its arguments in place, or another function with its arguments expanded. */
function callInPlace(expr: Extract<Expr, { kind: 'call' }>, conditions: ReadonlyMap<string, Expanded>): Expr {
  const args = expr.args.map((e) => callsInPlace(e, conditions));
  const condition = expr.target ? undefined : conditions.get(expr.fn);
  if (!condition) return { ...expr, ...(expr.target ? { target: callsInPlace(expr.target, conditions) } : {}), args };
  const bindings = new Map<string, Expr>();
  for (const [i, parameter] of condition.parameters.entries()) {
    const argument = args[i];
    if (argument) bindings.set(parameter, argument);
  }
  return substitute(condition.expr, bindings);
}

/** The names of the conditions that `expr` calls. */
export function calls(expr: Expr, names: ReadonlySet<string>): Set<string> {
  const found = new Set<string>();
  const visit = (e: Expr | undefined): void => {
    if (!e) return;
    if (e.kind === 'call' && !e.target && names.has(e.fn)) found.add(e.fn);
    for (const child of children(e)) visit(child);
  };
  visit(expr);
  return found;
}

function children(e: Expr): (Expr | undefined)[] {
  switch (e.kind) {
    case 'list':
      return [...e.items];
    case 'select':
      return [e.operand];
    case 'index':
      return [e.operand, e.index];
    case 'call':
      return [e.target, ...e.args];
    case 'macro':
      return [e.target, e.filter, e.body];
    case 'unary':
      return [e.operand];
    case 'binary':
      return [e.left, e.right];
    case 'bind':
      return [e.value, e.body];
    case 'conditional':
      return [e.condition, e.whenTrue, e.otherwise];
    default:
      return [];
  }
}
