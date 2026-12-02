/**
 * The contract at a git ref, for gate 5: the manifest and the features of a domain at their paths of the
 * working tree. A pure decision over a reader of the tree, which a test gives in memory.
 */
import { dirname, join } from 'node:path';
import { compileManifest } from '../compile.js';
import { parse } from 'yaml';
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

/** The namespace and the domain of a manifest, read from its header only: an older manifest matches too. */
function urnOf(text: string): string | undefined {
  try {
    const header = (parse(text) as { manifest?: { namespace?: unknown; domain?: unknown } } | null)?.manifest;
    return typeof header?.namespace === 'string' && typeof header.domain === 'string' ? `urn:${header.namespace}:${header.domain}` : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The text of the manifest at a ref: at its path of the working tree, or, when it moved, the
 * `*.manifest.yaml` of the tree at the ref that has the same URN, so that a rename or a move does not hide a
 * change. The URN is read from the header only, so a manifest from before a change of its format matches.
 */
function manifestAt(reader: TreeReader, ref: string, path: string, urn: string | undefined): string | undefined {
  const text = reader.show(ref, path);
  if (text !== undefined || urn === undefined) return text;
  const texts = new Map<string, string>();
  for (const name of reader.list(ref, '.').filter((file) => file.endsWith('.manifest.yaml'))) {
    const other = reader.show(ref, name);
    if (other !== undefined) texts.set(name, other);
  }
  const found = baseManifest(
    path,
    urn,
    [...texts].map(([name, other]) => ({ path: name, urn: urnOf(other) })),
  );
  return found === undefined ? undefined : texts.get(found);
}

/**
 * The manifest of the tree at the base for a manifest of the working tree: the file at its path, or else the
 * manifest with its URN, in its folder first and then in the whole tree. Undefined when there is none.
 */
export function baseManifest(
  path: string,
  urn: string | undefined,
  tree: readonly { readonly path: string; readonly urn?: string | undefined }[],
): string | undefined {
  if (tree.some((file) => file.path === path)) return path;
  if (urn === undefined) return undefined;
  const same = tree.filter((file) => file.urn === urn);
  return (same.find((file) => dirname(file.path) === dirname(path)) ?? same[0])?.path;
}

export function baseContract(
  reader: TreeReader,
  paths: { readonly manifest: string; readonly features: string; readonly urn?: string },
  ref: string,
  show: (path: string) => string,
): ContractGateInput['old'] {
  try {
    const root = reader.root();
    if (root === undefined) return { problem: 'the manifest is not in a git repository' };
    if (!reader.hasCommit(ref)) return { problem: `${ref} is not a commit of this repository: fetch it, with enough history, or give another ref` };
    const text = manifestAt(reader, ref, reader.inTree(paths.manifest), paths.urn);
    if (text === undefined) return { nothing: `the manifest is new since ${ref}` };
    const compiled = compileManifest(text, { base: true });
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
