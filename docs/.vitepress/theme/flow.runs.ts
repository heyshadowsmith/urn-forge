// The real outputs behind the home page, from a starter project of `urn-forge init` (0.3.0) with
// the manifest of the home page (admit a visitor) and five scenarios, committed as main.
// noCode: verify before the core has admit (its first gate). correct, offbyone and everyone:
// urn-forge test with each of the three cores that the page shows; *Verify: the last line of
// verify --base main for that core. To refresh them, run the same cores again and paste the outputs here.

export const flowRuns = {
  noCode:
    "$ npx urn-forge verify\ngate 1  completeness  FAIL  tsc: 1 error(s) over src/core.ts; core satisfies DomainCore\n    src/core.ts:3  error  type-error  TS1360: Type '{}' does not satisfy the expected type 'DomainCore'.\n  Property 'admit' is missing in type '{}' but required in type 'DomainCore'.\n      fix: Correct the type error at the line that the problem gives; do not suppress it.",
  correct: '$ npx urn-forge test\nurn:shadow-arena:admissions  PASS  5 scenario(s), 10 step(s)\ntest passed',
  correctVerify: 'verify passed (gates 1, 2, 3, 4, 5)',
  offbyone:
    '$ npx urn-forge test\nurn:shadow-arena:admissions  FAIL  5 scenario(s): 4 passed, 1 failed\n    features/admit.feature:3  error  contract-violation  A visitor of 18 comes in: admit broke is_minor of admit: The visitor is 18 or older\n      fix: Correct the core so that its answer keeps the rule that the message names, and do not weaken the rule.\ntest failed: 1 of 5 scenario(s) failed',
  offbyoneVerify: 'verify passed (gates 1, 2, 3, 4, 5)',
  everyone:
    '$ npx urn-forge test\nurn:shadow-arena:admissions  FAIL  5 scenario(s): 4 passed, 1 failed\n    features/admit.feature:11  error  contract-violation  A visitor of 17 is refused: admit broke is_adult of admit: The visitor is under 18\n      fix: Correct the core so that its answer keeps the rule that the message names, and do not weaken the rule.\ntest failed: 1 of 5 scenario(s) failed',
  everyoneVerify: 'verify passed (gates 1, 2, 3, 4, 5)',
} as const;
