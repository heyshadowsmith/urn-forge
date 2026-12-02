// urn-forge's own core. Each function calls the function the compiler really uses, so the
// scenarios in self/features test the toolchain, not a copy of it.
import { parseRule } from '../src/cel/parse.js';
import { signatures } from '../src/cel/functions.js';
import { Diagnostics } from '../src/diagnostics.js';
import { meaningOf } from '../src/diff/inline.js';
import { $choose, $fault } from '../src/generate/runtime.js';
import { CODES, fixOf } from '../src/codes.js';
import { argumentDirection } from '../src/diff/classify.js';
import { allowsBreaking, allowsWeaker } from '../src/diff/versions.js';
import { fillMessage, typeName } from '../src/generate/code.js';
import { STEPS } from '../src/gherkin/patterns.js';
import { guardProblems, NAMESPACE, type GuardShape } from '../src/manifest.js';
import { guardMessage, outputDefinition } from '../src/model.js';
import { callableRules, cycleThrough, messageProblem, ruleNameProblem } from '../src/named.js';
import { compileManifest, standardCallables } from '../src/compile.js';
import { standard, type Application } from '../src/rules.js';
import { partUrn } from '../src/urn.js';
import { baseManifest } from '../src/verify/base.js';
import { gatePasses, GATES, uncoveredRules } from '../src/verify/gate-rules.js';
import { answer, type DomainCore } from './generated/toolchain.generated.js';

export const core = {
  to_type_name: ({ definition_name }) => answer('named_type', { type_name: typeName(definition_name) }),
  judge_version_change: ({ from_version, to_version }) => {
    const { allowed, why } = allowsBreaking(from_version, to_version);
    return allowed ? answer('breaking_allowed', { reason: why }) : answer('breaking_refused', { reason: why });
  },
  name_part: ({ namespace_name, domain_name, part_kind, part_name }) =>
    answer('part_urn', { urn: partUrn({ namespace: namespace_name, domain: domain_name }, part_kind, part_name) }),
  check_namespace: ({ candidate }) => (NAMESPACE.test(candidate) ? answer('namespace_accepted', { candidate }) : answer('namespace_refused', { candidate })),
  judge_weaker_contract: ({ from_version, to_version }) => {
    const { allowed, why } = allowsWeaker(from_version, to_version);
    return allowed ? answer('breaking_allowed', { reason: why }) : answer('breaking_refused', { reason: why });
  },
  // argumentDirection takes a rule as the compiler gives it: the rule of the standard set, by its name.
  judge_bound_change: ({ bound_rule, old_bound, new_bound }) => {
    const rule = standard().rules[bound_rule]!;
    const direction = argumentDirection({ rule } as unknown as Application, old_bound, new_bound);
    return answer('bound_judged', { direction: direction as 'narrower' | 'wider' | 'same' });
  },
  fix_of: ({ code }) =>
    answer('code_fix', { code, meaning: CODES[code].meaning, severity: CODES[code].severity, commands: [...CODES[code].commands], fix: fixOf(code) }),
  describe_standard_rule: ({ standard_rule_name }) => {
    const rule = standard().rules[standard_rule_name]!;
    return answer('standard_rule', {
      standard_rule_name,
      parameter_names: rule.parameters,
      rule_description: rule.description,
      failure_text: rule.failureMessage ?? '',
    });
  },
  signatures_of: ({ function_name }) => answer('function_signatures', { function_name, signature_text: signatures(function_name) }),
  // The first step whose form the text has, as the steps of the package register them.
  match_step: ({ step_text }) => {
    const kind = (Object.keys(STEPS) as (keyof typeof STEPS)[]).find((k) => STEPS[k].test(step_text));
    return kind ? answer('matched_step', { step_text, step_kind: kind }) : answer('unmatched_step', { step_text });
  },
  judge_gate: ({ gate_number, gate_problems }) => {
    const named = { gate_number, gate_name: GATES[gate_number - 1]! };
    return gatePasses(gate_problems) ? answer('gate_passed', named) : answer('gate_failed', named);
  },
  find_uncovered_rules: ({ applied_rules, broken_rules }) => answer('rules_found', { uncovered_rules: uncoveredRules(applied_rules, broken_rules) }),
  fill_message: ({ message_text, message_arguments }) =>
    answer('filled_message', { filled_text: fillMessage(message_text, Object.fromEntries(message_arguments.map((a) => [a.argument_name, a.argument_text]))) }),
  name_fault: ({ fault_operation, failure_message }) => answer('fault', { fault_text: $fault(fault_operation, { failure_message }) }),
  choose_output: ({ guarded_outputs, otherwise_output }) =>
    answer('chosen_output', {
      output_name: $choose(
        guarded_outputs.map((g) => [g.output_name, () => g.when_holds] as const),
        otherwise_output,
      ),
    }),
  describe_guard: ({ guard_operation, output_name, when_text, earlier_whens }) =>
    answer('guard_failure', { failure_text: guardMessage(guard_operation, output_name, when_text, earlier_whens) }),
  judge_guards: ({ output_guards }) => {
    const shape = { when: (name: string): GuardShape => ({ when: name }), otherwise: (): GuardShape => ({ otherwise: true }), none: (): GuardShape => ({}) };
    const problems = guardProblems(output_guards.map((g) => shape[g.guard_kind](g.output_name)));
    return problems.length === 0 ? answer('guards_accepted') : answer('guards_refused', { guard_problem_texts: problems.map((p) => p.problem) });
  },
  check_rule: ({ rule_name, applied, has_failure_message }) => {
    const problem = ruleNameProblem(rule_name) ?? messageProblem(rule_name, applied, has_failure_message);
    return problem === undefined ? answer('rule_accepted') : answer('rule_refused', { problem_text: problem });
  },
  find_rule_cycle: ({ rule_graph, start_rule }) => {
    const cycle = cycleThrough(new Map(rule_graph.map((r) => [r.rule_name, r.used_rule_names])), start_rule);
    return cycle ? answer('cycle_found', { rule_cycle: cycle }) : answer('no_cycle');
  },
  // The rules that the two rules use are put in place as the compiler does, then each meaning is compared as diff does.
  judge_rule_change: ({ old_rule, new_rule, used_rules }) => {
    const decls = used_rules.map((u) => ({
      name: u.rule_name,
      description: u.rule_name,
      parameters: u.parameter_names,
      parameterTypes: {},
      text: u.rule_text,
      deprecated: false,
      path: [],
    }));
    const rules = callableRules(decls, standardCallables(), new Diagnostics());
    const meaning = (rule: typeof old_rule): string => {
      const args = rule.rule_arguments as Readonly<Record<string, unknown>>;
      return meaningOf(rules.inPlace(parseRule(rule.rule_text, rules.arity)), Object.keys(args), args);
    };
    return meaning(old_rule) === meaning(new_rule) ? answer('same_meaning') : answer('other_meaning');
  },
  find_base_manifest: ({ manifest_path, domain_urn, tree_manifests }) => {
    const found = baseManifest(
      manifest_path,
      domain_urn,
      tree_manifests.map((m) => ({ path: m.manifest_path, urn: m.domain_urn })),
    );
    return found === undefined ? answer('base_missing') : answer('base_found', { manifest_path: found });
  },
  resolve_output: ({ output_name, value_definition, manifest_definitions }) => {
    const definition = outputDefinition({ object: output_name, ...(value_definition === undefined ? {} : { value: value_definition }) }, (n) =>
      manifest_definitions.includes(n),
    );
    return definition === undefined ? answer('bare_output') : answer('valued_output', { definition_name: definition });
  },
  // A small manifest, compiled by the compiler: a rule caller uses the rule used, or a standard rule, at the place.
  compile_rule_use: ({ call_text, used_rule_text, used_deprecated, use_place }) => {
    const compiled = compileManifest(ruleUseManifest(call_text, used_rule_text, used_deprecated === true, use_place));
    const codes = (severity: string) => compiled.diagnostics.filter((d) => d.severity === severity).map((d) => d.code);
    return compiled.model ? answer('rule_use_compiled', { warning_codes: codes('warning') }) : answer('rule_use_refused', { error_codes: codes('error') });
  },
} satisfies DomainCore;

