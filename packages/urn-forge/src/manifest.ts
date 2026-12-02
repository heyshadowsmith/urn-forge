/**
 * Reads the YAML of a manifest into its parts, and checks the shape of each part: the keys, and the
 * type of each value. Names between the parts are checked later, in the model.
 */
import { isMap, isNode, isScalar, LineCounter, parseDocument, visit } from 'yaml';
import type { Expr } from './cel/parse.js';
import type { Diagnostics, Path } from './diagnostics.js';

/** The types of JSON Schema. A definition can also name another definition as its type. */
export const BASE_TYPES = ['string', 'number', 'integer', 'boolean', 'object', 'array', 'map', 'union'] as const;
export type BaseType = (typeof BASE_TYPES)[number];

/** A rule applied by name (a rule of the manifest, or a standard rule such as `minLength`), with its argument when the rule has parameters: `- even` or `- minimum: 1`. */
export interface RuleUse {
  readonly rule: string;
  /** Present when the use gives an argument: `- minimum: 1`. */
  readonly argument?: { readonly value: unknown };
  readonly path: Path;
}

export interface ManifestHeader {
  readonly namespace: string;
  readonly domain: string;
  /** What the domain is for, for a reader of the manifest and of its generated file. */
  readonly description: string;
  readonly version: string;
  readonly compatibility?: { readonly callers: 'ignore-unknown' };
}

export interface DefinitionDecl {
  readonly name: string;
  readonly description: string;
  readonly type: string;
  /** The names of the properties of an object. */
  readonly properties?: readonly string[];
  /**
   * The definition of each property that names another definition than its own name: `- rules: rule_uses`.
   * A property absent here has the definition of its name.
   */
  readonly propertyTypes?: Readonly<Record<string, string>>;
  readonly items?: string;
  /** The definition of each value of a map. */
  readonly values?: string;
  /** The definition of each key of a map: a string definition, with the rules of a key. */
  readonly keys?: string;
  /** The property of each object variant of a union whose value names the variant. */
  readonly tag?: string;
  /**
   * The variants of a union: a list of definitions of different JSON types, or, with a tag, each value
   * of the tag to its object variant.
   */
  readonly variants?: readonly string[] | Readonly<Record<string, string>>;
  readonly identifier?: string;
  readonly rules: readonly RuleUse[];
  readonly deprecated: boolean;
  readonly path: Path;
}

export interface RuleDecl {
  readonly name: string;
  readonly description: string;
  readonly parameters: readonly string[];
  /** The definition of each parameter: its own name, or the definition of a map of parameters (`{ rise: velocity }`). */
  readonly parameterTypes: Readonly<Record<string, string>>;
  readonly text: string;
  /** What a failure says when the rule breaks, with `{parameter}` for an argument. */
  readonly failureMessage: string;
  readonly deprecated: boolean;
  readonly path: Path;
}

export interface OutputDecl {
  /** The name of the output. */
  readonly object: string;
  /**
   * The definition of its value: `- run: velocity`, or `- run: { value: velocity }`. Absent for `- booking` or
   * `- booking: [rules]`, where the model takes the definition of that name, or no value when there is none.
   */
  readonly value?: string;
  /** The definition of the value, as the model resolves it; absent for an output with no value. */
  readonly definition?: string;
  readonly rules: readonly RuleUse[];
  /** `when: <expression>`: the core answers this output when the expression holds and no earlier `when` does. */
  readonly when?: string;
  /** `- soft_landing: otherwise`: the core answers this output when no `when` holds. */
  readonly otherwise?: boolean;
  /** The guard of the output, as the model resolves it: its `when`, and the negation of each earlier one. */
  readonly guard?: Guard;
  readonly path: Path;
}

/** The condition on the input under which an operation answers an output. */
interface Guard {
  readonly expr: Expr;
  /** What the failure says: `land must answer thud when input.fall_speed > hard_fall`. */
  readonly message: string;
}

/** The word of the last output of an operation whose outputs have `when`. */
const OTHERWISE = 'otherwise';

export interface OperationDecl {
  readonly name: string;
  readonly description: string;
  readonly input: string;
  readonly outputs: readonly OutputDecl[];
  readonly rules: readonly RuleUse[];
  readonly deprecated: boolean;
  readonly path: Path;
}

