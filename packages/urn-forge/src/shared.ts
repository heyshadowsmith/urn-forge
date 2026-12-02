/**
 * Values shared across manifests (planning/echolocation-improvements-plan.md, Change 6 B): a value can name a value
 * of another domain by its URN, `urn:<namespace>:<domain>:value:<name>`. The manifests of the config, or of the
 * tree at the base for gate 5, are an index by URN; a value that names another one in turn is followed, and a
 * cycle is a problem.
 */
import { Diagnostics } from './diagnostics.js';
import { BASE_TYPES, readManifest, type BaseType, type ManifestDecl } from './manifest.js';

/** A shared value: its number, its definition in its own manifest, and the base of that definition. */
interface SharedValue {
  readonly value: unknown;
  readonly type: string;
  readonly base: BaseType | undefined;
}

/** The value of a URN, or why there is none. */
export type Shared = (urn: string) => SharedValue | { readonly problem: string };

const VALUE_URN = /^urn:([a-z][a-z0-9-]{1,31}):([a-z][a-z0-9_]*):value:([a-z][a-z0-9_]*)$/u;

/** The base of a definition of a manifest: the end of its chain of type names. */
function baseOf(decl: ManifestDecl, type: string): BaseType | undefined {
  const seen = new Set<string>();
  let current: string | undefined = type;
  while (current !== undefined && !seen.has(current)) {
    if ((BASE_TYPES as readonly string[]).includes(current)) return current as BaseType;
    seen.add(current);
    const name: string = current;
    current = decl.definitions.find((d) => d.name === name)?.type;
  }
  return undefined;
}

/** The index of the values of some manifests, by URN. */
export function sharedValues(texts: readonly string[], options: { readonly base?: boolean } = {}): Shared {
  const manifests = new Map<string, ManifestDecl>();
  for (const text of texts) {
    const decl = readManifest(text, new Diagnostics(), options);
    if (decl) manifests.set(`urn:${decl.header.namespace}:${decl.header.domain}`, decl);
  }
  const resolve = (urn: string, stack: readonly string[]): SharedValue | { readonly problem: string } => {
    const match = VALUE_URN.exec(urn);
    if (!match) return { problem: `${urn} is not the URN of a value: urn:<namespace>:<domain>:value:<name>` };
    if (stack.includes(urn)) return { problem: `${urn} names itself: ${[...stack, urn].join(' → ')}` };
    const [, namespace = '', domain = '', name = ''] = match;
    const decl = manifests.get(`urn:${namespace}:${domain}`);
    if (!decl) return { problem: `urn:${namespace}:${domain} is not a domain of the config` };
    const value = decl.values.find((v) => v.name === name);
    if (!value) return { problem: `urn:${namespace}:${domain} has no value ${name}` };
    if (value.from !== undefined) return resolve(value.from, [...stack, urn]);
    if (value.type === undefined) return { problem: `${urn} has no definition` };
    return { value: value.value, type: value.type, base: baseOf(decl, value.type) };
  };
  return (urn) => resolve(urn, []);
}
