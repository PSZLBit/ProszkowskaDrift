import { parseManifest, type GameManifest } from '@pd/protocol';
import type { GameModule } from '@pd/sdk';

export type CatalogEntry = { manifest: unknown; loadScreen: (() => Promise<unknown>) | undefined };

/** A game the host can pick, with the lazy loader of its screen module (D-61). */
export type HostGame = { manifest: GameManifest; loadScreen: (() => Promise<unknown>) | undefined };

/** Validates the build-time catalog; the Worker refuses unknown games anyway. */
export function buildCatalog(entries: readonly CatalogEntry[]): HostGame[] {
  const games: HostGame[] = [];
  for (const entry of entries) {
    const parsed = parseManifest(entry.manifest);
    if (parsed.ok) {
      games.push({ manifest: parsed.value, loadScreen: entry.loadScreen });
    }
  }
  return games.sort((a, b) => a.manifest.name.localeCompare(b.manifest.name));
}

export function isGameModule(value: unknown): value is GameModule {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as GameModule).mount === 'function' &&
    typeof (value as GameModule).unmount === 'function'
  );
}

/** `game`: the game's own screen; `test`: it has none yet; `failed`: its chunk did not load. */
export type LoadedScreen = { module: GameModule; kind: 'game' | 'test' | 'failed' };

/** Loads a game's screen module, falling back to the built-in test screen. */
export async function loadScreen(game: HostGame, testScreen: GameModule): Promise<LoadedScreen> {
  if (!game.loadScreen) {
    return { module: testScreen, kind: 'test' };
  }
  try {
    const loaded = (await game.loadScreen()) as { default?: unknown };
    const candidate = loaded.default ?? loaded;
    if (isGameModule(candidate)) {
      return { module: candidate, kind: 'game' };
    }
  } catch {
    // Reported as `failed` below.
  }
  return { module: testScreen, kind: 'failed' };
}