/** A named value: `kick_fall: { description, type: velocity, value: 100 }`, which an argument or a rule can name. */
export interface ValueDecl {
  readonly name: string;
  readonly description: string;
  /** The definition of the value; for a shared value, its definition in the manifest of its domain. */
  readonly type?: string;
  readonly value?: unknown;
  /** The URN of a value of another domain, whose type and value this value has. */
  readonly from?: string;
  /** The base of the definition of a shared value, which the manifest of its domain gives. */
  readonly base?: BaseType;
  readonly path: Path;
}

/** A named condition: a bool expression with parameters, which a rule, a condition or a `when` can call. */
interface ConditionDecl {
  readonly name: string;
  readonly description: string;
  readonly parameters: readonly string[];
  readonly parameterTypes: Readonly<Record<string, string>>;
  readonly text: string;
  readonly path: Path;
}

export interface ManifestDecl {
  readonly header: ManifestHeader;
  readonly definitions: readonly DefinitionDecl[];
  readonly rules: readonly RuleDecl[];
  readonly operations: readonly OperationDecl[];
  readonly values: readonly ValueDecl[];
  readonly conditions: readonly ConditionDecl[];
}

/** The name of a part, and of a namespace and a domain. */
export const NAME = /^[a-z][a-z0-9_]{0,62}$/;
/** The namespace of a contract: the namespace of its URNs, so lowercase letters, digits and hyphens. */
export const NAMESPACE = /^[a-z][a-z0-9-]{1,31}$/;
/** The name of a rule: also the camelCase names of JSON Schema, such as `minLength`. */
export const RULE_NAME = /^[a-z][A-Za-z0-9_]{0,62}$/;
/** A semver version, with an optional pre-release and build. */
const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The checks of the shape of one manifest, which report to `diagnostics`. */
class Reader {
  private readonly diagnostics: Diagnostics;

  constructor(diagnostics: Diagnostics) {
    this.diagnostics = diagnostics;
  }

  /** A value of the wrong shape: `manifest-shape`. */
  shape(path: Path, message: string): void {
    this.diagnostics.error('manifest-shape', path, message);
  }

  /** A map with only the keys of `allowed`, and each key of `required`. */
  map(value: unknown, path: Path, allowed: readonly string[], required: readonly string[]): Record<string, unknown> | undefined {
    if (!isRecord(value)) {
      this.shape(path, `${show(path)} must be a map`);
      return undefined;
    }
    for (const key of Object.keys(value)) {
      if (!allowed.includes(key)) this.shape([...path, key], `${show([...path, key])} is not a key here; the keys are ${allowed.join(', ')}`);
    }
    for (const key of required) {
      if (!Object.hasOwn(value, key)) this.shape([...path, key], `${show(path)} needs ${key}`);
    }
    return value;
  }

  text(value: unknown, path: Path): string | undefined {
    if (typeof value === 'string' && value.trim() !== '') return value;
    this.shape(path, `${show(path)} must be text that is not empty`);
    return undefined;
  }

  name(value: unknown, path: Path, pattern: RegExp = NAME): string | undefined {
    if (typeof value === 'string' && pattern.test(value)) return value;
    this.shape(path, `${show(path)} must be a name that matches ${pattern.source}`);
    return undefined;
  }

  names(value: unknown, path: Path, pattern: RegExp = NAME): string[] | undefined {
    if (!Array.isArray(value)) {
      this.shape(path, `${show(path)} must be a list of names`);
      return undefined;
    }
    const names: string[] = [];
    value.forEach((item, index) => {
      const name = this.name(item, [...path, index], pattern);
      if (name !== undefined) names.push(name);
    });
    return names;
  }

  flag(value: unknown, path: Path): boolean {
    if (value === undefined) return false;
    if (typeof value === 'boolean') return value;
    this.shape(path, `${show(path)} must be true or false`);
    return false;
  }

