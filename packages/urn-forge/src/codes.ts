/**
 * Each code that urn-forge can give: what it means, its severity, and its fix, one sentence that says
 * what to do. A code is stable: a tool or an agent can act on it without reading the message. The
 * message says what is wrong in this case; the meaning and the fix are the same for each case.
 *
 * The severity is `by-version` for the codes of gate 5 that a new version can allow: a warning when
 * the version allows the change, and an error when it does not.
 *
 * Each code also lists the commands that report it: verify and diff compile the manifest too, so a code of
 * the manifest comes from each of them.
 *
 * AGENTS.md lists each code with its meaning, severity, commands and fix, and the CLI reference lists each
 * code with its meaning, severity and commands. Tests keep them the same, and self/ states each one.
 */
import { MANIFEST_CODES } from './manifest-codes.js';

/** The commands that report problems with a code. */
export const COMMANDS = ['init', 'compile', 'verify', 'test', 'diff'] as const;
export type Command = (typeof COMMANDS)[number];

export const CODES = {
  // The command line.
  usage: {
    meaning: 'The command line is wrong',
    severity: 'error',
    commands: ['init', 'compile', 'verify', 'test', 'diff'],
    fix: 'Run urn-forge --help, and call the command with the arguments and options that it shows.',
  },
  'config-unreadable': {
    meaning: 'The config file that `--config` names does not exist, or cannot be read',
    severity: 'error',
    commands: ['compile', 'verify', 'test'],
    fix: 'Give --config the path of a config file that exists, or remove --config to use urn-forge.config.ts.',
  },
  'config-invalid': {
    meaning: 'The config does not load, or an option is unknown or of the wrong type',
    severity: 'error',
    commands: ['compile', 'verify', 'test'],
    fix: 'Correct the config at the error that the message names: it must load, and use only the options of defineConfig, with their types.',
  },
  'manifest-unreadable': {
    meaning: 'The manifest file does not exist, or cannot be read, or the folder has no `*.manifest.yaml` or more than one',
    severity: 'error',
    commands: ['compile', 'verify', 'test', 'diff'],
    fix: 'Give the path of a manifest file that exists: to --manifest, or manifest in the config, for compile and verify; as an argument of diff.',
  },

  'manifest-name': {
    meaning: 'The name of the manifest file is not `<domain>.manifest.yaml`, with the domain of its header',
    severity: 'error',
    commands: ['compile', 'verify', 'test'],
    fix: 'Rename the manifest file to the name that the message gives, and its path in the config, or correct the domain of its header.',
  },

  // init.
  'init-conflict': {
    meaning: 'init writes no file: a file of the starter is there already, or a folder of the starter is a file',
    severity: 'error',
    commands: ['init'],
    fix: 'Run init in a folder with none of the files that the message lists, or move them away first.',
  },
  'package-json-invalid': {
    meaning: 'init writes no file: package.json is not valid JSON, or is not a JSON object',
    severity: 'error',
    commands: ['init'],
    fix: 'Correct package.json to a JSON object, as the message says, or remove it to let init write one.',
  },

  // The manifest: in manifest-codes.ts, at this place in the order of the codes.
  ...MANIFEST_CODES,

  // Gate 1: the core.
  'tsconfig-unreadable': {
    meaning: 'Gate 1 or gate 2: the tsconfig does not exist, or does not parse',
    severity: 'error',
    commands: ['verify'],
    fix: 'Give --tsconfig, or tsconfig in the config, the path of a tsconfig that TypeScript can read.',
  },
  'core-not-found': {
    meaning: 'Gate 1, or test: the file of the core does not exist',
    severity: 'error',
    commands: ['verify', 'test'],
    fix: 'Create the core file, or give --core, or core in the config, its path.',
  },
  'type-error': {
    meaning: 'Gate 1: `tsc` finds a type error in the core, with the tsconfig of the project',
    severity: 'error',
    commands: ['verify'],
    fix: 'Correct the type error at the line that the problem gives; do not suppress it.',
  },
  'core-not-satisfying': {
    meaning: 'Gate 1: no export of the core `satisfies DomainCore`',
    severity: 'error',
    commands: ['verify'],
    fix: 'Export the core as export const core = { … } satisfies DomainCore, with one function for each operation.',
  },

  // Gate 2: the boundary.
  'direct-call': {
    meaning: 'Gate 2: a file of the shell calls a function of the core directly, without `runOperation`',
    severity: 'error',
    commands: ['verify'],
    fix: 'Call the core through runOperation(core, operation, input), which checks the input and the answer.',
  },
  'suppressed-check': {
    meaning: 'Gate 2: a file of the core, or of the shell, has `@ts-ignore`, `@ts-expect-error` or `@ts-nocheck`',
    severity: 'error',
    commands: ['verify'],
    fix: 'Remove the @ts- comment and correct the type error that it hides.',
  },
  'outside-shell': {
    meaning:
      'Gate 2: a file of the tsconfig imports the core or the generated file, directly or through a file that exports it again, and is not in the shell of the domain',
    severity: 'error',
    commands: ['verify'],
    fix: 'Add the file, or its folder, to shell of the domain in the config, so that gate 2 checks it, or remove the import.',
  },

  // Gates 2 and 3: a path that the config or a flag names for a gate.
  'missing-input': {
    meaning:
      'Gate 2, gate 3 or test: a shell path does not exist or has no TypeScript file, or the features path does not exist or is a file that is not a `.feature` file, so the command would check nothing of it',
    severity: 'error',
    commands: ['verify', 'test'],
    fix: 'Correct the path in shell or features of the config, or in --features, to a file or a folder that exists and has what the gate reads.',
  },

  // Gate 3: the scenarios.
  'feature-syntax': {
    meaning: 'Gate 3, or test: a `.feature` file does not parse',
    severity: 'error',
    commands: ['verify', 'test'],
    fix: 'Correct the Gherkin of the feature file at the line that the message gives.',
  },
  'unknown-name': {
    meaning: 'Gate 3: a step names a part that the manifest does not have',
    severity: 'error',
    commands: ['verify'],
    fix: 'Use in the step the name of an operation, a definition, an output or a rule of the manifest, as the message says.',
  },
  'uncovered-operation': {
    meaning: 'Gate 3: no scenario runs an operation',
    severity: 'error',
    commands: ['verify'],
    fix: 'Add a scenario with When I run "<operation>" with:.',
  },
  'uncovered-output': {
    meaning: 'Gate 3: no scenario of an operation ends with one of its outputs',
    severity: 'error',
    commands: ['verify'],
    fix: 'Add a scenario of the operation that ends with Then the output is "<output>".',
  },
  'uncovered-variant': {
    meaning: 'Gate 3: no scenario reaches a variant of a union',
    severity: 'error',
    commands: ['verify'],
    fix: 'Add a scenario whose table has a value of the variant: for a union with a tag, a value with that value of the tag.',
  },
  'uncovered-rule': {
    meaning: 'Gate 3: no scenario breaks a rule of a definition',
    severity: 'error',
    commands: ['verify'],
    fix: 'Add a scenario that breaks the rule and ends with Then the input is rejected by "<rule>" of "<definition>", or Then the value is rejected by "<rule>" of "<definition>".',
  },

  // Gate 4: the generated files.
  drift: {
    meaning: 'Gate 4, or test: a generated file is not what `compile` writes now, or it is missing, or `compile` no longer writes it',
    severity: 'error',
    commands: ['verify', 'test'],
    fix: 'Run urn-forge compile, and do not edit a generated file by hand.',
  },

  // Gate 5: the contract against the base.
  'base-unreadable': {
    meaning: 'Gate 5: the folder is not in a git repository, the ref is not a commit, or git cannot read the contract at the ref',
    severity: 'error',
    commands: ['verify'],
    fix: 'Fetch the base ref (git fetch origin <branch>, with enough depth), or give --base a ref that exists.',
  },
  'base-missing': {
    meaning: 'Gate 5: no manifest at the ref has the URN of the domain, or the manifest there does not compile, so gate 5 compares nothing',
    severity: 'warning',
    commands: ['verify'],
    fix: 'Give --base a ref that has the manifest of the domain, or do nothing for a new domain.',
  },
  'removed-rule': {
    meaning: 'Gate 5: a rule of the base is gone',
    severity: 'by-version',
    commands: ['verify'],
    fix: 'Put the rule back; if the change is on purpose, stop and ask a person, because only a person decides a new manifest.version.',
  },
  'wider-rule': {
    meaning: 'Gate 5: a rule accepts more than at the base',
    severity: 'by-version',
    commands: ['verify'],
    fix: 'Put the argument or the text of the rule back; if the change is on purpose, stop and ask a person, because only a person decides a new manifest.version.',
  },
  'removed-output': {
    meaning: 'Gate 5: an output of the base is gone',
    severity: 'by-version',
    commands: ['verify'],
    fix: 'Put the output back; if the change is on purpose, stop and ask a person, because only a person decides a new manifest.version.',
  },
  'removed-scenario': {
    meaning: 'Gate 5: a scenario of the base is gone',
    severity: 'by-version',
    commands: ['verify'],
    fix: 'Put the scenario back; if the change is on purpose, stop and ask a person, because only a person decides a new manifest.version.',
  },

  // test: the scenarios, run with the core.
  'scenario-failed': {
    meaning: 'test: a step of a scenario failed: the operation gave another output or value, or a check accepted or rejected another value',
    severity: 'error',
    commands: ['test'],
    fix: 'Correct the core when the scenario states the contract, or else correct the scenario, and do not remove the scenario.',
  },
  'contract-violation': {
    meaning: 'test: in a scenario, an answer of the core broke a rule of the contract: `runOperation` gave `ContractViolation`',
    severity: 'error',
    commands: ['test'],
    fix: 'Correct the core so that its answer keeps the rule that the message names, and do not weaken the rule.',
  },
  'core-threw': {
    meaning: 'test: in a scenario, the core threw an error in place of an answer',
    severity: 'error',
    commands: ['test'],
    fix: 'Give each refusal as an output of the operation, correct the error that the message names, and do not throw from the core.',
  },
  'core-load-failed': {
    meaning: 'test: the core or the generated file threw an error when it loaded, or no export of the core has a function for each operation',
    severity: 'error',
    commands: ['test'],
    fix: 'Correct the error that the message names, so that the core and the generated file load, and export the core with a function for each operation.',
  },
  'undefined-step': {
    meaning: 'test: a step is not one of the steps of urn-forge',
    severity: 'error',
    commands: ['test'],
    fix: 'Write the step with one of the step texts of urn-forge, as AGENTS.md lists them, or remove it.',
  },
  'no-scenarios': {
    meaning: 'test: the features of a domain have no scenario, or `--name` matches none',
    severity: 'error',
    commands: ['test'],
    fix: 'Add a scenario to the features of the domain, or give --name a pattern that matches the name of a scenario.',
  },

  // The files: a file or a folder that the command cannot read or write.
  'io-error': {
    meaning: 'A file or a folder cannot be read or written: it does not exist, it is not a folder, or the permissions refuse it',
    severity: 'error',
    commands: ['init', 'compile', 'verify', 'test', 'diff'],
    fix: 'Correct the path or the permissions that the message names, and run the command again.',
  },

  // urn-forge itself: it checks its own decisions against its contract, self/, and exits with 3 on a failure of its own.
  'internal-error': {
    meaning: 'urn-forge failed in a way that it does not expect, which is a bug of urn-forge',
    severity: 'error',
    commands: ['init', 'compile', 'verify', 'test', 'diff'],
    fix: 'Report it in an issue of urn-forge, with the message; run the command again with URN_FORGE_DEBUG=1 to add the stack.',
  },
  'internal-contract': {
    meaning: 'urn-forge broke its own contract: an answer of urn-forge does not keep a rule of `self/toolchain.manifest.yaml`, which is a bug of urn-forge',
    severity: 'error',
    commands: ['init', 'compile', 'verify', 'test', 'diff'],
    fix: 'Report it in an issue of urn-forge, with the message: urn-forge broke its own contract, and your project did not cause it.',
  },
} as const satisfies Record<
  string,
  { readonly meaning: string; readonly severity: 'error' | 'warning' | 'by-version'; readonly commands: readonly Command[]; readonly fix: string }
>;

export type Code = keyof typeof CODES;

/** The fix of a code. */
export function fixOf(code: Code): string {
  return CODES[code].fix;
}
