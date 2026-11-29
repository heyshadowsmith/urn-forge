/**
 * The inputs of verify: the .feature files of gate 3, and the folder of the cache of gate 1. Each is a pure
 * decision over what is on disk, which the shell part of this module reads.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { filesUnder } from '../files.js';
import type { GateProblem } from './types.js';

/** What is at a path, as the decisions below need it. */
export interface PathState {
  readonly exists: boolean;
  readonly isFolder: boolean;
}

/** The problem of a features path that gate 3 cannot read: it does not exist, or it is a file but not a .feature file. */
export function featuresProblem(path: string, state: PathState, show: (path: string) => string): GateProblem | undefined {
  const problem = (message: string): GateProblem => ({ code: 'missing-input', severity: 'error', file: show(path), message });
  if (!state.exists) return problem('the features path does not exist, so gate 3 would read no scenario');
  if (!state.isFolder && !path.endsWith('.feature')) return problem('the features path is a file, and not a .feature file');
  return undefined;
}

/** The folder of the cache of gate 1: in node_modules of the folder of the config, and only when that exists. */
export function cacheFolder(base: string, nodeModules: PathState): string | undefined {
  return nodeModules.exists && nodeModules.isFolder ? join(base, 'node_modules', '.cache', 'urn-forge') : undefined;
}

/** What is at a path, read from the disk. */
export function stateOf(path: string): PathState {
  return existsSync(path) ? { exists: true, isFolder: statSync(path).isDirectory() } : { exists: false, isFolder: false };
}

/** The .feature files of a path with their text, as the output shows their paths, and the problem of the path. */
export function gatherFeatures(path: string, show: (path: string) => string): { files: { path: string; text: string }[]; problems: GateProblem[] } {
  const problem = featuresProblem(path, stateOf(path), show);
  if (problem) return { files: [], problems: [problem] };
  const files = filesUnder(path, (name) => name.endsWith('.feature')).sort();
  return { files: files.map((file) => ({ path: show(file), text: readFileSync(file, 'utf8') })), problems: [] };
}