  /** `- even` or `- minimum: 1`: a name, or a map of one name to its argument. */
  ruleUses(value: unknown, path: Path): RuleUse[] {
    if (value === undefined) return [];
    if (!Array.isArray(value)) {
      this.shape(path, `${show(path)} must be a list of rule names, each with its argument where the rule has parameters`);
      return [];
    }
    const uses: RuleUse[] = [];
    value.forEach((item, index) => {
      const at = [...path, index];
      if (typeof item === 'string') {
        const rule = this.name(item, at, RULE_NAME);
        if (rule !== undefined) uses.push({ rule, path: at });
      } else if (isRecord(item) && Object.keys(item).length === 1) {
        const [key, argument] = Object.entries(item)[0]!;
        const rule = this.name(key, at, RULE_NAME);
        if (rule !== undefined) uses.push({ rule, argument: { value: argument }, path: at });
      } else {
        this.shape(at, `${show(at)} must be a rule name, or a map of one rule name to its argument`);
      }
    });
    return uses;
  }
}

function show(path: Path): string {
  return path.length === 0 ? 'the manifest' : path.join('.');
}

const CORE_TAGS = new Set(['str', 'int', 'float', 'bool', 'null', 'map', 'seq'].map((tag) => `tag:yaml.org,2002:${tag}`));

/**
 * Whether a manifest is plain data: each tag of the core schema, each key a scalar, and no merge key. Each
 * other construct is one manifest-shape problem at its line, before the document becomes values, so that it
 * gives no cascade of problems of its parts, and Node no warning.
 */
function plainData(document: ReturnType<typeof parseDocument>, lines: LineCounter, diagnostics: Diagnostics): boolean {
  let plain = true;
  const at = (node: unknown): number | undefined => (isNode(node) && node.range ? lines.linePos(node.range[0]).line : undefined);
  const problem = (node: unknown, message: string): void => {
    diagnostics.error('manifest-shape', [], message, at(node));
    plain = false;
  };
  visit(document, {
    Pair(_, pair) {
      if (!isScalar(pair.key)) problem(pair.key, 'a key must be a name, not a list or a map');
      else if (pair.key.value === '<<') problem(pair.key, 'YAML merge keys (<<) are not allowed in a manifest; write the keys out');
    },
    Node(_, node) {
      if (node.tag !== undefined && !CORE_TAGS.has(node.tag))
        problem(
          node,
          `${node.tag.replace('tag:yaml.org,2002:', '!!')} is not a tag of a manifest; write the value as text, a number, a boolean, a list or a map`,
        );
    },
  });
  return plain;
}

/** Reads the parts of a manifest. Undefined when the YAML does not parse or the header is wrong. */
/** How to read a manifest. `base`: a manifest at a git ref for gate 5, which may be older than the description of the domain. */
export interface ReadOptions {
  readonly ruleName?: RegExp;
  readonly base?: boolean;
}

export function readManifest(text: string, diagnostics: Diagnostics, options: ReadOptions = {}): ManifestDecl | undefined {
  const lines = new LineCounter();
  // The core schema of YAML 1.2, with no merge keys: a manifest is data, as JSON is.
  const document = parseDocument(text, { uniqueKeys: true, schema: 'core', merge: false, lineCounter: lines, logLevel: 'error' });
  if (document.errors.length > 0) {
    for (const error of document.errors) diagnostics.error('yaml-syntax', [], error.message.split('\n')[0]!, error.linePos?.[0]?.line);
    return undefined;
  }
  if (!plainData(document, lines, diagnostics)) return undefined;
  if (!isMap(document.contents)) {
    diagnostics.error('manifest-shape', [], 'the manifest must be a map');
    return undefined;
  }
  let root: Json;
  try {
    root = document.toJS() as Json;
  } catch (error) {
    // The guard of the YAML library against an alias bomb: a problem of the manifest, not of urn-forge.
    diagnostics.error(
      'manifest-shape',
      [],
      `the manifest cannot be read as data: ${(error as Error).message}; write the values out instead of so many aliases`,
    );
    return undefined;
  }
  const read = new Reader(diagnostics);
  const top = read.map(root, [], ['manifest', 'values', 'conditions', 'definitions', 'rules', 'operations'], ['manifest']);
  if (!top) return undefined;

  const header = readHeader(read, top['manifest'], options.base === true);
  if (!header) return undefined;

  const sections = {
    definitions: readSection(read, top['definitions'], { section: 'definitions', pattern: NAME }, readDefinition),
    rules: readSection(read, top['rules'], { section: 'rules', pattern: options.ruleName ?? NAME }, readRule),
    operations: readSection(read, top['operations'], { section: 'operations', pattern: NAME }, readOperation),
    values: readSection(read, top['values'], { section: 'values', pattern: NAME }, readValue),
    conditions: readSection(read, top['conditions'], { section: 'conditions', pattern: NAME }, readCondition),
  };
  return { header, ...sections };
}

