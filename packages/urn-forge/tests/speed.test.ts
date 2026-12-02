/** Speed (planning/cli-audit-2-plan.md): TypeScript loads with no source maps, and one run shares parsed files. */
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { coreProgram, type SourceFiles } from '../src/verify/completeness.js';
import { ts } from '../src/ts.js';

const PACKAGE = fileURLToPath(new URL('..', import.meta.url));

describe('the load of TypeScript', () => {
  it('leaves the source maps of the process as they were', () => {
    process.setSourceMapsEnabled(true);
    expect(typeof ts.version).toBe('string');
    expect(process.sourceMapsEnabled).toBe(true);
  });
});

describe('the parsed files of one run', () => {
  it('are shared by the programs of its domains', () => {
    const sourceFiles: SourceFiles = new Map();
    const options = {
      corePath: `${PACKAGE}self/reporting/core.ts`,
      generatedPath: `${PACKAGE}self/reporting/generated/reporting.generated.ts`,
      tsconfigPath: `${PACKAGE}tsconfig.json`,
      show: (p: string) => p,
      sourceFiles,
    };
    const first = coreProgram(options);
    const second = coreProgram(options);
    if (typeof first === 'string' || typeof second === 'string') throw new Error('no program');
    expect(sourceFiles.size).toBeGreaterThan(10);
    const lib = first.program.getSourceFiles().find((f) => f.fileName.includes('/typescript/lib/lib.'))!;
    expect(second.program.getSourceFile(lib.fileName)).toBe(lib);
    expect(second.diagnostics()).toEqual(first.diagnostics());
  });
});
