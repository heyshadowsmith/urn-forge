// urn-forge's own core of contract_evolution. Each function calls the function that urn-forge really uses, so the
// scenarios of self/contract_evolution/features test the toolchain, not a copy of it.
import { parseRule } from '../../src/cel/parse.js';
import { Diagnostics } from '../../src/diagnostics.js';
import { meaningOf } from '../../src/diff/inline.js';
import { argumentDirection } from '../../src/diff/classify.js';
import { allowsBreaking, allowsWeaker } from '../../src/diff/versions.js';
import { callableRules } from '../../src/named.js';
import { standardCallables } from '../../src/compile.js';
import { standard, type Application } from '../../src/rules.js';
import { baseManifest } from '../../src/verify/base.js';
import { answer, type DomainCore } from './generated/contract_evolution.generated.js';

export const contractEvolution = {
  judge_version_change: ({ from_version, to_version }) => {
    const { allowed, why } = allowsBreaking(from_version, to_version);
    return allowed ? answer('breaking_allowed', { reason: why }) : answer('breaking_refused', { reason: why });
  },
  judge_weaker_contract: ({ from_version, to_version }) => {
    const { allowed, why } = allowsWeaker(from_version, to_version);
    return allowed ? answer('breaking_allowed', { reason: why }) : answer('breaking_refused', { reason: why });
  },
  // argumentDirection takes a rule as the compiler gives it: the rule of the standard set, by its name.
  judge_bound_change: ({ bound_rule, old_bound, new_bound }) => {
    const rule = standard().rules[bound_rule];
    if (!rule) throw new Error(`${bound_rule} is not a standard rule`);
    const direction = argumentDirection({ rule } as unknown as Application, old_bound, new_bound);
    return answer('bound_judged', { direction: direction as 'narrower' | 'wider' | 'same' });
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
} satisfies DomainCore;
