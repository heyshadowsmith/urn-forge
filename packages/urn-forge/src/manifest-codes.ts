/**
 * The codes of a manifest that does not compile, or that uses a deprecated part: each command that compiles
 * a manifest reports them. codes.ts lists them in CODES, at their place in the order of the codes.
 */
export const MANIFEST_CODES = {
  'yaml-syntax': {
    meaning: 'The file is not valid YAML, or a map has one key two times',
    severity: 'error',
    commands: ['compile', 'verify', 'test', 'diff'],
    fix: 'Correct the YAML at the line that the problem gives.',
  },
  'manifest-shape': {
    meaning: 'A key that is not allowed, a key that is not there, or a value of the wrong shape',
    severity: 'error',
    commands: ['compile', 'verify', 'test', 'diff'],
    fix: 'Use only the keys that the message lists, with values of the type that it names; the definition manifest in self/contract_language/contract_language.manifest.yaml of the package states each key.',
  },
  'unknown-definition': {
    meaning: 'A name that the manifest does not have',
    severity: 'error',
    commands: ['compile', 'verify', 'test', 'diff'],
    fix: 'Add the definition to definitions:, or correct the name to one that is in definitions:.',
  },
  'type-cycle': {
    meaning: 'A chain of `type` names goes back to its start',
    severity: 'error',
    commands: ['compile', 'verify', 'test', 'diff'],
    fix: 'Give one definition of the cycle a base type (string, number, integer, boolean, object, array, map or union) in place of the name of another definition.',
  },
  'duplicate-property': {
    meaning: 'A list names a property or an output two times',
    severity: 'error',
    commands: ['compile', 'verify', 'test', 'diff'],
    fix: 'Remove the second copy of the name from properties:.',
  },
  'unknown-property': {
    meaning: 'A name that the manifest does not have',
    severity: 'error',
    commands: ['compile', 'verify', 'test', 'diff'],
    fix: 'Add the name to properties: of the object, or remove it from the rule.',
  },
  'not-an-object': {
    meaning: 'The input or an output is not an object',
    severity: 'error',
    commands: ['compile', 'verify', 'test', 'diff'],
    fix: 'Make the input or the output of the operation a definition of type: object.',
  },
  'duplicate-output': {
    meaning: 'A list names a property or an output two times',
    severity: 'error',
    commands: ['compile', 'verify', 'test', 'diff'],
    fix: 'Remove the second copy of the object from output:.',
  },
  'invalid-identifier': {
    meaning: 'The identifier is not a required property with one value',
    severity: 'error',
    commands: ['compile', 'verify', 'test', 'diff'],
    fix: 'Make the identifier a property of the object, list it in the required rule of the object, and give it one value: not an object or a list.',
  },
  'deprecated-use': {
    meaning: 'A live part uses a deprecated part',
    severity: 'warning',
    commands: ['compile', 'verify', 'test'],
    fix: 'Use a definition or a rule that is not deprecated, or remove deprecated: true if it is still the right one.',
  },
  'standard-name': {
    meaning: 'A rule of the manifest has the name of a standard rule',
    severity: 'error',
    commands: ['compile', 'verify', 'test', 'diff'],
    fix: 'Give the rule of the manifest a name that is not the name of a standard rule.',
  },
  'unknown-rule': {
    meaning: 'A name that the manifest does not have',
    severity: 'error',
    commands: ['compile', 'verify', 'test', 'diff'],
    fix: 'Add the rule to rules:, or correct the name to a rule of the manifest or a standard rule.',
  },
  'rule-argument': {
    meaning: 'An argument does not agree with the parameters of the rule',
    severity: 'error',
    commands: ['compile', 'verify', 'test', 'diff'],
    fix: 'Give the rule an argument that its parameters accept, or no argument when the rule has no parameters.',
  },
  'rule-syntax': {
    meaning: 'The rule does not parse, or uses a form that is not in the rule language',
    severity: 'error',
    commands: ['compile', 'verify', 'test', 'diff'],
    fix: 'Write the rule in the rule language of urn-forge: the names, operators, functions and macros of the reference.',
  },
  'rule-type': {
    meaning: 'A type in the rule is wrong, the rule does not give a `bool`, or `has()` reads a required property',
    severity: 'error',
    commands: ['compile', 'verify', 'test', 'diff'],
    fix: 'Change the rule so that each part has the type that the message names, and the rule gives a bool.',
  },
  'rule-guard': {
    meaning: 'The rule reads an optional property without `has()`',
    severity: 'error',
    commands: ['compile', 'verify', 'test', 'diff'],
    fix: 'Read an optional property only after has(): has(self.x) && self.x > 0, or !has(self.x) || self.x > 0.',
  },
  'rule-scope': {
    meaning: 'The rule reads a name that is not available where you apply the rule, such as `output` in a rule of a definition',
    severity: 'error',
    commands: ['compile', 'verify', 'test', 'diff'],
    fix: 'Use only the names that the message lists: self, input, output, the parameters of the rule, and the variable of a macro.',
  },
  'invalid-message': {
    meaning: 'A message names `{x}`, but `x` is not a parameter',
    severity: 'error',
    commands: ['compile', 'verify', 'test', 'diff'],
    fix: 'Use in {braces} only the names of the parameters of the rule.',
  },
} as const satisfies Record<
  string,
  {
    readonly meaning: string;
    readonly severity: 'error' | 'warning';
    readonly commands: readonly ('compile' | 'verify' | 'test' | 'diff')[];
    readonly fix: string;
  }
>;
