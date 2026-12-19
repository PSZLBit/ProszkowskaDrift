import { TOKEN_PATTERN, isRoomCode } from '@pd/protocol';

/**
 * The host's room for a reload of the same tab (D-61). `sessionStorage` keeps
 * it per tab, so a second host tab starts its own room instead of fighting for
 * this one with `token_in_use`.
 */
export type StoredRoom = { code: string; hostToken: string };

const KEY = 'pd.host.room';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function loadRoom(storage: Store): StoredRoom | undefined {
  try {
    const value = JSON.parse(storage.getItem(KEY) ?? 'null') as Partial<StoredRoom> | null;
    if (
      value &&
      typeof value.code === 'string' &&
      isRoomCode(value.code) &&
      typeof value.hostToken === 'string' &&
      TOKEN_PATTERN.test(value.hostToken)
    ) {
      return { code: value.code, hostToken: value.hostToken };
    }
  } catch {
    // A broken entry is the same as none.
  }
  return undefined;
}

export function saveRoom(storage: Store, room: StoredRoom): void {
  storage.setItem(KEY, JSON.stringify(room));
}

export function clearRoom(storage: Store): void {
  storage.removeItem(KEY);
}
