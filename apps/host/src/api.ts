/** The Worker's gamemaster API, as the host page uses it (protocol-v2.md, D-58). */
export type CreateRoomResult = { ok: true; code: string; hostToken: string } | { ok: false; status: number; error: string };

export type HostApi = {
  /** The signed-in gamemaster, or undefined when signed out. Throws when the server is unreachable. */
  me(): Promise<{ email: string } | undefined>;
  logout(): Promise<void>;
  /** True when the account is gone (or the session already was). */
  deleteAccount(): Promise<boolean>;
  createRoom(gameId: string): Promise<CreateRoomResult>;
};

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/** Same-origin requests: the browser adds the session cookie and the `Origin` header the Worker checks. */
export function httpApi(fetchFn: Fetch): HostApi {
  return {
    async me() {
      const response = await fetchFn('/api/me');
      if (response.status === 401) {
        return undefined;
      }
      if (!response.ok) {
        throw new Error(`api/me ${response.status}`);
      }
      const body = (await response.json()) as { email?: unknown };
      return { email: typeof body.email === 'string' ? body.email : '' };
    },
    async logout() {
      await fetchFn('/auth/logout', { method: 'POST' });
    },
    async deleteAccount() {
      const response = await fetchFn('/api/account', { method: 'DELETE' });
      return response.status === 204 || response.status === 401;
    },
    async createRoom(gameId) {
      let response: Response;
      try {
        response = await fetchFn('/api/rooms', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ gameId }),
        });
      } catch {
        return { ok: false, status: 0, error: 'unreachable' };
      }
      const body = (await response.json().catch(() => ({}))) as { code?: unknown; hostToken?: unknown; error?: unknown };
      if (response.status === 201 && typeof body.code === 'string' && typeof body.hostToken === 'string') {
        return { ok: true, code: body.code, hostToken: body.hostToken };
      }
      return { ok: false, status: response.status, error: typeof body.error === 'string' ? body.error : 'internal_error' };
    },
  };
}
