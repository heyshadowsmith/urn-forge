// urn-forge's own core of contract_language. Each function calls the function that urn-forge really uses, so the
// scenarios of self/contract_language/features test the toolchain, not a copy of it.
import { signatures } from '../../src/cel/functions.js';
import { guardProblems, NAMESPACE, type GuardShape } from '../../src/manifest.js';
import { outputDefinition } from '../../src/model.js';
import { cycleThrough, messageProblem, ruleNameProblem } from '../../src/named.js';
import { compileManifest } from '../../src/compile.js';
import { standard } from '../../src/rules.js';
import { answer, type DomainCore } from './generated/contract_language.generated.js';

export const contractLanguage = {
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
  describe_standard_rule: ({ standard_rule_name }) => {
    const rule = standard().rules[standard_rule_name];
    if (!rule) throw new Error(`${standard_rule_name} is not a standard rule`);
    return answer('standard_rule', {
      standard_rule_name,
      parameter_names: rule.parameters,
      rule_description: rule.description,
      failure_text: rule.failureMessage ?? '',
    });
  },
  signatures_of: ({ function_name }) => answer('function_signatures', { function_name, signature_text: signatures(function_name) }),
  check_namespace: ({ candidate }) => (NAMESPACE.test(candidate) ? answer('namespace_accepted', { candidate }) : answer('namespace_refused', { candidate })),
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
