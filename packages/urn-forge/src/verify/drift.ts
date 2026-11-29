/**
 * Gate 4: drift. The generated files are the files that compile gives now, byte for byte, and there
 * is no generated file that compile no longer makes. A pure decision over the files of the folder, which
 * the command reads, through the plan that the writer of compile follows.
 */
import { join } from 'node:path';
import type { GeneratedFile } from '../generate/code.js';
import { planGenerated } from '../generate/plan.js';
import { gateOutcome, type GateOutcome, type GateProblem } from './types.js';

function firstDifferentLine(a: string, b: string): number {
  const x = a.split('\n');
  const y = b.split('\n');
  for (let i = 0; i < Math.max(x.length, y.length); i++) if (x[i] !== y[i]) return i + 1;
  return 1;
}

export function driftGate(outDir: string, existing: ReadonlyMap<string, string>, files: readonly GeneratedFile[], show: (path: string) => string): GateOutcome {
  const problems: GateProblem[] = [];
  for (const entry of planGenerated(existing, files)) {
    const file = show(join(outDir, entry.name));
    if (entry.status === 'write' && entry.existing === undefined)
      problems.push({ code: 'drift', severity: 'error', file, message: 'the generated file does not exist; run urn-forge compile' });
    else if (entry.status === 'write') {
      problems.push({
        code: 'drift',
        severity: 'error',
        file,
        line: firstDifferentLine(entry.existing!, entry.content),
        message: 'the generated file is not current; run urn-forge compile',
      });
    } else if (entry.status === 'remove')
      problems.push({ code: 'drift', severity: 'error', file, message: 'compile no longer makes this file; run urn-forge compile, which removes it' });
  }
  return { ...gateOutcome(4, '', problems), summary: `${files.length} generated file(s) compared byte for byte against ${show(outDir)}`, problems };
}