/** The keys that a header needs. A manifest at a base from before 0.5.0 has no description; one of the working tree needs it. */
const neededKeys = (base: boolean): string[] => (base ? ['namespace', 'domain', 'version'] : ['namespace', 'domain', 'description', 'version']);

/** The description of the domain: an empty one for a manifest at a base that has none. */
function descriptionOf(read: Reader, value: unknown, base: boolean): string | undefined {
  if (value === undefined) return base ? '' : undefined;
  return read.text(value, ['manifest', 'description']);
}

/** A section of the manifest: a map of names to their parts, each read by `part`. */
function readSection<T>(
  read: Reader,
  value: unknown,
  { section, pattern }: { readonly section: string; readonly pattern: RegExp },
  part: (read: Reader, name: string, value: unknown, path: Path) => T | undefined,
): T[] {
  if (value === undefined) return [];
  if (!isRecord(value)) {
    read.shape([section], `${section} must be a map of names to their parts`);
    return [];
  }
  return Object.entries(value).flatMap(([name, decl]) => {
    const path: Path = [section, name];
    if (read.name(name, path, pattern) === undefined) return [];
    const found = part(read, name, decl, path);
    return found === undefined ? [] : [found];
  });
}

/** A named value: its definition and the value. */
function readValue(read: Reader, name: string, value: unknown, path: Path): ValueDecl | undefined {
  const decl = read.map(value, path, ['description', 'type', 'value', 'from'], ['description']);
  if (!decl) return undefined;
  const description = read.text(decl['description'], [...path, 'description']);
  if (description === undefined) return undefined;
  // A value of another domain: `from: urn:acme:sound:value:clap_base`, with no type and no value of its own.
  if (decl['from'] !== undefined) {
    const from = read.text(decl['from'], [...path, 'from']);
    if (decl['type'] !== undefined || decl['value'] !== undefined) read.shape(path, `${show(path)} has from: give no type and no value`);
    return from === undefined ? undefined : { name, description, from, path };
  }
  if (decl['type'] === undefined || decl['value'] === undefined) {
    read.shape(path, `${show(path)} needs type and value, or from`);
    return undefined;
  }
  const type = read.name(decl['type'], [...path, 'type']);
  return type === undefined ? undefined : { name, description, type, value: decl['value'], path };
}

/** A named condition: its parameters and its bool expression. */
function readCondition(read: Reader, name: string, value: unknown, path: Path): ConditionDecl | undefined {
  const decl = read.map(value, path, ['description', 'parameters', 'condition'], ['description', 'condition']);
  if (!decl) return undefined;
  const description = read.text(decl['description'], [...path, 'description']);
  const typed = readParameters(read, decl['parameters'], [...path, 'parameters']);
  const text = read.text(decl['condition'], [...path, 'condition']);
  const ok = description !== undefined && typed !== undefined && text !== undefined;
  return ok ? { name, description, parameters: Object.keys(typed), parameterTypes: typed, text, path } : undefined;
}

