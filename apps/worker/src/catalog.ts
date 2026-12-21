import { parseManifest, type GameManifest } from '@pd/protocol';
import armyRush from '../../../games/army-rush/manifest.json';
import proszkowskaDrift from '../../../games/proszkowska-drift/manifest.json';
import superBashFolds from '../../../games/super-bash-folds/manifest.json';

/**
 * Games the platform can host (D-51). Manifests live in `games/<id>/` and are
 * validated when the Worker loads, so a broken manifest fails tests and the
 * build instead of a room. The Proszkowska Drift layout is the interim D-14
 * scheme, not a final decision.
 */
function load(manifests: unknown[]): ReadonlyMap<string, GameManifest> {
  const games = new Map<string, GameManifest>();
  for (const raw of manifests) {
    const manifest = parseManifest(raw);
    if (!manifest.ok) {
      throw new Error(`invalid game manifest: ${manifest.message}`);
    }
    games.set(manifest.value.id, manifest.value);
  }
  return games;
}

export const GAMES = load([proszkowskaDrift, superBashFolds, armyRush]);

export function resolveGame(id: string): GameManifest | undefined {
  return GAMES.get(id);
}
