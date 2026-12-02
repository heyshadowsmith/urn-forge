// The home page's snippets: one sentence of prose, followed into the contract, the generated code,
// the checks and the agent's code. The contract is the home page's real admissions.manifest.yaml, built
// up section by section as a diff; the generated code is an excerpt of the real file (urn-forge 0.3.0),
// and each output is a real run (flow.runs.ts). Four threads mark the same idea in each step; they
// are highlighted at build time.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { codeBlock, type Mark } from './highlight';
import { flowRuns } from './flow.runs';

export type Core = 'correct' | 'offbyone' | 'everyone';

/** The contract as it grows: one version for each step that adds a section to it. */
export type Build = 'header' | 'definitions' | 'operation' | 'rules';

/** The example, or its schema. */
export type View = 'example' | 'schema';

export interface Data {
  /**
   * The file of each step, with each long section that did not change folded into one line: as the
   * example, and as its schema (each key with what the manifest language says of it, from urn-forge's own contract).
   */
  build: Record<Build, Record<View, string>>;
  generated: string;
  noCode: string;
  code: Record<Core, string>;
  test: Record<Core, string>;
  verify: Record<Core, string>;
}

declare const data: Data;
export { data };

// The threads: 1 admit (the operation), 2 a visitor (its definition), 3 if their age is 18 or more
// (the rule is_adult, and the definition of age), 4 if not, refuse (the refusal, and the rule is_minor).

// The head of admissions.manifest.yaml.
const header = `manifest:
  namespace: shadow-arena
  domain: admissions
  description: Who may enter the arena
  version: 0.1.0`;

// The definitions, as they are in admissions.manifest.yaml.
// In the order of the request: a visitor, their age, and a refusal.
const definitions = `definitions:
  visitor:
    description: A visitor
    type: object
    properties: [age]
    rules:
      - required: [age]

  age:
    description: The age of a visitor, in years
    type: integer
    rules:
      - minimum: 0

  refusal:
    description: The visitor cannot come in
    type: object
    properties: [age]
    rules:
      - required: [age]`;

// "visitor" first is the name of its definition; "age" is twice in visitor, then the name of its own (2).
const definitionMarks: Mark[] = [
  { text: 'visitor', thread: 2, nth: 0 },
  { text: 'age', thread: 3, nth: 2 },
  { text: 'refusal', thread: 4 },
];

// The rules, as they are in admissions.manifest.yaml.
const rules = `rules:
  is_adult:
    description: The visitor is 18 or older
    rule: input.age >= 18
    failure_message: The visitor is under 18

  is_minor:
    description: The visitor is under 18
    rule: input.age < 18
    failure_message: The visitor is 18 or older`;

const rulesMarks: Mark[] = [
  { text: 'is_adult', thread: 3 },
  { text: 'input.age >= 18', thread: 3 },
  { text: 'is_minor', thread: 4 },
  { text: 'input.age < 18', thread: 4 },
];

// The operation, as it is in admissions.manifest.yaml.
const operation = `operations:
  admit:
    description: Admit a visitor
    input: visitor
    output:
      - visitor: [is_adult]
      - refusal: [is_minor]`;

// Marks are on names and conditions, never in a description. "visitor" is in the description (0),
// the input (1), and the first answer (2).
const operationMarks: Mark[] = [
  { text: 'admit', thread: 1 },
  { text: 'visitor', thread: 2, nth: 1 },
  { text: 'visitor', thread: 2, nth: 2 },
  { text: 'is_adult', thread: 3 },
  { text: 'refusal', thread: 4 },
  { text: 'is_minor', thread: 4 },
];

// Three excerpts of src/generated/admissions.generated.ts, without their doc comments: the types of the
// definitions, the type of the operation, and the checks of its answers.
const generated = `export interface Visitor {
  readonly age: Age;
}

export type Age = number;

// …
export type AdmitAnswer = Answer<"visitor", Visitor> | Answer<"refusal", Refusal>;

export interface DomainCore {
  readonly admit: (input: Visitor) => AdmitAnswer;
}

// …
      case "visitor":
        if (!$holds(() => (((input as any)["age"] as any) >= (18 as any)))) {
      case "refusal":
        if (!$holds(() => (((input as any)["age"] as any) < (18 as any)))) {`;

