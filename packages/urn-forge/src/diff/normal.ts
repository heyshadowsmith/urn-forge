/**
 * A rule in one form, for `diff` and gate 5: each name that a macro or cel.bind gives is renamed by its
 * depth, so `cel.bind(rise, …)` and `cel.bind(up, …)` are equal; and each `+`, `-` or `*` of two numbers is
 * one number, with exact decimal arithmetic, so `620 * 620` is `384400` and `0.2 * 0.2` is `0.04`, as the
 * manifest writes them. `/` and `%` are not folded: an int division of CEL truncates.
 */
import type { Expr } from '../cel/parse.js';
import { print } from '../cel/print.js';

/** An exact decimal: n / 10^scale. */
interface Decimal {
  readonly n: bigint;
  readonly scale: number;
}

function decimal(value: number): Decimal | undefined {
  if (!Number.isFinite(value)) return undefined;
  const match = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/u.exec(String(value));
  if (!match) return undefined;
  const [, sign = '', whole = '0', fraction = '', exponent = '0'] = match;
  const scale = fraction.length - Number(exponent);
  const digits = BigInt(`${sign}${whole}${fraction}`);
  return scale >= 0 ? { n: digits, scale } : { n: digits * 10n ** BigInt(-scale), scale: 0 };
}

/** The text of a decimal with no trailing zero: `0.04`, `384400`. */
function decimalText(d: Decimal): string {
  const negative = d.n < 0n;
  const digits = (negative ? -d.n : d.n).toString().padStart(d.scale + 1, '0');
  const whole = digits.slice(0, digits.length - d.scale);
  let fraction = digits.slice(digits.length - d.scale);
  while (fraction.endsWith('0')) fraction = fraction.slice(0, -1);
  const sign = negative ? '-' : '';
  return fraction === '' ? sign + whole : `${sign}${whole}.${fraction}`;
}

/** The text of a number in one form. */
export function numberText(value: number): string {
  const d = decimal(value);
  return d ? decimalText(d) : String(value);
}

const literal = (text: string, at: number): Expr => ({ kind: 'double', value: Number(text), text, at });

/** `a op b` for two numbers, with exact decimal arithmetic; undefined for another operator. */
function fold(op: string, left: Expr, right: Expr): Expr | undefined {
  if (left.kind !== 'double' || right.kind !== 'double') return undefined;
  const a = decimal(left.value);
  const b = decimal(right.value);
  if (!a || !b) return undefined;
  if (op === '*') return literal(decimalText({ n: a.n * b.n, scale: a.scale + b.scale }), left.at);
  if (op !== '+' && op !== '-') return undefined;
  const scale = Math.max(a.scale, b.scale);
  const x = a.n * 10n ** BigInt(scale - a.scale);
  const y = b.n * 10n ** BigInt(scale - b.scale);
  return literal(decimalText({ n: op === '+' ? x + y : x - y, scale }), left.at);
}

/** `expr` with each bound name renamed by its depth, and each `+`, `-` or `*` of two numbers folded. */
export function normal(expr: Expr, names: ReadonlyMap<string, string> = new Map()): Expr {
  const n = (e: Expr): Expr => normal(e, names);
  switch (expr.kind) {
    case 'name':
      return { ...expr, name: names.get(expr.name) ?? expr.name };
    case 'list':
      return { ...expr, items: expr.items.map(n) };
    case 'select':
      return { ...expr, operand: n(expr.operand) };
    case 'index':
      return { ...expr, operand: n(expr.operand), index: n(expr.index) };
    case 'call':
      return { ...expr, ...(expr.target ? { target: n(expr.target) } : {}), args: expr.args.map(n) };
    case 'macro':
      return normalMacro(expr, names);
    case 'unary':
      return normalUnary(expr, names);
    case 'binary':
      return normalBinary(expr, names);
    case 'bind': {
      const inner = bound(names, [expr.name]);
      return { ...expr, name: inner.get(expr.name) ?? expr.name, value: n(expr.value), body: normal(expr.body, inner) };
    }
    case 'conditional':
      return { ...expr, condition: n(expr.condition), whenTrue: n(expr.whenTrue), otherwise: n(expr.otherwise) };
    default:
      return leaf(expr);
  }
}

/** A number in one form; another leaf as it is. */
function leaf(expr: Expr): Expr {
  return expr.kind === 'int' || expr.kind === 'double' ? literal(numberText(expr.value), expr.at) : expr;
}

/** The names inside a macro or cel.bind: each new name is `$<depth>`. */
function bound(names: ReadonlyMap<string, string>, added: readonly (string | undefined)[]): ReadonlyMap<string, string> {
  const inner = new Map(names);
  for (const name of added) if (name !== undefined) inner.set(name, `$${inner.size}`);
  return inner;
}

function normalMacro(expr: Extract<Expr, { kind: 'macro' }>, names: ReadonlyMap<string, string>): Expr {
  const inner = bound(names, [expr.index, expr.variable]);
  const rename = (name: string): string => inner.get(name) ?? name;
  return {
    ...expr,
    target: normal(expr.target, names),
    variable: rename(expr.variable),
    ...(expr.index === undefined ? {} : { index: rename(expr.index) }),
    ...(expr.filter ? { filter: normal(expr.filter, inner) } : {}),
    body: normal(expr.body, inner),
  };
}

function normalBinary(expr: Extract<Expr, { kind: 'binary' }>, names: ReadonlyMap<string, string>): Expr {
  if (expr.op === '&&' || expr.op === '||') return normalJunction(expr, names);
  const left = normal(expr.left, names);
  const right = normal(expr.right, names);
  return fold(expr.op, left, right) ?? { ...expr, left, right };
}

/**
 * A chain of `&&`, or of `||`, as its terms in the order of their text, each one time: the `&&` and the `||` of
 * CEL are commutative, also for an error, so `a && b` and `b && a` are equal.
 */
function normalJunction(expr: Extract<Expr, { kind: 'binary' }>, names: ReadonlyMap<string, string>): Expr {
  const terms = new Map<string, Expr>();
  const collect = (e: Expr): void => {
    if (e.kind === 'binary' && e.op === expr.op) {
      collect(e.left);
      collect(e.right);
      return;
    }
    const term = normal(e, names);
    if (term.kind === 'binary' && term.op === expr.op) {
      collect(term);
      return;
    }
    terms.set(print(term), term);
  };
  collect(expr);
  // By code point, not by locale: the same order on each machine.
  const [first, ...rest] = [...terms].sort(([a], [b]) => byCodePoint(a, b)).map(([, term]) => term);
  return rest.reduce<Expr>((left, right) => ({ kind: 'binary', op: expr.op, left, right, at: expr.at }), first ?? expr);
}

function byCodePoint(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function normalUnary(expr: Extract<Expr, { kind: 'unary' }>, names: ReadonlyMap<string, string>): Expr {
  const operand = normal(expr.operand, names);
  return expr.op === '-' && operand.kind === 'double' ? literal(numberText(-operand.value), expr.at) : { ...expr, operand };
}
