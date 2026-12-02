/**
 * urn-forge's own contract is the source of truth of its vocabulary (decisions 6 and 13 of the plan of
 * urn-forge's own contract). Each list of self/ equals its source in the package, and each page names
 * each item of it, and no item that it does not have. Each domain of self/ has the version of the
 * package, and a definition that two domains declare is the same in each.
 */
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { FUNCTIONS, signatures } from '../src/cel/functions.js';
import { CODES, COMMANDS } from '../src/codes.js';
import { STEPS } from '../src/gherkin/steps.js';
import { standard } from '../src/rules.js';
import { GATES } from '../src/verify/types.js';
import { brokenBy, decide } from '../src/self.js';
import { check as selfCheck } from '../self/enforcement/generated/enforcement.generated.js';
import { readdirSync } from 'node:fs';

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

/** A manifest of self/, as the tests read it. */
interface SelfManifest {
  readonly manifest: { readonly version: string; readonly domain: string };
  readonly definitions: Record<string, { rules?: (string | Record<string, unknown>)[] }>;
  readonly rules?: Record<string, unknown>;
  readonly operations?: Record<string, { output: Record<string, unknown[]>[]; rules?: Record<string, unknown>[] }>;
}
/** The five domains of self/, one for each capability of urn-forge. */
const DOMAINS = ['contract_language', 'contract_evolution', 'verification', 'enforcement', 'reporting'] as const;
const manifests: SelfManifest[] = DOMAINS.map((d) => parse(read(`self/${d}/${d}.manifest.yaml`)) as SelfManifest);
/** A definition of self/, from the first domain that declares it: a test keeps each copy equal. */
const definitionOf = (name: string) => manifests.find((m) => Object.hasOwn(m.definitions, name))?.definitions[name];
/** An operation of self/, from the one domain that has it. */
const operationOf = (name: string) => {
  const operation = manifests.map((m) => m.operations?.[name]).find((o) => o !== undefined);
  if (!operation) throw new Error(`${name} is not an operation of self/`);
  return operation;
};
/** The choices of the enum of a definition of self/. */
const choices = (definition: string): string[] => {
  const rule = definitionOf(definition)?.rules?.find((r): r is { enum: string[] } => typeof r === 'object' && 'enum' in r);
  if (!rule) throw new Error(`${definition} has no enum in self/`);
  return rule.enum;
};

const AGENTS = read('AGENTS.md');
const SKILL = read('skills/urn-forge/SKILL.md');
const CLI = read('../../docs/reference/cli.md');
const SYNTAX = read('../../docs/reference/syntax.md');
const MANIFEST = read('../../docs/reference/manifest.md');

/** The part of a page from a heading to the next heading of its level. */
const section = (page: string, heading: string): string => {
  const start = page.indexOf(`\n${heading}\n`);
  if (start < 0) throw new Error(`no heading ${heading}`);
  const level = heading.split(' ')[0]!;
  const next = page.indexOf(`\n${level} `, start + heading.length + 2);
  return page.slice(start, next < 0 ? undefined : next);
};

