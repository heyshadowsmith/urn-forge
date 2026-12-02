/**
 * Gate 5: the contract against a base, such as the target branch of a pull request. It fails when
 * the contract is weaker than at the base and the version does not say so:
 *
 * - a rule of a definition, an output or an operation is removed (removed-rule);
 * - an argument of a rule, or the text of a rule of the manifest, lets the rule accept more, or other
 *   values (wider-rule);
 * - an output, or an operation with its outputs, is removed (removed-output);
 * - a scenario is removed (removed-scenario): a scenario is known by its name, and each row of an
 *   outline counts.
 *
 * A weaker contract is allowed when the version changes to one that allows a breaking change: a new
 * major version, a pre-release, or another 0.x version. Then each change is a warning, so that a
 * reviewer sees it.
 */
import { AstBuilder, compile, GherkinClassicTokenMatcher, Parser } from '@cucumber/gherkin';
import { IdGenerator } from '@cucumber/messages';
import { inlined, pairUses, sameText } from '../diff/inline.js';
import type { Code } from '../codes.js';
import { argumentDirection, type Side } from '../diff/classify.js';
import type { Application } from '../rules.js';
import { decide } from '../self.js';
import { partUrn } from '../urn.js';
import type { FeatureFile } from './gherkin.js';
import { gateOutcome, type GateOutcome, type GateProblem } from './types.js';

export interface ContractGateInput {
  /** The git ref of the base, as the user gave it. */
  readonly base: string;
  /** The contract at the base, or a reason that there is nothing to compare. */
  readonly old: { readonly side: Side; readonly features: readonly FeatureFile[] } | { readonly nothing: string } | { readonly problem: string };
  readonly next: { readonly side: Side; readonly features: readonly FeatureFile[] };
  /** The file and the line of a part of the manifest, for a problem. */
  readonly at: (path: readonly (string | number)[]) => { readonly file: string; readonly line?: number };
}

/** The number of scenarios of each name, with each row of an outline as one scenario. */
function scenarioNames(features: readonly FeatureFile[]): Map<string, { count: number; file: string }> {
  const names = new Map<string, { count: number; file: string }>();
  for (const feature of features) {
    let pickles;
    try {
      pickles = compile(new Parser(new AstBuilder(IdGenerator.uuid()), new GherkinClassicTokenMatcher()).parse(feature.text), feature.path, IdGenerator.uuid());
    } catch {
      // Gate 3 reports a feature that does not parse.
      continue;
    }
    for (const pickle of pickles) {
      const entry = names.get(pickle.name) ?? { count: 0, file: feature.path };
      entry.count++;
      names.set(pickle.name, entry);
    }
  }
  return names;
}

/**
 * The place of a use of a rule, by URN: `urn:demo:booking:definition:party_size`,
 * `urn:demo:booking:operation:seat_booking` with `of the output booking`.
 */
function placeOf(header: Side['model']['header'], application: Application): { key: string; path: (string | number)[] } {
  const place = application.place;
  if (place.kind === 'definition') return { key: partUrn(header, 'definition', place.definition), path: ['definitions', place.definition] };
  if (place.kind === 'output')
    return { key: `${partUrn(header, 'operation', place.operation)} (the output ${place.object})`, path: ['operations', place.operation, 'output'] };
  return { key: partUrn(header, 'operation', place.operation), path: ['operations', place.operation] };
}

interface Use {
  readonly place: string;
  readonly application: Application;
  readonly path: (string | number)[];
}

/** The uses of the rules of a side, by place. Both sides take the URNs of the new header, so that their places match. */
function uses(side: Side, header: Side['model']['header']): Map<string, Use[]> {
  const map = new Map<string, Use[]>();
  for (const application of side.applications) {
    const { key, path } = placeOf(header, application);
    map.set(key, [...(map.get(key) ?? []), { place: key, application, path }]);
  }
  return map;
}

/** Whether the rules of a place go with an operation or an output that is removed: removed-output names it. */
function goneWithItsPlace(application: Application, next: Side): boolean {
  const owner = application.place;
  if (owner.kind === 'definition') return false;
  const operation = next.model.operations[owner.operation];
  return !operation || (owner.kind === 'output' && !operation.outputs.some((o) => o.object === owner.object));
}

