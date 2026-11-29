/**
 * The plan of the generated files of a folder: which file is current, which compile writes, and which it
 * removes. A pure decision over the files of the folder, which the writer of compile and gate 4 share.
 */
import type { GeneratedFile } from './code.js';

export type PlanEntry =
  | { readonly name: string; readonly status: 'unchanged' }
  /** The file is missing (existing undefined) or not current. */
  | { readonly name: string; readonly status: 'write'; readonly existing?: string; readonly content: string }
  /** A generated file that compile no longer makes. */
  | { readonly name: string; readonly status: 'remove' };

/** The plan, from the generated files of the folder by name and the files that compile makes now. */
export function planGenerated(existing: ReadonlyMap<string, string>, files: readonly GeneratedFile[]): PlanEntry[] {
  const made = new Set(files.map((f) => f.path));
  return [
    ...files.map((f): PlanEntry => {
      const current = existing.get(f.path);
      if (current === f.content) return { name: f.path, status: 'unchanged' };
      return current === undefined
        ? { name: f.path, status: 'write', content: f.content }
        : { name: f.path, status: 'write', existing: current, content: f.content };
    }),
    ...[...existing.keys()]
      .filter((name) => !made.has(name))
      .sort()
      .map((name): PlanEntry => ({ name, status: 'remove' })),
  ];
}