const generatedMarks: Mark[] = [
  { text: 'type Age', thread: 3 },
  { text: 'interface Visitor', thread: 2 },
  { text: 'Answer<"visitor", Visitor>', thread: 3 },
  { text: 'Answer<"refusal", Refusal>', thread: 4 },
  { text: 'admit', thread: 1 },
  { text: 'input: Visitor', thread: 2 },
  { text: '(((input as any)["age"] as any) >= (18 as any))', thread: 3 },
  { text: '(((input as any)["age"] as any) < (18 as any))', thread: 4 },
];

// The three cores: the correct one, and two real mistakes of an agent. Each is all of src/core.ts but its import.
const code: Record<Core, string> = {
  correct: `export const core = {
  admit: (visitor) =>
    visitor.age >= 18
      ? answer('visitor', visitor)
      : answer('refusal', { age: visitor.age }),
} satisfies DomainCore;`,
  offbyone: `export const core = {
  admit: (visitor) =>
    visitor.age > 18
      ? answer('visitor', visitor)
      : answer('refusal', { age: visitor.age }),
} satisfies DomainCore;`,
  everyone: `export const core = {
  admit: (visitor) => answer('visitor', visitor),
} satisfies DomainCore;`,
};

const codeMarks: Record<Core, Mark[]> = {
  correct: [
    { text: 'admit', thread: 1 },
    { text: '(visitor)', thread: 2 },
    { text: 'visitor.age >= 18', thread: 3 },
    { text: "answer('visitor', visitor)", thread: 3 },
    { text: "answer('refusal', { age: visitor.age })", thread: 4 },
  ],
  offbyone: [
    { text: 'admit', thread: 1 },
    { text: '(visitor)', thread: 2 },
    { text: 'visitor.age > 18', thread: 3, bug: true },
    { text: "answer('visitor', visitor)", thread: 3 },
    { text: "answer('refusal', { age: visitor.age })", thread: 4 },
  ],
  everyone: [
    { text: 'admit', thread: 1 },
    { text: '(visitor)', thread: 2 },
    { text: "answer('visitor', visitor)", thread: 3, bug: true },
  ],
};

// The language of a manifest, from urn-forge's own contract: self/contract_language/contract_language.manifest.yaml
// declares each key of a manifest as a definition, and the tests check each manifest with it. The schema
// view of the file comes from it, so it changes when the language changes.
const SELF = fileURLToPath(new URL('../../../packages/urn-forge/self/contract_language/contract_language.manifest.yaml', import.meta.url));

interface LanguageDefinition {
  type?: string;
  properties?: (string | Record<string, string>)[];
  items?: string;
  keys?: string;
  values?: string;
}

const language = (parse(readFileSync(SELF, 'utf8')) as { definitions: Record<string, LanguageDefinition> }).definitions;

function definitionOf(name: string): LanguageDefinition {
  const found = language[name];
  if (!found) throw new Error(`the manifest language has no definition ${name}`);
  return found;
}

/** The definition of a property of an object of the language: the property itself, or its own definition. */
function propertyOf(object: string, key: string): string {
  for (const p of definitionOf(object).properties ?? []) {
    if (p === key) return p;
    if (typeof p === 'object' && key in p) return p[key];
  }
  throw new Error(`the manifest language has no key ${key} in ${object}`);
}

