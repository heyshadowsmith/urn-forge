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
import { classify, type Change } from './classify.js';

export { allowsBreaking } from './versions.js';
import { allowsBreaking } from './versions.js';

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
    showDiagnostics(report, display(io, resolve(io.cwd, path)), text, compiled.diagnostics.filter((x) => x.severity === 'error'));
    return compiled.model ? { model: compiled.model, applications: compiled.applications } : undefined;
  });
  const [old, next] = sides;
  if (!old || !next) {
    report.out('diff failed: a manifest does not compile');
    return report.end(1, { changes: [] });
  }
  const changes: Change[] = classify(old, next);
  for (const change of changes) report.out(`${change.class.padEnd(10)}  ${change.place}  ${change.message}`);
  const breaking = changes.filter((c) => c.class === 'breaking').length;
  const from = old.model.header.version;
  const to = next.model.header.version;
  const summary = `${changes.length} change(s), ${breaking} breaking, ${from} → ${to}`;
  const result = { from, to, breaking, changes };
  if (breaking === 0) {
    report.out(`diff passed: ${summary}`);
    return report.end(0, { ...result, allowed: true, why: 'no change is breaking' });
  }
  const verdict = decide('judge_version_change', { from_version: from, to_version: to });
  const allowed = verdict.output === 'breaking_allowed';
  const why = verdict.value.reason;
  if (allowed || values.report) {
    report.out(`diff passed: ${summary}: ${allowed ? `allowed, as ${why}` : `not allowed, as ${why} (reported only)`}`);
    return report.end(0, { ...result, allowed, why });
  }
  report.out(`diff failed: ${summary}: ${why}`);
  return report.end(1, { ...result, allowed, why });
}
