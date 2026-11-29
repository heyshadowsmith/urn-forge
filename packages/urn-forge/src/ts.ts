/**
 * TypeScript, loaded on first use through require. TypeScript is one large CommonJS file: Node loads it
 * through require in about a third of the time of an ESM import, which parses it again to find its
 * exports. A command that never reads it does not load it at all.
 */
import { createRequire } from 'node:module';
import type * as TS from 'typescript';

let loaded: typeof TS | undefined;

/** The TypeScript module; the first property read loads it. */
export const ts: typeof TS = new Proxy({} as typeof TS, {
  get: (_target, key) => Reflect.get((loaded ??= withoutSourceMaps(() => createRequire(import.meta.url)('typescript') as typeof TS)), key),
});

/**
 * Runs a load with the source maps of Node off. tsx turns them on for the whole process, and Node then reads
 * each line of typescript.js (9 MB) for the map that its last line names, which the package does not ship.
 */
function withoutSourceMaps<T>(load: () => T): T {
  const was = process.sourceMapsEnabled;
  process.setSourceMapsEnabled(false);
  try {
    return load();
  } finally {
    process.setSourceMapsEnabled(was);
  }
}
