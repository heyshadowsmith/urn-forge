/**
 * `urn-forge diff <old> <new>`: the changes between two manifests, and whether the version allows the
 * breaking ones. By semver, a breaking change is allowed in 0.x, in a pre-release (2.0.0-alpha.1), and
 * across a new major version; within one major version, it is an error.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseOptions, UsageError } from '../options.js';
import { display, showDiagnostics, unreadable, type CliIo, type Report } from '../report.js';
import { compileManifest } from '../compile.js';
import { decide } from '../self.js';
import { classify, type Change } from '../diff/classify.js';
import { summarizeDiff } from '../diff/summary.js';

export async function diffCommand(io: CliIo, report: Report, argv: readonly string[]): Promise<number> {
  const { positionals, values } = parseOptions('diff', argv);
  if (positionals.length !== 2) throw new UsageError('takes two manifests: urn-forge diff <old manifest> <new manifest>');
  const sides = positionals.map((path) => {
    let text: string;
    try {
      text = readFileSync(resolve(io.cwd, path), 'utf8');
    } catch (error) {
      report.problem({ code: 'manifest-unreadable', severity: 'error', file: display(io, resolve(io.cwd, path)), message: unreadable('manifest', error) });
      return undefined;
    }
    const compiled = compileManifest(text);
    showDiagnostics(
      report,
      display(io, resolve(io.cwd, path)),
      text,
      compiled.diagnostics.filter((x) => x.severity === 'error'),
    );
    return compiled.model ? { model: compiled.model, applications: compiled.applications } : undefined;
  });
  const [old, next] = sides;
  if (!old || !next) {
    const unreadable = report.problems.some((x) => x.code === 'manifest-unreadable');
    report.out(`diff failed: ${unreadable ? 'a manifest cannot be read' : 'a manifest does not compile'}`);
    return report.end(1, { changes: [] });
  }
  // Gather the changes, decide, then render.
  const changes: Change[] = classify(old, next);
  const s = summarizeDiff(changes, old.model.header.version, next.model.header.version, values.report === true, (from, to) => {
    const verdict = decide('judge_version_change', { from_version: from, to_version: to });
    return { allowed: verdict.output === 'breaking_allowed', why: verdict.value.reason };
  });
  for (const change of changes) report.out(`${change.class.padEnd(10)}  ${change.place}  ${change.message}`);
  report.out(s.verdict);
  return report.end(s.passed ? 0 : 1, { from: s.from, to: s.to, breaking: s.breaking, changes, allowed: s.allowed, why: s.why });
}
