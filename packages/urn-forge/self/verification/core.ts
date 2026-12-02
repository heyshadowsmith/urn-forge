// urn-forge's own core of verification. Each function calls the function that urn-forge really uses, so the
// scenarios of self/verification/features test the toolchain, not a copy of it.
import { STEPS } from '../../src/gherkin/patterns.js';
import { gatePasses, GATES, uncoveredRules } from '../../src/verify/gate-rules.js';
import { answer, type DomainCore } from './generated/verification.generated.js';

export const verification = {
  judge_gate: ({ gate_number, gate_problems }) => {
    const gate_name = GATES[gate_number - 1];
    if (gate_name === undefined) throw new Error(`${gate_number} is not the number of a gate`);
    const named = { gate_number, gate_name };
    return gatePasses(gate_problems) ? answer('gate_passed', named) : answer('gate_failed', named);
  },
  find_uncovered_rules: ({ applied_rules, broken_rules }) => answer('rules_found', { uncovered_rules: uncoveredRules(applied_rules, broken_rules) }),
  // The first step whose form the text has, as the steps of the package register them.
  match_step: ({ step_text }) => {
    const kind = (Object.keys(STEPS) as (keyof typeof STEPS)[]).find((k) => STEPS[k].test(step_text));
    return kind ? answer('matched_step', { step_text, step_kind: kind }) : answer('unmatched_step', { step_text });
  },
} satisfies DomainCore;
