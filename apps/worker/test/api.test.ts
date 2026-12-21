import { SELF, env, runInDurableObject } from 'cloudflare:test';
import { ROOM_CODE_ALPHABET, isRoomCode } from '@pd/protocol';
import { describe, expect, it } from 'vitest';
import { GAMES, resolveGame } from '../src/catalog';
import { createRoom } from '../src/index';
import type { RoomObject } from '../src/roomObject';
import { ORIGIN, seedSession } from './helpers';

function post(body: unknown, cookie?: string): Request {
  return new Request(`${ORIGIN}/api/rooms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, ...(cookie ? { Cookie: cookie } : {}) },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('game catalog', () => {
  it('validates the manifests of both games', () => {
    expect([...GAMES.keys()]).toEqual(['proszkowska-drift', 'super-bash-folds', 'army-rush']);
    expect(resolveGame('super-bash-folds')).toMatchObject({ maxPlayers: 2, controller: { kind: 'custom' } });
    expect(resolveGame('proszkowska-drift')).toMatchObject({ maxPlayers: 4, controller: { kind: 'layout' } });
    expect(resolveGame('nope')).toBeUndefined();
  });
});

describe('POST /api/rooms', () => {
  it('refuses a request without a gamemaster session', async () => {
    const response = await SELF.fetch(post({ gameId: 'proszkowska-drift' }));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'auth_required' });
  });

  it('refuses an expired session', async () => {
    const { cookie } = await seedSession({ expiresAt: Date.now() - 1 });
    expect((await SELF.fetch(post({ gameId: 'proszkowska-drift' }, cookie))).status).toBe(401);
  });

  it('creates a room with a code and a host token', async () => {
    const { cookie } = await seedSession();
    const response = await SELF.fetch(post({ gameId: 'proszkowska-drift' }, cookie));
    expect(response.status).toBe(201);
    const body = await response.json<{ code: string; hostToken: string }>();
    expect(isRoomCode(body.code)).toBe(true);
    expect(body.hostToken).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const stub = env.ROOMS.get(env.ROOMS.idFromName(body.code));
    const snapshot = await runInDurableObject(stub, (_instance: RoomObject, state) => state.storage.get('room'));
    expect(snapshot).toMatchObject({ code: body.code, phase: 'attract' });
    expect(JSON.stringify(snapshot)).not.toContain(body.hostToken);
  });

  it('rejects a malformed body and an unknown game', async () => {
    const { cookie } = await seedSession();
    expect((await SELF.fetch(post('not json', cookie))).status).toBe(400);
    expect((await SELF.fetch(post({ game: 'x' }, cookie))).status).toBe(400);
    const unknown = await SELF.fetch(post({ gameId: 'nope' }, cookie));
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toEqual({ error: 'game_not_found' });
  });

  it('rate-limits room creation per account', async () => {
    const { cookie } = await seedSession();
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      statuses.push((await SELF.fetch(post({ gameId: 'proszkowska-drift' }, cookie))).status);
    }
    expect(statuses.slice(0, 10).every((status) => status === 201)).toBe(true);
    expect(statuses[10]).toBe(429);
  });

  it('retries with a new code when the code is taken', async () => {
    const { cookie } = await seedSession();
    let calls = 0;
    // First code: AAAAA (5 × index 0); afterwards BBBBB (index 1).
    const indexes = () => (calls++ < 5 ? 0 : 1);
    const first = await createRoom(post({ gameId: 'proszkowska-drift' }, cookie), env, () => 0);
    expect(await first.json()).toMatchObject({ code: 'AAAAA' });
    const second = await createRoom(post({ gameId: 'proszkowska-drift' }, cookie), env, indexes);
    expect(await second.json()).toMatchObject({ code: `${ROOM_CODE_ALPHABET[1]!.repeat(5)}` });
  });

  it('only accepts POST', async () => {
    expect((await SELF.fetch(`${ORIGIN}/api/rooms`)).status).toBe(405);
  });
});
