/** The contract at a git ref through a reader of the tree in memory. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { baseContract, baseManifest, GitReadError, type TreeReader } from '../src/verify/base.js';

const MANIFEST = readFileSync(new URL('./fixtures/booking/booking.manifest.yaml', import.meta.url), 'utf8');

/** A repository at /repo with one commit, HEAD, which holds these files. */
function tree(files: Record<string, string>, fail: { show?: string; list?: boolean } = {}): TreeReader {
  return {
    root: () => '/repo',
    hasCommit: (ref) => ref === 'HEAD',
    inTree: (path) => path.replace(/^\/repo\//, ''),
    show: (_ref, path) => {
      if (path === fail.show) throw new GitReadError('git show failed: ENOBUFS');
      return files[path];
    },
    list: (_ref, dir) => {
      if (fail.list) throw new GitReadError('git ls-tree failed: ENOBUFS');
      return Object.keys(files).filter((f) => dir === '.' || f.startsWith(`${dir}/`));
    },
  };
}

const paths = { manifest: '/repo/app/booking.manifest.yaml', features: '/repo/app/features' };
const show = (path: string): string => path.replace(/^\/repo\/app\//, '');

describe('the contract at a git ref', () => {
  it('reads the manifest and each feature at the ref', () => {
    const old = baseContract(
      tree({ 'app/booking.manifest.yaml': MANIFEST, 'app/features/a.feature': 'Feature: A', 'app/features/notes.md': '' }),
      paths,
      'HEAD',
      show,
    );
    expect('side' in old && old.features).toEqual([{ path: 'features/a.feature', text: 'Feature: A' }]);
  });

  it('finds a manifest that moved since the ref by its URN, so that a rename hides no change', () => {
    const urn = 'urn:demo:booking';
    const other = MANIFEST.replace('domain: booking', 'domain: other');
    const moved = baseContract(tree({ 'app/domain.manifest.yaml': MANIFEST, 'app/other.manifest.yaml': other }), { ...paths, urn }, 'HEAD', show);
    expect('side' in moved && moved.side.model.header.domain).toBe('booking');
    // A manifest of another domain in the folder is not the base of this one.
    expect(baseContract(tree({ 'app/other.manifest.yaml': other }), { ...paths, urn }, 'HEAD', show)).toEqual({ nothing: 'the manifest is new since HEAD' });
    // A file that the tree lists and cannot show is not the base either.
    const gone: TreeReader = { ...tree({}), list: () => ['app/gone.manifest.yaml'] };
    expect(baseContract(gone, { ...paths, urn }, 'HEAD', show)).toEqual({ nothing: 'the manifest is new since HEAD' });
  });

  it('finds a manifest that moved to another folder, and one from before the description of the domain', () => {
    const urn = 'urn:demo:booking';
    const older = MANIFEST.replace(/\n {2}description: [^\n]*/, '');
    expect(older).not.toContain('description: The bookings');
    // A file that is not YAML, or a manifest of another domain, is passed over.
    const files = { 'contract/broken.manifest.yaml': 'manifest: [', 'contract/other.manifest.yaml': 'manifest: 3', 'contract/domain.manifest.yaml': older };
    const moved = baseContract(tree(files), { ...paths, urn }, 'HEAD', show);
    expect('side' in moved && moved.side.model.header).toMatchObject({ domain: 'booking', description: '' });
  });

  it('gives a problem outside a repository, and for a ref that is not a commit', () => {
    expect(baseContract({ ...tree({}), root: () => undefined }, paths, 'HEAD', show)).toEqual({ problem: 'the manifest is not in a git repository' });
    expect(baseContract(tree({}), paths, 'main', show)).toEqual({
      problem: 'main is not a commit of this repository: fetch it, with enough history, or give another ref',
    });
  });

  it('gives nothing to compare for a new manifest, and for one that does not compile', () => {
    expect(baseContract(tree({}), paths, 'HEAD', show)).toEqual({ nothing: 'the manifest is new since HEAD' });
    expect(baseContract(tree({ 'app/booking.manifest.yaml': 'version: [' }), paths, 'HEAD', show)).toEqual({
      nothing: 'the manifest at HEAD does not compile',
    });
  });

  it('gives a problem, not a failure of urn-forge, when git cannot read a feature or the list of features', () => {
    const files = { 'app/booking.manifest.yaml': MANIFEST, 'app/features/a.feature': 'Feature: A' };
    expect(baseContract(tree(files, { show: 'app/features/a.feature' }), paths, 'HEAD', show)).toEqual({
      problem: 'git cannot read the contract at HEAD: git show failed: ENOBUFS',
    });
    expect(baseContract(tree(files, { list: true }), paths, 'HEAD', show)).toEqual({
      problem: 'git cannot read the contract at HEAD: git ls-tree failed: ENOBUFS',
    });
  });

  it('lets an error that is not of git through: a bug of urn-forge, not a problem of the base', () => {
    const broken: TreeReader = {
      ...tree({}),
      root: () => {
        throw new TypeError('a bug');
      },
    };
    expect(() => baseContract(broken, paths, 'HEAD', show)).toThrow(TypeError);
  });

  it('gives a problem for a feature that the tree lists and cannot show', () => {
    const listed: TreeReader = { ...tree({ 'app/booking.manifest.yaml': MANIFEST }), list: () => ['app/features/gone.feature'] };
    expect(baseContract(listed, paths, 'HEAD', show)).toEqual({
      problem: 'git cannot read the contract at HEAD: app/features/gone.feature is listed at HEAD, and cannot be shown',
    });
  });

  it('chooses the base by its path, then by its URN in its folder, then anywhere', () => {
    const tree = [
      { path: 'old/b.manifest.yaml', urn: 'urn:demo:b' },
      { path: 'app/x.manifest.yaml', urn: 'urn:demo:b' },
    ];
    expect(baseManifest('app/b.manifest.yaml', 'urn:demo:b', tree)).toBe('app/x.manifest.yaml');
    expect(baseManifest('old/b.manifest.yaml', undefined, tree)).toBe('old/b.manifest.yaml');
    expect(baseManifest('app/b.manifest.yaml', undefined, tree)).toBeUndefined();
    expect(baseManifest('new/b.manifest.yaml', 'urn:demo:b', tree)).toBe('old/b.manifest.yaml');
  });
});
