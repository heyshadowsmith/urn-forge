/**
 * The verdict of verify over each domain: a pure decision over the outcomes of the gates. A problem of the
 * shared shell is kept once, for the first domain that has it; the warnings of the manifests count with those
 * of the gates; and the verdict line names each gate that failed, with its domain when there are several.
 */
import type { GateOutcome } from './types.js';

/** The outcomes of the gates of one domain, as the shell gathers them. */
export interface DomainOutcomes {
  readonly urn: string;
  /** The warnings of its manifest, such as deprecated-use. */
  readonly manifestWarnings: number;
  readonly outcomes: readonly GateOutcome[];
}

export interface VerifySummary {
  readonly passed: boolean;
  readonly warnings: number;
  /** Each domain with its outcomes, with no problem of the shell that an earlier domain has. */
  readonly domains: readonly DomainOutcomes[];
  /** The last line of the text report. */
  readonly verdict: string;
}

export function summarizeVerify(domains: readonly DomainOutcomes[]): VerifySummary {
  const several = domains.length > 1;
  // Each problem of the shell, by its key, with the domain that shows it.
  const shownUnder = new Map<string, string>();
  const kept = domains.map((d) => ({
    ...d,
    outcomes: d.outcomes.map((o) => {
      if (o.gate !== 2) return o;
      const elsewhere = new Set<string>();
      const problems = o.problems.filter((problem) => {
        const key = `${problem.code} ${problem.file} ${problem.line ?? ''} ${problem.message}`;
        const shown = shownUnder.get(key);
        if (shown !== undefined) {
          elsewhere.add(shown);
          return false;
        }
        shownUnder.set(key, d.urn);
        return true;
      });
      const removed = o.problems.length - problems.length;
      if (removed === 0) return o;
      // The count of the summary is of the problems that this domain lists, and it says where the others are.
      const summary = o.summary.replace(/: \d+ problem\(s\)$/, `: ${problems.length} problem(s); ${removed} shown under ${[...elsewhere].join(', ')}`);
      return { ...o, problems, summary };
    }),
  }));
  const warnings = kept.reduce((n, d) => n + d.manifestWarnings + d.outcomes.reduce((m, o) => m + o.problems.filter((p) => p.severity === 'warning').length, 0), 0);
  const failures = kept.flatMap((d) => {
    const failed = d.outcomes.filter((o) => !o.pass).map((o) => o.gate);
    return failed.length === 0 ? [] : [several ? `${d.urn} gate ${failed.join(', ')}` : `gate ${failed.join(', ')}`];
  });
  if (failures.length > 0) return { passed: false, warnings, domains: kept, verdict: `verify failed: ${failures.join('; ')}` };
  const ran = `gates ${(kept.at(-1)?.outcomes ?? []).map((o) => o.gate).join(', ')}`;
  const what = several ? `${kept.length} domains, ${ran}` : ran;
  return { passed: true, warnings, domains: kept, verdict: warnings > 0 ? `verify passed with ${warnings} warning(s) (${what})` : `verify passed (${what})` };
}