function readHeader(read: Reader, value: unknown, base: boolean): ManifestHeader | undefined {
  const path = ['manifest'];
  const header = read.map(value, path, ['namespace', 'domain', 'description', 'version', 'compatibility'], neededKeys(base));
  if (!header) return undefined;
  const namespace = typeof header['namespace'] === 'string' && NAMESPACE.test(header['namespace']) ? header['namespace'] : undefined;
  if (namespace === undefined) {
    read.shape(
      [...path, 'namespace'],
      `${show([...path, 'namespace'])} must be a URN namespace: 2 to 32 lowercase letters, digits and hyphens, starting with a letter, such as my-shop`,
    );
  }
  const domain = read.name(header['domain'], [...path, 'domain']);
  const version = typeof header['version'] === 'string' && SEMVER.test(header['version']) ? header['version'] : undefined;
  if (version === undefined) read.shape([...path, 'version'], `${show([...path, 'version'])} must be a semver version, such as 0.1.0`);
  let compatibility: ManifestHeader['compatibility'];
  if (header['compatibility'] !== undefined) {
    const at = [...path, 'compatibility'];
    const map = read.map(header['compatibility'], at, ['callers'], ['callers']);
    if (map && map['callers'] === 'ignore-unknown') compatibility = { callers: 'ignore-unknown' };
    else if (map) read.shape([...at, 'callers'], `${show([...at, 'callers'])} must be ignore-unknown`);
  }
  const description = descriptionOf(read, header['description'], base);
  if (namespace === undefined || domain === undefined || description === undefined || version === undefined) return undefined;
  return { namespace, domain, description, version, ...(compatibility ? { compatibility } : {}) };
}

/** The definition of a property of an object: the one that the object names, or the one of its name. */
export function propertyType(object: Pick<DefinitionDecl, 'propertyTypes'>, property: string): string {
  return object.propertyTypes?.[property] ?? property;
}

function readDefinition(read: Reader, name: string, value: unknown, path: Path): DefinitionDecl | undefined {
  const decl = read.map(
    value,
    path,
    ['description', 'type', 'properties', 'items', 'values', 'keys', 'tag', 'variants', 'identifier', 'rules', 'deprecated'],
    ['description', 'type'],
  );
  if (!decl) return undefined;
  const description = read.text(decl['description'], [...path, 'description']);
  const type = read.name(decl['type'], [...path, 'type']);
  const rules = read.ruleUses(decl['rules'], [...path, 'rules']);
  const deprecated = read.flag(decl['deprecated'], [...path, 'deprecated']);
  if (description === undefined || type === undefined) return undefined;

  // properties and identifier belong to type: object; items to type: array.
  const only = (key: string, base: BaseType): boolean => {
    if (decl[key] === undefined) return true;
    if (type === base) return true;
    read.shape([...path, key], `${show([...path, key])} is only for a definition of type: ${base}`);
    return false;
  };
  let properties: string[] | undefined;
  const propertyTypes: Record<string, string> = {};
  if (decl['properties'] !== undefined && only('properties', 'object')) {
    const raw = decl['properties'];
    if (!Array.isArray(raw)) read.shape([...path, 'properties'], `${show([...path, 'properties'])} must be a list of names`);
    else {
      properties = [];
      raw.forEach((item, index) => {
        const at = [...path, 'properties', index];
        // A property with its own definition: a map of one key, its name to the name of the definition.
        if (isRecord(item)) {
          const entries = Object.entries(item);
          if (entries.length !== 1) {
            read.shape(at, `${show(at)} must be a name, or one name with its definition, such as { rules: rule_uses }`);
            return;
          }
          const [property, definition] = entries[0]!;
          const name = read.name(property, at);
          const type = read.name(definition, [...at, property]);
          if (name === undefined || type === undefined) return;
          properties!.push(name);
          if (type !== name) propertyTypes[name] = type;
          return;
        }
        const name = read.name(item, at);
        if (name !== undefined) properties!.push(name);
      });
    }
  }
  const items = decl['items'] !== undefined && only('items', 'array') ? read.name(decl['items'], [...path, 'items']) : undefined;
  const values = decl['values'] !== undefined && only('values', 'map') ? read.name(decl['values'], [...path, 'values']) : undefined;
  const keys = decl['keys'] !== undefined && only('keys', 'map') ? read.name(decl['keys'], [...path, 'keys']) : undefined;
  const tag = decl['tag'] !== undefined && only('tag', 'union') ? read.name(decl['tag'], [...path, 'tag']) : undefined;
  let variants: readonly string[] | Record<string, string> | undefined;
  if (decl['variants'] !== undefined && only('variants', 'union')) {
    const raw = decl['variants'];
    if (tag !== undefined) {
      if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
        read.shape(
          [...path, 'variants'],
          `${show([...path, 'variants'])} of a union with a tag maps each value of the tag to its variant, such as { circle: circle }`,
        );
      else {
        const named: Record<string, string> = {};
        for (const [value, variant] of Object.entries(raw)) {
          const name = read.name(variant, [...path, 'variants', value]);
          if (name !== undefined) named[value] = name;
        }
        variants = named;
      }
    } else {
      variants = read.names(raw, [...path, 'variants']);
    }
  }
  const identifier = decl['identifier'] !== undefined && only('identifier', 'object') ? read.name(decl['identifier'], [...path, 'identifier']) : undefined;
  if (type === 'object' && decl['properties'] === undefined) read.shape([...path, 'properties'], `${show(path)} is of type: object, so it needs properties`);
  if (type === 'array' && decl['items'] === undefined) read.shape([...path, 'items'], `${show(path)} is of type: array, so it needs items`);
  if (type === 'map' && decl['values'] === undefined) read.shape([...path, 'values'], `${show(path)} is of type: map, so it needs values`);
  if (type === 'union' && decl['variants'] === undefined) read.shape([...path, 'variants'], `${show(path)} is of type: union, so it needs variants`);

  return {
    name,
    description,
    type,
    ...(properties ? { properties } : {}),
    ...(Object.keys(propertyTypes).length > 0 ? { propertyTypes } : {}),
    ...(items ? { items } : {}),
    ...(values ? { values } : {}),
    ...(keys ? { keys } : {}),
    ...(tag ? { tag } : {}),
    ...(variants ? { variants } : {}),
    ...(identifier ? { identifier } : {}),
    rules,
    deprecated,
    path,
  };
}

