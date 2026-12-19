import type { ControllerModule } from '@pd/sdk';

/** Lazy loaders for custom controller entries, keyed `<gameId>/<entry>` (D-51). */
export type ControllerRegistry = Record<string, () => Promise<unknown>>;

export function registryKey(gameId: string, entry: string): string {
  return `${gameId}/${entry}`;
}

function isControllerModule(value: unknown): value is ControllerModule {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as ControllerModule).mount === 'function' &&
    typeof (value as ControllerModule).unmount === 'function'
  );
}

/** Loads a custom controller chunk; undefined when the entry is missing or not a module. */
export async function loadController(registry: ControllerRegistry, gameId: string, entry: string): Promise<ControllerModule | undefined> {
  const load = registry[registryKey(gameId, entry)];
  if (!load) {
    return undefined;
  }
  try {
    const loaded = (await load()) as { default?: unknown };
    const candidate = loaded.default ?? loaded;
    return isControllerModule(candidate) ? candidate : undefined;
  } catch {
    return undefined;
  }
}