/** The weaker changes of the uses of the rules, place by place: a use of the same meaning is the same use. */
function weakerRules(old: Side, next: Side, add: (code: Code, path: (string | number)[], message: string) => void): void {
  const before = uses(old, next.model.header);
  const after = uses(next, next.model.header);
  for (const [place, was] of before) {
    const { changed, removed } = pairUses(was, after.get(place) ?? []);
    for (const use of removed) {
      if (!goneWithItsPlace(use.application, next)) add('removed-rule', use.path, `the rule ${use.application.rule.name} is removed from ${place}`);
    }
    for (const [then, now] of changed) weakerUse(then, now, add);
  }
}

/** The weaker changes of one use of a rule whose meaning changed: a wider argument, or another text. */
function weakerUse(then: Use, now: Use, add: (code: Code, path: (string | number)[], message: string) => void): void {
  const name = then.application.rule.name;
  if (!sameText(then.application, now.application)) {
    add('wider-rule', now.path, `${name} of ${now.place} is now ${inlined(now.application)}, not ${inlined(then.application)}: it can accept other values`);
    return;
  }
  for (const parameter of now.application.rule.parameters) {
    const from = then.application.arguments[parameter];
    const to = now.application.arguments[parameter];
    const direction = argumentDirection(now.application, from, to);
    if (direction !== 'wider' && direction !== 'both') continue;
    const accepts = direction === 'wider' ? 'more' : 'other values';
    add('wider-rule', now.path, `${name} of ${now.place} is now ${JSON.stringify(to)}, not ${JSON.stringify(from)}: it accepts ${accepts}`);
  }
}

export function contractGate(input: ContractGateInput): GateOutcome {
  const outcome = (_pass: boolean, summary: string, problems: readonly GateProblem[]): GateOutcome => gateOutcome(5, summary, problems);
  if ('problem' in input.old) {
    return outcome(false, `cannot read ${input.base}`, [{ code: 'base-unreadable', severity: 'error', file: input.base, message: input.old.problem }]);
  }
  if ('nothing' in input.old) {
    const missing: GateProblem = { code: 'base-missing', severity: 'warning', ...input.at([]), message: `${input.old.nothing}: gate 5 compares nothing` };
    return outcome(true, `${input.old.nothing}: nothing to compare`, [missing]);
  }

  const old = input.old.side;
  const next = input.next.side;
  const changes: { code: Code; path: (string | number)[]; file?: string; message: string }[] = [];
  const add = (code: Code, path: (string | number)[], message: string, file?: string): void => {
    changes.push({ code, path, message, ...(file ? { file } : {}) });
  };

  // The rules: each use of a rule of the base, by its place and its meaning, then by its name.
  weakerRules(old, next, add);

  // The outputs.
  for (const operation of Object.values(old.model.operations)) {
    const now = next.model.operations[operation.name];
    if (!now) {
      add(
        'removed-output',
        ['operations'],
        `the operation ${partUrn(next.model.header, 'operation', operation.name)} is removed, with its outputs ${operation.outputs.map((o) => o.object).join(', ')}`,
      );
      continue;
    }
    for (const output of operation.outputs) {
      if (!now.outputs.some((o) => o.object === output.object))
        add(
          'removed-output',
          ['operations', operation.name, 'output'],
          `the output ${output.object} of ${partUrn(next.model.header, 'operation', operation.name)} is removed`,
        );
    }
  }

  // The scenarios.
  const scenariosBefore = scenarioNames(input.old.features);
  const scenariosAfter = scenarioNames(input.next.features);
  for (const [name, { count, file }] of scenariosBefore) {
    const left = scenariosAfter.get(name)?.count ?? 0;
    if (left >= count) continue;
    add('removed-scenario', [], count === 1 ? `the scenario "${name}" is removed` : `${count - left} of the ${count} scenarios "${name}" are removed`, file);
  }

  const from = old.model.header.version;
  const to = next.model.header.version;
  const allowed = decide('judge_weaker_contract', { from_version: from, to_version: to }).output === 'breaking_allowed';
  const problems: GateProblem[] = changes.map((c) => {
    const where = c.file ? { file: c.file } : input.at(c.path);
    return { code: c.code, severity: allowed ? 'warning' : 'error', ...where, message: c.message };
  });
  if (changes.length === 0) return outcome(true, `the contract keeps each rule, output and scenario of ${input.base}`, []);
  if (allowed)
    return outcome(true, `${changes.length} change(s) make the contract weaker than ${input.base}, allowed by the version ${from} → ${to}`, problems);
  return outcome(false, `${changes.length} change(s) make the contract weaker than ${input.base}, and the version ${from} → ${to} does not allow it`, problems);
}
