/**
 * The forms of an output and of the parameters of a rule (planning/echolocation-improvements-plan.md, step 6): an
 * output with no value, an output with one value of any definition, and parameters with names of their own. A
 * project with each form compiles, verifies and passes its scenarios.
 */
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect, it } from 'vitest';
import { main } from '../src/cli.js';

const FIXTURES = fileURLToPath(new URL('fixtures/', import.meta.url));
const dir = mkdtempSync(path.join(FIXTURES, '.outputs-'));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

const MANIFEST = [
  'manifest:',
  '  namespace: demo',
  '  domain: leap',
  '  description: How a wanderer leaves the ground',
  '  version: 0.1.0',
  'definitions:',
  '  grounded: { description: Whether the wanderer stands, type: boolean }',
  '  fall_speed: { description: A fall speed in pixels per second, type: number, rules: [{ minimum: 0 }] }',
  '  velocity: { description: A speed in pixels per second that is negative upward, type: number }',
  '  take_off_request:',
  '    description: The state of the wanderer when the jump key is pressed',
  '    type: object',
  '    properties: [grounded, fall_speed]',
  '    rules: [{ required: [grounded, fall_speed] }]',
  'rules:',
  '  rises_at:',
  '    description: The wanderer rises at a speed, and is pushed back',
  '    parameters: { rise: velocity, push: velocity }',
  '    rule: output == -rise && push >= 0.0',
  '    failure_message: A jump must rise at {rise}',
  '  stands:',
  '    description: Only a standing wanderer jumps',
  '    rule: input.grounded',
  '    failure_message: A wanderer in the air does not jump',
  '  in_the_air:',
  '    description: A wanderer in the air does not jump',
  "    rule: '!input.grounded'",
  '    failure_message: Only a wanderer in the air stays',
  'operations:',
  '  take_off:',
  '    description: Decide if a press of the jump key starts a jump',
  '    input: take_off_request',
  '    output:',
  '      - jump: { value: velocity, rules: [stands, { rises_at: { rise: 700, push: 0 } }] }',
  '      - stay: [in_the_air]',
  '',
].join('\n');

const CORE = `import { answer, type DomainCore } from './generated/leap.generated.js';

// The core keeps its own numbers; the harness checks each answer against the rules of the contract.
const rise = 700;

export const core = {
  take_off: ({ grounded }) => (grounded ? answer('jump', -rise) : answer('stay')),
} satisfies DomainCore;
`;

const FEATURE = `Feature: Take off

  Scenario: A standing wanderer jumps at its speed
    When I run "take_off" with:
      | grounded | fall_speed |
      | true     | 0          |
    Then the output is "jump":
      | value |
      | -700  |

  Scenario: A wanderer in the air stays
    When I run "take_off" with:
      | grounded | fall_speed |
      | false    | 120        |
    Then the output is "stay"

  Scenario: A negative fall speed is rejected
    When I run "take_off" with:
      | grounded | fall_speed |
      | true     | -1         |
    Then the input is rejected by "minimum" of "fall_speed"

  Scenario: A missing state is rejected
    When I run "take_off" with:
      | grounded |
      | true     |
    Then the input is rejected by "required" of "take_off_request"
`;

async function run(argv: string[]): Promise<{ code: number; out: string[] }> {
  const out: string[] = [];
  const write = (text: string): void => {
    out.push(text);
  };
  const code = await main(argv, { cwd: dir, stdout: write, stderr: write });
  return { code, out };
}

it('compiles, verifies and passes the scenarios of an output with no value, one with a value, and named parameters', async () => {
  writeFileSync(path.join(dir, 'leap.manifest.yaml'), MANIFEST);
  writeFileSync(path.join(dir, 'core.ts'), CORE);
  mkdirSync(path.join(dir, 'features'));
  writeFileSync(path.join(dir, 'features', 'take_off.feature'), FEATURE);
  cpSync(path.join(FIXTURES, 'booking', 'tsconfig.json'), path.join(dir, 'tsconfig.json'));
  writeFileSync(
    path.join(dir, 'urn-forge.config.ts'),
    "import { defineConfig } from '../../../src/config.js';\n\nexport default defineConfig({\n  domains: [{ out: 'generated', core: 'core.ts', shell: [] }],\n});\n",
  );
  expect(await run(['compile'])).toMatchObject({ code: 0 });
  const verify = await run(['verify']);
  expect(verify.out.at(-1)).toBe('verify passed (gates 1, 2, 3, 4)');
  expect(await run(['test'])).toEqual({ code: 0, out: ['urn:demo:leap  PASS  4 scenario(s), 8 step(s)', 'test passed'] });

  // A rule of an output with no value cannot read output, and a wrong value is a violation.
  writeFileSync(path.join(dir, 'leap.manifest.yaml'), MANIFEST.replace("rule: '!input.grounded'", "rule: '!input.grounded && output == 0.0'"));
  const reads = await run(['compile', '--format', 'json']);
  expect((JSON.parse(reads.out.join('')) as { problems: { code: string }[] }).problems.map((p) => p.code)).toEqual(['rule-scope']);
  writeFileSync(path.join(dir, 'leap.manifest.yaml'), MANIFEST);
  writeFileSync(path.join(dir, 'core.ts'), CORE.replace("answer('jump', -rise)", "answer('jump', -rise + 1)"));
  const wrong = await run(['test']);
  expect(wrong.out.join('\n')).toMatch(/contract-violation {2}.*A jump must rise at 700/);
}, 60_000);
