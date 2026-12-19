import type { GameModule } from '@pd/sdk';
import { describe, expect, it } from 'vitest';
import { buildCatalog, loadScreen } from '../src/catalog';
import manifest from '../../../games/proszkowska-drift/manifest.json';

const fallback: GameModule = { mount: () => {}, unmount: () => {} };
const screen: GameModule = { mount: () => {}, unmount: () => {} };

describe('buildCatalog', () => {
  it('validates manifests, drops broken ones, and sorts by name', () => {
    const games = buildCatalog([
      { manifest: { ...manifest, id: 'zeta-game', name: 'Zeta' }, loadScreen: undefined },
      { manifest, loadScreen: undefined },
      { manifest: { id: 'Broken' }, loadScreen: undefined },
    ]);
    expect(games.map((game) => game.manifest.id)).toEqual(['proszkowska-drift', 'zeta-game']);
  });

  it('includes every game in games/', async () => {
    const { default: entries } = await import('virtual:game-catalog');
    expect(buildCatalog(entries).map((game) => game.manifest.id)).toContain('proszkowska-drift');
  });
});

describe('loadScreen', () => {
  const [game] = buildCatalog([{ manifest, loadScreen: undefined }]);

  it('uses the test screen when the game has no screen module', async () => {
    expect(await loadScreen(game!, fallback)).toEqual({ module: fallback, kind: 'test' });
  });

  it('loads the default export of the screen entry', async () => {
    expect(await loadScreen({ ...game!, loadScreen: async () => ({ default: screen }) }, fallback)).toEqual({ module: screen, kind: 'game' });
  });

  it.each([
    ['a chunk that fails', async () => Promise.reject(new Error('offline'))],
    ['an export that is not a module', async () => ({ default: { mount: 1 } })],
  ])('falls back to the test screen for %s', async (_, load) => {
    expect(await loadScreen({ ...game!, loadScreen: load }, fallback)).toEqual({ module: fallback, kind: 'failed' });
  });
});