describe('the vocabulary of self/', () => {
  it('is the vocabulary of the package', () => {
    expect(choices('code')).toEqual(Object.keys(CODES));
    expect(choices('standard_rule_name')).toEqual(Object.keys(standard().rules));
    expect(choices('function_name')).toEqual(Object.keys(FUNCTIONS));
    expect(choices('step_kind')).toEqual(Object.keys(STEPS));
    expect(choices('gate_name')).toEqual([...GATES]);
  });

  it('has the version of the package, in each domain', () => {
    const version = (JSON.parse(read('package.json')) as { version: string }).version;
    for (const m of manifests) expect(m.manifest.version, m.manifest.domain).toBe(version);
  });

  it('declares a definition or a rule that two domains share the same in each one', () => {
    // A domain cannot read a definition of another: each one that needs it declares it, and the copies are equal.
    const differ: string[] = [];
    for (const section of ['definitions', 'rules'] as const) {
      const first = new Map<string, { domain: string; text: string }>();
      for (const m of manifests) {
        for (const [name, part] of Object.entries(m[section] ?? {})) {
          const text = JSON.stringify(part);
          const seen = first.get(name);
          if (!seen) first.set(name, { domain: m.manifest.domain, text });
          else if (seen.text !== text) differ.push(`${section}.${name} of ${m.manifest.domain} and of ${seen.domain}`);
        }
      }
    }
    expect(differ).toEqual([]);
  });

  it('has each operation in one domain', () => {
    const names = manifests.flatMap((m) => Object.keys(m.operations ?? {}));
    expect(names).toHaveLength(new Set(names).size);
  });

  it('is named on each page, item by item', () => {
    for (const code of choices('code')) {
      expect(AGENTS, `AGENTS.md: ${code}`).toContain(`\`${code}\``);
      expect(SKILL, `SKILL.md: ${code}`).toContain(`\`${code}\``);
      expect(CLI, `cli.md: ${code}`).toContain(`\`${code}\``);
    }
    for (const rule of choices('standard_rule_name')) {
      expect(AGENTS, `AGENTS.md: ${rule}`).toContain(`\`${rule}\``);
      expect(MANIFEST, `manifest.md: ${rule}`).toContain(`\`${rule}\``);
    }
    for (const fn of choices('function_name')) {
      const named = new RegExp(`[\`.]${fn.replace('.', '\\.')}[\`(]`);
      expect(AGENTS, `AGENTS.md: ${fn}`).toMatch(named);
      expect(SYNTAX, `syntax.md: ${fn}`).toMatch(named);
    }
    for (const gate of choices('gate_name')) expect(CLI, `cli.md: ${gate}`).toContain(gate);
  });

  it('is the only vocabulary that the pages name', () => {
    const codes = new Set(choices('code'));
    // Each row of a table of codes names one code first.
    const rows = (text: string): string[] => [...text.matchAll(/^\| `([a-z][a-z-]*)` \|/gm)].map((m) => m[1]!);
    for (const code of rows(section(AGENTS, '## The codes'))) expect(codes.has(code), `AGENTS.md names ${code}`).toBe(true);
    for (const code of rows(section(CLI, '## Diagnostics'))) expect(codes.has(code), `cli.md names ${code}`).toBe(true);
    // The skill lists the codes of each area in one row: each name with a hyphen, or a single word that is a code.
    for (const line of SKILL.split('\n').filter((l) => l.startsWith('| The ') && l.includes('`'))) {
      for (const [, name] of line.matchAll(/`([a-z][a-z-]*)`/g)) expect(codes.has(name!), `SKILL.md names ${name}`).toBe(true);
    }
  });
});