/**
 * An output of an operation: `- booking` or `- booking: [rules]` (the definition of its name, or no value when
 * there is none), `- run: velocity` (one value of a definition), or `- run: { value: velocity, rules: [rules] }`.
 */
function readOutput(read: Reader, entry: unknown, at: Path): OutputDecl | undefined {
  if (typeof entry === 'string') {
    const object = read.name(entry, at);
    return object === undefined ? undefined : { object, rules: [], path: at };
  }
  const [key, form] = isRecord(entry) && Object.keys(entry).length === 1 ? Object.entries(entry)[0]! : [];
  const object = key === undefined ? undefined : read.name(key, at);
  if (object === undefined) {
    read.shape(at, `${show(at)} must be the name of an output, or a map of one output name to its rules, its definition, or both`);
    return undefined;
  }
  if (form === OTHERWISE) return { object, rules: [], otherwise: true, path: at };
  if (typeof form === 'string') {
    const value = read.name(form, [...at, object]);
    return value === undefined ? undefined : { object, value, rules: [], path: at };
  }
  return isRecord(form) ? readOutputMap(read, object, form, at) : { object, rules: read.ruleUses(form, [...at, object]), path: at };
}

/** `- run: { value: velocity, rules: [rules], when: <expression> }`: an output with a definition, its rules, its guard. */
function readOutputMap(read: Reader, object: string, form: Record<string, unknown>, at: Path): OutputDecl | undefined {
  const where = [...at, object];
  const map = read.map(form, where, ['value', 'rules', 'when'], []);
  if (!map) return undefined;
  const value = map['value'] === undefined ? undefined : read.name(map['value'], [...where, 'value']);
  const rules = map['rules'] === undefined ? [] : read.ruleUses(map['rules'], [...where, 'rules']);
  const when = map['when'] === undefined ? undefined : read.text(map['when'], [...where, 'when']);
  return { object, ...(value === undefined ? {} : { value }), rules, ...guardOf(when), path: at };
}

/** The guard of an output map: `when: <expression>`, or `when: otherwise`. */
function guardOf(when: string | undefined): Pick<OutputDecl, 'when' | 'otherwise'> {
  if (when === OTHERWISE) return { otherwise: true };
  return when === undefined ? {} : { when };
}