/** The text of a manifest in which the rule caller uses a rule at a place: a definition, an output, an operation or a when. */
function ruleUseManifest(call: string, used: string | undefined, deprecated: boolean, place: string): string {
  const quote = (text: string): string => JSON.stringify(text);
  const output =
    place === 'when'
      ? [`      - answer: { when: ${quote(call)} }`, '      - other: otherwise']
      : [place === 'output' ? '      - answer: [caller]' : '      - answer'];
  return [
    'manifest: { namespace: self, domain: use, description: A rule that uses a rule, version: 0.1.0 }',
    'definitions:',
    `  count: { description: A count, type: integer${place === 'definition' ? ', rules: [caller]' : ''} }`,
    '  request: { description: A request, type: object, properties: [count], rules: [{ required: [count] }] }',
    '  answer: { description: An answer, type: object, properties: [count], rules: [{ required: [count] }] }',
    ...ruleLines(call, used, deprecated, place),
    'operations:',
    '  run_it:',
    '    description: Run it',
    '    input: request',
    '    output:',
    ...output,
    ...(place === 'operation' ? ['    rules: [caller]'] : []),
    '',
  ].join('\n');
}

/** The rules section: the rule used, when it is a rule of the manifest, and the caller, except in a when. */
function ruleLines(call: string, used: string | undefined, deprecated: boolean, place: string): string[] {
  const quote = (text: string): string => JSON.stringify(text);
  const rules = [
    ...(used === undefined ? [] : [`  used: { description: The rule used, rule: ${quote(used)}${deprecated ? ', deprecated: true' : ''} }`]),
    ...(place === 'when' ? [] : [`  caller: { description: The rule that uses it, rule: ${quote(call)}, failure_message: The rule breaks }`]),
  ];
  return rules.length === 0 ? [] : ['rules:', ...rules];
}