describe('urn-forge through its own harness', () => {
  // The functions of the operations of self/ that the shell of urn-forge uses. The shell calls them only
  // with decide() of src/self.ts, which runs them through the harness of self/.
  const DECLARED = ['fixOf', 'allowsWeaker', 'allowsBreaking', 'gatePasses', 'uncoveredRules'];
  // Each file of src: a new module cannot call a decision outside the harness without this test failing.
  const SHELL = readdirSync(new URL('../src/', import.meta.url), { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts'))
    .map((f) => `src/${f.split('\\').join('/')}`);

  it('calls no declared decision but through the harness', () => {
    const direct: string[] = [];
    for (const file of SHELL) {
      read(file)
        .split('\n')
        .forEach((line, i, lines) => {
          // A definition, and a line marked "self:" or after such a comment, is the implementation, not a call.
          if (/^\s*(export )?function /.test(line) || /\/\/ self:/.test(lines[i - 1] ?? '') || /\/\/ self:/.test(line)) return;
          for (const name of DECLARED) if (new RegExp(`(?<![\\w.])${name}\\(`).test(line)) direct.push(`${file}:${i + 1}: ${line.trim()}`);
        });
    }
    expect(direct).toEqual([]);
  });
});

describe('the results in self/', () => {
  const booking = {
    reference: 'ABCDEFGH',
    party_size: 4,
    state: 'confirmed',
    starts_at: '2026-11-24T19:00:00Z',
    ends_at: '2026-11-24T21:00:00Z',
    contact: { email: 'ada@example.com' },
  };
  const kept = (definition: 'check_accepted' | 'check_refused' | 'call_answered' | 'call_refused', value: unknown): string[] => {
    const result = selfCheck(definition, value);
    return result.ok ? [] : result.failures.map((f) => `${f.rule} of ${f.definition} at ${f.path}`);
  };

  it('are the results of a generated file', async () => {
    const { core } = await import('./fixtures/booking/core.js');
    const generated = await import('./fixtures/booking/generated/booking.generated.js');
    expect(kept('check_accepted', generated.check('booking', booking))).toEqual([]);
    expect(kept('check_refused', generated.check('booking', { ...booking, party_size: 0 }))).toEqual([]);
    expect(kept('call_answered', generated.runOperation(core, 'seat_booking', { reference: 'ABCDEFGH', stored_booking: booking }))).toEqual([]);
    expect(kept('call_refused', generated.runOperation(core, 'seat_booking', { reference: 'ABCDEFGH' }))).toEqual([]);
    const other = { seat_booking: () => ({ output: 'receipt', value: {} }) } as never;
    expect(kept('call_refused', generated.runOperation(other, 'seat_booking', { reference: 'ABCDEFGH', stored_booking: booking }))).toEqual([]);
  });

  it('stop a report of a command that breaks them', () => {
    expect(brokenBy('verify_report', { ok: false, gates: [], domains: [], warnings: 0, problems: [] })).toBeUndefined();
    expect(brokenBy('verify_report', { ok: false, problems: [] })).toMatch(/required of verify_report/);
    const error = { code: 'drift', severity: 'error', message: 'M', fix: 'F' };
    expect(brokenBy('verify_report', { ok: true, gates: [], domains: [], warnings: 0, problems: [error] })).toMatch(
      /^urn-forge broke its own contract: an_error_fails of verify_report/,
    );
    expect(brokenBy('compile_report', { ok: false, files: [], problems: [{ ...error, file: null }] })).toMatch(/at problems\[0\]\.file/);
  });
});

describe('the meaning of each item in self/', () => {
  // The argument of a rule use of an output of an operation of self/: a map of each item to its meaning.
  const meanings = (operation: string, output: string, rule: string): Record<string, unknown> => {
    const uses = operationOf(operation).output.find((o) => Object.hasOwn(o, output))?.[output] ?? [];
    const use = uses.find((u) => typeof u === 'object' && u !== null && Object.hasOwn(u, rule)) as Record<string, Record<string, unknown>> | undefined;
    return use?.[rule] ?? {};
  };

  it('gives each code its meaning, severity, commands and fix, and src/codes.ts keeps them', () => {
    expect(Object.keys(meanings('fix_of', 'code_fix', 'is_the_code'))).toEqual(Object.keys(CODES));
    // The commands of the vocabulary are the commands that report codes.
    expect(choices('command_name')).toEqual([...COMMANDS]);
    for (const code of Object.keys(CODES) as (keyof typeof CODES)[]) {
      const { value } = decide('fix_of', { code });
      expect({ meaning: value.meaning, severity: value.severity, commands: value.commands, fix: value.fix }).toEqual(CODES[code]);
    }
  });

  it('gives each standard rule its parameters and texts, and the standard set keeps them', () => {
    const rules = standard().rules;
    expect(Object.keys(meanings('describe_standard_rule', 'standard_rule', 'is_the_standard_rule'))).toEqual(Object.keys(rules));
    for (const name of Object.keys(rules))
      expect(decide('describe_standard_rule', { standard_rule_name: name as never }).value.failure_text).toBe(rules[name]!.failureMessage);
  });

  it('gives each gate what makes it fail and its codes, as AGENTS.md and the reference say', () => {
    type Gates = Record<string, { gate_name: string; gate_check: string; gate_codes: string[] }>;
    const gates = (operationOf('judge_gate').rules!.find((u) => 'reports_its_codes' in u) as Record<string, Gates>)['reports_its_codes']!;
    expect(Object.values(gates).map((g) => g.gate_name)).toEqual([...GATES]);
    const agents = read('AGENTS.md');
    const reference = readFileSync(new URL('../../../docs/reference/cli.md', import.meta.url), 'utf8');
    for (const [n, g] of Object.entries(gates)) {
      expect(agents, g.gate_name).toContain(`| ${n}. ${g.gate_name} | ${g.gate_check} |`);
      // The reference gives the codes of each gate in its last column.
      const row = reference.split('\n').find((l) => l.startsWith(`| ${n}. `))!;
      expect(row.split('|').at(-2)!.trim(), g.gate_name).toBe(g.gate_codes.map((c) => `\`${c}\``).join(', '));
    }
    const all = Object.values(gates).flatMap((g) => g.gate_codes);
    // The codes of the gates are the codes that only verify reports (decision 37), or verify and test, which runs no gate but stops on the inputs and the drift of the gates.
    const onlyVerify = Object.entries(CODES)
      .filter(([, c]) => (c.commands as readonly string[]).includes('verify') && c.commands.every((command) => command === 'verify' || command === 'test'))
      .map(([code]) => code);
    expect([...new Set(all)].sort()).toEqual(onlyVerify.sort());
    for (const code of all) expect(Object.keys(CODES)).toContain(code);
  });

  it('gives each function its signatures, and the table of functions keeps them', () => {
    expect(Object.keys(meanings('signatures_of', 'function_signatures', 'are_the_signatures'))).toEqual(Object.keys(FUNCTIONS));
    for (const name of Object.keys(FUNCTIONS)) expect(decide('signatures_of', { function_name: name as never }).value.signature_text).toBe(signatures(name));
  });
});
