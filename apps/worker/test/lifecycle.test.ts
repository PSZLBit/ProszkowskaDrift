import { env, evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import type { RoomSnapshot } from '@pd/room-core';
import { describe, expect, it } from 'vitest';
import type { RoomObject } from '../src/roomObject';
import { createRoomViaApi, openClient, seedSession } from './helpers';

const PLAYER_TOKEN = 'player-token-0123456789';
const EMPTY_ROOM_MS = 5 * 60_000;

function stubFor(code: string) {
  return env.ROOMS.get(env.ROOMS.idFromName(code));
}

async function stored(code: string): Promise<{ snapshot: RoomSnapshot | undefined; alarm: number | null; keys: number }> {
  return runInDurableObject(stubFor(code), async (_instance: RoomObject, state) => ({
    snapshot: await state.storage.get<RoomSnapshot>('room'),
    alarm: await state.storage.getAlarm(),
    keys: (await state.storage.list()).size,
  }));
}

describe('alarms', () => {
  it('schedules the alarm at the next room deadline', async () => {
    const { cookie } = await seedSession();
    const { code } = await createRoomViaApi(cookie);
    const { snapshot, alarm } = await stored(code);
    expect(snapshot?.emptySince).toBeTypeOf('number');
    expect(alarm).toBe((snapshot?.emptySince ?? 0) + EMPTY_ROOM_MS);
  });

  it('ends an expired room from the alarm and deletes all state', async () => {
    const { cookie } = await seedSession();
    const { code } = await createRoomViaApi(cookie);
    const stub = stubFor(code);
    await runInDurableObject(stub, async (_instance: RoomObject, state) => {
      const snapshot = await state.storage.get<RoomSnapshot>('room');
      await state.storage.put('room', { ...snapshot, emptySince: Date.now() - EMPTY_ROOM_MS - 1 });
    });
    await evictDurableObject(stub);

    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(await stored(code)).toEqual({ snapshot: undefined, alarm: null, keys: 0 });
    const phone = await openClient(`/ws/play/${code}`);
    expect(await phone.waitClosed()).toMatchObject({ code: 4000, reason: 'room_not_found' });
  });
});

describe('room end', () => {
  it('tells the players, closes every socket, and deletes all state on host end', async () => {
    const { cookie } = await seedSession();
    const { code, hostToken } = await createRoomViaApi(cookie);
    const host = await openClient(`/ws/host/${code}`, cookie);
    host.send('resume', { hostToken });
    await host.next('room_state');
    const phone = await openClient(`/ws/play/${code}`);
    phone.send('join', { playerToken: PLAYER_TOKEN, appVersion: '0.1.0' });
    await phone.next('welcome');

    host.send('host_command', { command: 'end' });
    expect((await host.next('host_command')).data).toEqual({ command: 'end' });
    expect((await phone.next('phase')).data).toEqual({ phase: 'ended', roundId: 0 });
    expect(await phone.waitClosed()).toMatchObject({ code: 1000, reason: 'room_ended' });
    expect(await host.waitClosed()).toMatchObject({ code: 1000, reason: 'room_ended' });

    // A phone that reloads after the end learns that the room is gone (D-60).
    const late = await openClient(`/ws/play/${code}`);
    expect(await late.waitClosed()).toMatchObject({ code: 4000, reason: 'room_not_found' });
    expect(await stored(code)).toEqual({ snapshot: undefined, alarm: null, keys: 0 });
  });
});

describe('hibernation', () => {
  it('restores the room and its sockets after the object is evicted', async () => {
    const { cookie } = await seedSession();
    const { code, hostToken } = await createRoomViaApi(cookie);
    const host = await openClient(`/ws/host/${code}`, cookie);
    host.send('resume', { hostToken });
    await host.next('room_state');
    const phone = await openClient(`/ws/play/${code}`);
    phone.send('join', { playerToken: PLAYER_TOKEN, appVersion: '0.1.0' });
    await phone.next('welcome');
    host.send('host_command', { command: 'start' });
    await host.next('host_command');

    await evictDurableObject(stubFor(code));

    phone.send('input', { axes: {}, buttons: { left: true } }, 1);
    expect((await host.next('input')).data).toEqual({ slot: 1, seq: 1, axes: {}, buttons: { left: true } });
    phone.ws.send('ping');
    expect((await phone.next('pong')).type).toBe('pong');
    expect((await stored(code)).snapshot).toMatchObject({ phase: 'playing', roundId: 1 });
  });
});