// What the Schema view says of each definition of the language that the page shows: shorter than its
// description in urn-forge's contract, for a reader, person or agent, who sees the manifest for the first time. The view
// takes its structure from the contract. A definition that the page shows needs a text here, and a text
// here needs a definition of the language: either way the build fails, so the two do not drift apart.
const SHORT: Record<string, string> = {
  manifest_header: 'Whose contract this is, and its version',
  namespace_name: 'Who owns the contract',
  domain_name: 'What the contract covers',
  version: 'The version of the contract',
  definition_declarations: 'The values of the domain',
  definition_declaration: 'One value, and the rules that it keeps',
  description: 'What this part means, for people and agents',
  type_reference: 'The kind of value, or another definition',
  property_entries: 'The properties of the object',
  rule_uses: 'The rules that each value keeps',
  rule_use: 'One rule, with its argument',
  rule_declarations: 'The named rules of the domain',
  rule_declaration: 'One condition, with a name',
  rule_text: 'The condition, which must be true',
  failure_text: 'What a failure says',
  operation_declarations: 'What the domain does',
  operation_declaration: 'One operation: its input and its answers',
  definition_name: 'The definition of what the caller sends',
  output_entries: 'The answers that the operation can give',
  output_entry: 'One answer, and the rules that are true of it',
};

for (const name of Object.keys(SHORT)) definitionOf(name);

/** What the Schema view says of a definition of the language, in a few words. */
function meaningOf(name: string): string {
  definitionOf(name);
  const text = SHORT[name];
  if (!text) throw new Error(`the Schema view has no short text for the definition ${name} of the manifest language`);
  return text;
}

/**
 * A section of the example as its schema, line for line: each key stays, and its value gives way to
 * what the manifest language says of it, as a comment. A name of the domain (visitor, admit) stays
 * too, with what a part of its kind is; an item of a list says what an item is.
 */
function schemaOf(example: string): string {
  const stack: { indent: number; definition: string }[] = [{ indent: -1, definition: 'manifest' }];
  return example
    .split('\n')
    .map((line) => {
      if (line.trim() === '') return line;
      const m = /^( *)(- )?([a-z_]+):(?: (.+))?$/.exec(line);
      if (!m) throw new Error(`no schema for the line "${line}"`);
      const indent = m[1].length;
      while (stack.length > 1 && stack[stack.length - 1].indent >= indent) stack.pop();
      const parent = stack[stack.length - 1].definition;
      const container = definitionOf(parent);
      if (m[2]) {
        if (!container.items) throw new Error(`no item in the line "${line}"`);
        return `${m[1]}-  # ${meaningOf(container.items)}`;
      }
      const value = container.type === 'map' ? container.values! : propertyOf(parent, m[3]);
      if (m[4] === undefined) stack.push({ indent, definition: value });
      return `${m[1]}${m[3]}:  # ${meaningOf(value)}`;
    })
    .join('\n');
}

// The sections of admissions.manifest.yaml, in the order of the file.
type SectionName = 'header' | 'definitions' | 'rules' | 'operations';
// `lines`: the idea of a line that is not a named block, by its index in the section. In the header,
// the URN of the page names two of them: namespace (5) and domain (6).
const sections: { name: SectionName; text: string; marks: Mark[]; lines?: Record<number, number> }[] = [
  { name: 'header', text: header, marks: [], lines: { 1: 5, 2: 6 } },
  { name: 'definitions', text: definitions, marks: definitionMarks },
  { name: 'rules', text: rules, marks: rulesMarks },
  { name: 'operations', text: operation, marks: operationMarks },
];

// Each step adds sections to the file: the sections that it has, and the ones that it adds.
const builds: Record<Build, { has: SectionName[]; adds: SectionName[] }> = {
  header: { has: ['header'], adds: ['header'] },
  definitions: { has: ['header', 'definitions'], adds: ['definitions'] },
  rules: { has: ['header', 'definitions', 'rules'], adds: ['rules'] },
  operation: { has: ['header', 'definitions', 'rules', 'operations'], adds: ['operations'] },
};

// A section that did not change and is longer than this folds into one line.
const FOLD_OVER = 8;

