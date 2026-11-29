#!/usr/bin/env node
// ste-lint, the check of ASD-STE100, on the docs of users and agents (ste.config.json). ste-lint has no
// record of the findings that a project already has, so this script keeps one, ste-baseline.json, by file
// and rule, as eslint-suppressions.json does for ESLint:
//
//   node scripts/ste-check.ts           fails on a new finding, and on a record that a fix made too high
//   node scripts/ste-check.ts --write   writes the record again, after a fix
//
// So a new page or a new sentence follows ASD-STE100, and the record of the old ones only gets shorter.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

interface Finding {
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly ruleId: string;
  readonly message: string;
}

/** The count of the findings of each file, by rule. */
type Counts = Record<string, Record<string, number>>;

const root = fileURLToPath(new URL('..', import.meta.url));
const baselinePath = path.join(root, 'ste-baseline.json');

function findingsOf(): Finding[] {
  const cli = path.join(root, 'node_modules/@mark1russell7/ste-lint/dist/cli.js');
  const run = spawnSync(process.execPath, [cli, '--format', 'json'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (run.error !== undefined || run.stdout === '') throw new Error(`ste-lint did not run: ${run.error?.message ?? run.stderr}`);
  return (JSON.parse(run.stdout) as { findings: Finding[] }).findings;
}

function countsOf(findings: readonly Finding[]): Counts {
  const counts: Counts = {};
  for (const f of [...findings].sort((a, b) => a.file.localeCompare(b.file) || a.ruleId.localeCompare(b.ruleId))) {
    const rules = (counts[f.file] ??= {});
    rules[f.ruleId] = (rules[f.ruleId] ?? 0) + 1;
  }
  return counts;
}

/** The lines that say how the findings differ from the record: empty when they keep it. */
function differences(findings: readonly Finding[], counts: Counts, record: Counts): string[] {
  const lines: string[] = [];
  for (const file of new Set([...Object.keys(counts), ...Object.keys(record)])) {
    for (const rule of new Set([...Object.keys(counts[file] ?? {}), ...Object.keys(record[file] ?? {})])) {
      const now = counts[file]?.[rule] ?? 0;
      const before = record[file]?.[rule] ?? 0;
      if (now > before) {
        lines.push(`${file}: ${String(now - before)} new finding(s) of ${rule}:`);
        for (const f of findings.filter((x) => x.file === file && x.ruleId === rule)) lines.push(`  ${String(f.line)}:${String(f.column)}  ${f.message}`);
      } else if (now < before) {
        lines.push(`${file}: ${String(before - now)} finding(s) of ${rule} fixed; run npm run prose:record to make the record shorter`);
      }
    }
  }
  return lines;
}

const findings = findingsOf();
const counts = countsOf(findings);
if (process.argv.includes('--write')) {
  writeFileSync(baselinePath, `${JSON.stringify(counts, null, 2)}\n`);
  console.log(`ste-baseline.json: ${String(findings.length)} finding(s) in ${String(Object.keys(counts).length)} file(s)`);
} else {
  const lines = differences(findings, counts, JSON.parse(readFileSync(baselinePath, 'utf8')) as Counts);
  for (const line of lines) console.log(line);
  console.log(lines.length > 0 ? 'ste-lint: the docs do not keep the record' : `ste-lint: ${String(findings.length)} recorded finding(s), none new`);
  process.exitCode = lines.length > 0 ? 1 : 0;
}
