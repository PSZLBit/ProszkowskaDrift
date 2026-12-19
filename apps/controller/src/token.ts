import { TOKEN_PATTERN } from '@pd/protocol';

const KEY = 'pd.playerToken';

function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/**
 * The player token that lets this phone reclaim its slot after a reconnect or
 * reload. It lives in `localStorage`; if storage is blocked (private mode), a
 * per-tab token is used instead.
 */
export function playerToken(storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = globalThis.localStorage): string {
  try {
    const saved = storage?.getItem(KEY);
    if (saved && TOKEN_PATTERN.test(saved)) {
      return saved;
    }
    const token = newToken();
    storage?.setItem(KEY, token);
    return token;
  } catch {
    return newToken();
  }
}
