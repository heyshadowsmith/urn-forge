/** The version of urn-forge, from its package.json: a leaf that imports nothing of urn-forge, for each module that needs it. */
import { readFileSync } from 'node:fs';

export const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version as string;