/** Either each output has `when` and the last one is `otherwise`, or no output has either. */
function checkGuards(read: Reader, outputs: readonly OutputDecl[], at: Path): void {
  const guarded = outputs.filter((o) => o.when !== undefined || o.otherwise === true);
  if (guarded.length === 0) return;
  const last = outputs.at(-1);
  for (const output of outputs) {
    const path = output.path;
    if (output.otherwise === true && output !== last) read.shape(path, `${show(path)} is otherwise: only the last output can be otherwise`);
    else if (output !== last && output.when === undefined) read.shape(path, `${show(path)} needs when, as each other output of the operation has`);
    else if (output === last && output.otherwise !== true) read.shape(path, `${show(path)} is the last output: give it otherwise, as the outputs have when`);
  }

  if (outputs.length === 1) read.shape(at, `${show(at)} has one output: it needs no when and no otherwise`);
}

/** The parameters of a rule, each with its definition: a list of definitions, or a map of names to definitions. */
function readParameters(read: Reader, value: unknown, path: Path): Record<string, string> | undefined {
  if (value === undefined) return {};
  if (isRecord(value)) return typedParameters(read, value, path);
  const names = read.names(value, path);
  return names && Object.fromEntries(names.map((n) => [n, n]));
}

/** `parameters: { rise: velocity, push: velocity }`: each name to its definition. */
function typedParameters(read: Reader, value: Record<string, unknown>, path: Path): Record<string, string> | undefined {
  const typed: Record<string, string> = {};
  for (const [key, type] of Object.entries(value)) {
    const name = read.name(key, [...path, key]);
    const definition = read.name(type, [...path, key]);
    if (name === undefined || definition === undefined) return undefined;
    typed[name] = definition;
  }
  return typed;
}

function readRule(read: Reader, name: string, value: unknown, path: Path): RuleDecl | undefined {
  // message is the name of urn-forge 0.2 for failure_message: say what to write.
  const renamed = isRecord(value) && Object.hasOwn(value, 'message');
  if (renamed) read.shape([...path, 'message'], `${show([...path, 'message'])} is now failure_message: rename the key`);
  const fields = renamed ? Object.fromEntries(Object.entries(value as Record<string, unknown>).filter(([key]) => key !== 'message')) : value;
  const decl = read.map(
    fields,
    path,
    ['description', 'parameters', 'rule', 'failure_message', 'deprecated'],
    renamed ? ['description', 'rule'] : ['description', 'rule', 'failure_message'],
  );
  if (!decl || renamed) return undefined;
  const description = read.text(decl['description'], [...path, 'description']);
  const typed = readParameters(read, decl['parameters'], [...path, 'parameters']);
  const parameters = typed && Object.keys(typed);
  const text = read.text(decl['rule'], [...path, 'rule']);
  const failureMessage = read.text(decl['failure_message'], [...path, 'failure_message']);
  const deprecated = read.flag(decl['deprecated'], [...path, 'deprecated']);
  if (description === undefined || parameters === undefined || text === undefined || failureMessage === undefined) return undefined;
  return { name, description, parameters, parameterTypes: typed ?? {}, text, failureMessage, deprecated, path };
}

function readOperation(read: Reader, name: string, value: unknown, path: Path): OperationDecl | undefined {
  const decl = read.map(value, path, ['description', 'input', 'output', 'rules', 'deprecated'], ['description', 'input', 'output']);
  if (!decl) return undefined;
  const description = read.text(decl['description'], [...path, 'description']);
  const input = read.name(decl['input'], [...path, 'input']);
  const rules = read.ruleUses(decl['rules'], [...path, 'rules']);
  const deprecated = read.flag(decl['deprecated'], [...path, 'deprecated']);
  const outputs: OutputDecl[] = [];
  const outputPath = [...path, 'output'];
  if (!Array.isArray(decl['output']) || decl['output'].length === 0) {
    read.shape(outputPath, `${show(outputPath)} must be a list of one or more objects, each with its rules`);
  } else {
    decl['output'].forEach((entry, index) => {
      const at = [...outputPath, index];
      const output = readOutput(read, entry, at);
      if (output) outputs.push(output);
    });
  }
  checkGuards(read, outputs, outputPath);
  if (description === undefined || input === undefined) return undefined;
  return { name, description, input, outputs, rules, deprecated, path };
}