// The URN of the contract, from its header, and the kind of part that each section holds.
const contractUrn = `urn:${/namespace: (\S+)/.exec(header)![1]}:${/domain: (\S+)/.exec(header)![1]}`;
const KIND: Partial<Record<SectionName, string>> = { definitions: 'definition', rules: 'rule', operations: 'operation' };

/**
 * The example with the URN of each name that has one, as a comment on its line: the key manifest (the
 * URN of the contract), and the name of each definition, rule and operation (the URN of that part). The
 * lines stay the same, so the diff and the blocks stay on them.
 */
function withUrns(name: SectionName, text: string): string {
  return text
    .split('\n')
    .map((line) => {
      if (name === 'header' && line === 'manifest:') return `${line}  # ${contractUrn}`;
      const part = KIND[name] ? /^ {2}([a-z_]+):$/.exec(line)?.[1] : undefined;
      return part ? `${line}  # ${contractUrn}:${KIND[name]}:${part}` : line;
    })
    .join('\n');
}

/**
 * The idea of each line of a section that belongs to a named block of it (a definition, a rule, an
 * operation) that a mark names: the block is its name line and the lines under it. Hovering the idea
 * in the request gives the whole block a background.
 */
function blocksOf(section: { text: string; marks: Mark[]; lines?: Record<number, number> }): Map<number, number> {
  const named = new Map(section.marks.filter((m) => /^[a-z_]+$/.test(m.text)).map((m) => [m.text, m.thread]));
  const ideas = new Map<number, number>(Object.entries(section.lines ?? {}).map(([i, n]) => [Number(i), n]));
  const lines = section.text.split('\n');
  lines.forEach((line, i) => {
    const thread = named.get(/^ {2}([a-z_]+):$/.exec(line)?.[1] ?? '');
    if (thread === undefined) return;
    ideas.set(i, thread);
    for (let j = i + 1; j < lines.length && /^ {3,}\S/.test(lines[j]); j++) ideas.set(j, thread);
  });
  return ideas;
}

async function version(build: Build, view: View): Promise<string> {
  const { has, adds } = builds[build];
  let text = '';
  let last = 0; // the number of the last line so far
  const lineClass = new Map<number, string>();
  for (const section of sections.filter((x) => has.includes(x.name))) {
    const added = adds.includes(section.name);
    if (text !== '') {
      text += '\n\n';
      last += 1; // the blank line between two sections
      if (added) lineClass.set(last, 'uf-add');
    }
    const first = last + 1;
    const count = section.text.split('\n').length;
    if (!added && count > FOLD_OVER) {
      text += `# … ${section.name}: ${count} lines, unchanged`;
      lineClass.set(first, 'uf-fold');
      last = first;
    } else {
      text += view === 'example' ? withUrns(section.name, section.text) : schemaOf(section.text);
      if (added) {
        const blocks = blocksOf(section);
        for (let k = 0; k < count; k++) lineClass.set(first + k, `uf-add${blocks.has(k) ? ` uf-line uf-line-t${blocks.get(k)}` : ''}`);
      }
      last = first + count - 1;
    }
  }
  return codeBlock(text, 'yaml', [], { lineClass });
}

export default {
  // In the dev server, a change to the manifest language builds the schema again.
  watch: [SELF],
  async load(): Promise<Data> {
    const cores: Core[] = ['correct', 'offbyone', 'everyone'];
    const out: Data = {
      build: {} as Data['build'],
      generated: await codeBlock(generated, 'ts', generatedMarks),
      noCode: await codeBlock(flowRuns.noCode, 'text'),
      code: {} as Data['code'],
      test: {} as Data['test'],
      verify: {} as Data['verify'],
    };
    for (const build of Object.keys(builds) as Build[]) {
      out.build[build] = { example: await version(build, 'example'), schema: await version(build, 'schema') };
    }
    for (const core of cores) {
      out.code[core] = await codeBlock(code[core], 'ts', codeMarks[core]);
      out.test[core] = await codeBlock(flowRuns[core], 'text');
      out.verify[core] = flowRuns[`${core}Verify`];
    }
    return out;
  },
};
