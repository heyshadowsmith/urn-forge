/**
 * The contract at a git ref, for gate 5: the manifest and the features of a domain at their paths of the
 * working tree. A pure decision over a reader of the tree, which a test gives in memory.
 */
import { join } from 'node:path';
import { compileManifest } from '../compile.js';
import type { ContractGateInput } from './contract.js';

/** The tree of a commit. */
export interface TreeReader {
  /** The root of the repository; undefined outside one. */
  root(): string | undefined;
  hasCommit(ref: string): boolean;
  /** A path of the working tree as a path of the tree of a commit. */
  inTree(path: string): string;
  /** The text of a file at a ref; undefined when it is not in the tree. */
  show(ref: string, path: string): string | undefined;
  /** The files under a folder at a ref. */
  list(ref: string, dir: string): string[];
}

/** git failed for a reason other than its answer. */
export class GitReadError extends Error {}

export function baseContract(
  reader: TreeReader,
  paths: { readonly manifest: string; readonly features: string },
  ref: string,
  show: (path: string) => string,
): ContractGateInput['old'] {
  try {
    const root = reader.root();
    if (root === undefined) return { problem: 'the manifest is not in a git repository' };
    if (!reader.hasCommit(ref)) return { problem: `${ref} is not a commit of this repository: fetch it, with enough history, or give another ref` };
    const text = reader.show(ref, reader.inTree(paths.manifest));
    if (text === undefined) return { nothing: `the manifest is new since ${ref}` };
    const compiled = compileManifest(text);
    if (!compiled.model) return { nothing: `the manifest at ${ref} does not compile` };
    const names = reader.list(ref, reader.inTree(paths.features)).filter((name) => name.endsWith('.feature'));
    const features = names.map((name) => {
      const feature = reader.show(ref, name);
      if (feature === undefined) throw new GitReadError(`${name} is listed at ${ref}, and cannot be shown`);
      return { path: show(join(root, name)), text: feature };
    });
    return { side: { model: compiled.model, applications: compiled.applications }, features };
  } catch (error) {
    if (error instanceof GitReadError) return { problem: `git cannot read the contract at ${ref}: ${error.message}` };
    throw error;
  }
}
