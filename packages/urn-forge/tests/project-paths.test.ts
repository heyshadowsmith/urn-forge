/** resolveProject: the paths of a project from its config and flags, with no file read. */
import { describe, expect, it } from 'vitest';
import { resolveProject, type ProjectPlace } from '../src/project-paths.js';

const at: ProjectPlace = {
  cwd: '/work',
  configPath: '/work/app/urn-forge.config.ts',
  same: (p) => p.toLowerCase(),
  show: (p) => p,
  manifestsIn: () => ['app.manifest.yaml'],
};

describe('resolveProject', () => {
  it('gives the default paths, relative to the config', () => {
    expect(resolveProject({}, {}, at)).toEqual({
      ok: true,
      project: {
        configPath: '/work/app/urn-forge.config.ts',
        base: '/work/app',
        tsconfigPath: '/work/app/tsconfig.json',
        domains: [
          {
            manifestPath: '/work/app/app.manifest.yaml',
            outDir: '/work/app/src/generated',
            corePath: '/work/app/src/core.ts',
            featuresPath: '/work/app/features',
          },
        ],
      },
    });
  });

  it('takes a path of the config relative to the config, and a flag relative to the working directory', () => {
    const r = resolveProject(
      { tsconfig: 'ts.json', domains: [{ manifest: 'm.yaml', core: 'core.ts', shell: ['src/routes', 'main.ts'] }] },
      { manifest: 'other.yaml', tsconfig: 'flag.json' },
      at,
    );
    if (!r.ok) throw new Error('not ok');
    expect(r.project.domains[0]).toMatchObject({
      manifestPath: '/work/other.yaml',
      corePath: '/work/app/core.ts',
      shellPaths: ['/work/app/src/routes', '/work/app/main.ts'],
    });
    expect(r.project.tsconfigPath).toBe('/work/flag.json');
  });

  it('refuses a flag of one domain with several domains, as a usage error', () => {
    expect(
      resolveProject(
        {
          domains: [
            { manifest: 'a.yaml', shell: [] },
            { manifest: 'b.yaml', shell: [] },
          ],
        },
        { out: 'gen' },
        at,
      ),
    ).toEqual({
      ok: false,
      usage: '--out names the path of one domain, and the config has 2 domains: change the config',
    });
  });

  it('gives each clash of two domains, by the key of their paths', () => {
    const r = resolveProject(
      {
        domains: [
          { manifest: 'A.yaml', out: 'gen', features: 'f1', shell: [] },
          { manifest: 'a.yaml', out: 'gen', features: 'f2', shell: [] },
        ],
      },
      {},
      at,
    );
    expect(r).toEqual({
      ok: false,
      problems: ['two domains read the manifest /work/app/a.yaml; give each domain its own', 'two domains write to /work/app/gen; give each domain its own'],
    });
  });
});
