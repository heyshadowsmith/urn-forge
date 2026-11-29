/** The pure decisions of the hygiene group (planning/cli-audit-2-plan.md): diff's verdict, gate 4, and the inputs of verify. */
import { describe, expect, it } from 'vitest';
import type { Change } from '../src/diff/classify.js';
import { summarizeDiff } from '../src/diff/summary.js';
import { driftGate } from '../src/verify/drift.js';
import { cacheFolder, featuresProblem } from '../src/verify/inputs.js';

const breaking: Change = { class: 'breaking', place: 'urn:a:b:definition:x', message: 'm' };
const compatible: Change = { class: 'compatible', place: 'urn:a:b:definition:y', message: 'm' };
const judge = (allowed: boolean) => () => ({ allowed, why: allowed ? '2.0.0 is a new major version' : 'the major version is the same' });

describe('summarizeDiff', () => {
  it('passes with no breaking change, and asks no judge', () => {
    const s = summarizeDiff([compatible], '1.0.0', '1.1.0', false, () => {
      throw new Error('no judge');
    });
    expect([s.passed, s.verdict, s.allowed]).toEqual([true, 'diff passed: 1 change(s), 0 breaking, 1.0.0 → 1.1.0', true]);
  });

  it('passes a breaking change that the versions allow, fails one they do not, and only reports with --report', () => {
    expect(summarizeDiff([breaking], '1.0.0', '2.0.0', false, judge(true)).verdict).toBe(
      'diff passed: 1 change(s), 1 breaking, 1.0.0 → 2.0.0: allowed, as 2.0.0 is a new major version',
    );
    const failed = summarizeDiff([breaking], '1.0.0', '1.1.0', false, judge(false));
    expect([failed.passed, failed.verdict]).toEqual([false, 'diff failed: 1 change(s), 1 breaking, 1.0.0 → 1.1.0: the major version is the same']);
    const reported = summarizeDiff([breaking], '1.0.0', '1.1.0', true, judge(false));
    expect([reported.passed, reported.allowed]).toEqual([true, false]);
    expect(reported.verdict).toMatch(/: not allowed, as the major version is the same \(reported only\)$/);
  });
});

describe('gate 4 over the files of the folder', () => {
  it('finds a missing, a changed and an extra file, with no disk', () => {
    const existing = new Map([
      ['domain.generated.ts', 'a\nb\n'],
      ['old.generated.ts', ''],
    ]);
    const outcome = driftGate(
      'gen',
      existing,
      [
        { path: 'domain.generated.ts', content: 'a\nc\n' },
        { path: 'store.generated.ts', content: '' },
      ],
      (p) => p,
    );
    expect(outcome.problems.map((p) => [p.file, p.line, p.message.split(';')[0]])).toEqual([
      ['gen/domain.generated.ts', 2, 'the generated file is not current'],
      ['gen/store.generated.ts', undefined, 'the generated file does not exist'],
      ['gen/old.generated.ts', undefined, 'compile no longer makes this file'],
    ]);
    expect(outcome.pass).toBe(false);
  });
});

describe('the inputs of verify', () => {
  it('refuses a features path that does not exist, or a file that is not a .feature file', () => {
    const show = (p: string): string => p;
    expect(featuresProblem('features', { exists: false, isFolder: false }, show)?.message).toBe(
      'the features path does not exist, so gate 3 would read no scenario',
    );
    expect(featuresProblem('notes.md', { exists: true, isFolder: false }, show)?.message).toBe('the features path is a file, and not a .feature file');
    expect(featuresProblem('one.feature', { exists: true, isFolder: false }, show)).toBeUndefined();
    expect(featuresProblem('features', { exists: true, isFolder: true }, show)).toBeUndefined();
  });

  it('keeps the cache of gate 1 only in a node_modules folder that exists', () => {
    expect(cacheFolder('/p', { exists: true, isFolder: true })).toBe('/p/node_modules/.cache/urn-forge');
    expect(cacheFolder('/p', { exists: false, isFolder: false })).toBeUndefined();
    expect(cacheFolder('/p', { exists: true, isFolder: false })).toBeUndefined();
  });
});
