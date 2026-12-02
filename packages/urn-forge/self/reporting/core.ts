// urn-forge's own core of reporting. Each function calls the function that urn-forge really uses, so the
// scenarios of self/reporting/features test the toolchain, not a copy of it.
import { CODES, fixOf } from '../../src/codes.js';
import { answer, type DomainCore } from './generated/reporting.generated.js';

export const reporting = {
  fix_of: ({ code }) =>
    answer('code_fix', { code, meaning: CODES[code].meaning, severity: CODES[code].severity, commands: [...CODES[code].commands], fix: fixOf(code) }),
} satisfies DomainCore;
