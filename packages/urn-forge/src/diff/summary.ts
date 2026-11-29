/**
 * The verdict of diff over its changes: a pure decision. With no breaking change, it passes. With one, it
 * passes when the versions allow it, or with --report, which only reports. The judge of the versions is
 * given, so that the decision of self/ stays behind its harness.
 */
import type { Change } from './classify.js';

export interface DiffSummary {
  readonly passed: boolean;
  /** The last line of the text report. */
  readonly verdict: string;
  readonly from: string;
  readonly to: string;
  readonly breaking: number;
  readonly allowed: boolean;
  readonly why: string;
}

export function summarizeDiff(
  changes: readonly Change[],
  from: string,
  to: string,
  reportOnly: boolean,
  judge: (from: string, to: string) => { readonly allowed: boolean; readonly why: string },
): DiffSummary {
  const breaking = changes.filter((c) => c.class === 'breaking').length;
  const summary = `${changes.length} change(s), ${breaking} breaking, ${from} → ${to}`;
  if (breaking === 0) return { passed: true, verdict: `diff passed: ${summary}`, from, to, breaking, allowed: true, why: 'no change is breaking' };
  const { allowed, why } = judge(from, to);
  if (allowed || reportOnly) {
    return {
      passed: true,
      verdict: `diff passed: ${summary}: ${allowed ? `allowed, as ${why}` : `not allowed, as ${why} (reported only)`}`,
      from,
      to,
      breaking,
      allowed,
      why,
    };
  }
  return { passed: false, verdict: `diff failed: ${summary}: ${why}`, from, to, breaking, allowed, why };
}
