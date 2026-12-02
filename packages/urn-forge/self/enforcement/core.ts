// urn-forge's own core of enforcement. Each function calls the function that urn-forge really uses, so the
// scenarios of self/enforcement/features test the toolchain, not a copy of it.
import { fillMessage, typeName } from '../../src/generate/code.js';
import { guardMessage } from '../../src/model.js';
import { partUrn } from '../../src/urn.js';
import { $choose, $fault } from '../../src/generate/runtime.js';
import { answer, type DomainCore } from './generated/enforcement.generated.js';

export const enforcement = {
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
  fill_message: ({ message_text, message_arguments }) =>
    answer('filled_message', { filled_text: fillMessage(message_text, Object.fromEntries(message_arguments.map((a) => [a.argument_name, a.argument_text]))) }),
  to_type_name: ({ definition_name }) => answer('named_type', { type_name: typeName(definition_name) }),
  name_part: ({ namespace_name, domain_name, part_kind, part_name }) =>
    answer('part_urn', { urn: partUrn({ namespace: namespace_name, domain: domain_name }, part_kind, part_name) }),
} satisfies DomainCore;
