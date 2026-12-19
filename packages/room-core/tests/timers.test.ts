import { describe, expect, it } from 'vitest';
import { Room, ROOM_DEFAULTS } from '../src/index';
import { HOST, HOST_HASH, T0, closes, command, ended, game, join, newRoom, sentTo } from './helpers';

const SECOND = 1000;
const MINUTE = 60 * SECOND;

// TestTickTimesOutIdleControllers is dropped: in protocol v2 ping/pong is
// answered by the Durable Object auto-response and never reaches the room, so
// disconnects come from socket close events (D-56).

describe('all-disconnected pause (TestTickPausesRoundAfterAllDisconnected)', () => {
  it('pauses after the grace, restarts the grace on a new phase, and stops on reconnect', () => {
    const room = newRoom();
    join(room, 'a', 'token-pause');
    command(room, 'start');
    room.hostMessage(HOST, { type: 'phase', phase: 'countdown', roundId: 1 }, T0);
    room.disconnected('a', T0);
    expect(room.nextDeadline()).toBe(T0 + 10 * SECOND);

    expect(room.tick(T0 + 9 * SECOND)).toEqual([]);
    const effects = room.tick(T0 + 11 * SECOND);
    expect(sentTo(effects, HOST)).toEqual([{ type: 'host_command', command: 'pause' }]);
    expect(room.phase).toBe('paused');

    let now = T0 + 11 * SECOND;
    room.hostMessage(HOST, { type: 'phase', phase: 'playing', roundId: 1 }, now);
    now += 4 * SECOND;
    expect(room.tick(now)).toEqual([]);
    expect(room.phase).toBe('playing');

    expect(sentTo(join(room, 'b', 'token-pause', now), 'b')).toMatchObject([{ type: 'welcome', slot: 1 }]);
    now += 11 * SECOND;
    expect(room.tick(now)).toEqual([]);
    expect(room.phase).toBe('playing');
  });
});

describe('host grace', () => {
  it('ends the room with host_gone 60 s after the host left while controllers are connected', () => {
    const room = newRoom();
    join(room, 'a', 'token-a');
    room.disconnected(HOST, T0);
    expect(room.nextDeadline()).toBe(T0 + ROOM_DEFAULTS.hostGraceMs);
    expect(room.tick(T0 + 59 * SECOND)).toEqual([]);

    const effects = room.tick(T0 + 60 * SECOND);
    expect(closes(effects)).toEqual([{ conn: 'a', code: 'host_gone' }]);
    expect(ended(effects)).toBe(true);
    expect(room.isEnded).toBe(true);
  });

  it('is cancelled when the host resumes', () => {
    const room = newRoom();
    join(room, 'a', 'token-a');
    room.disconnected(HOST, T0);
    room.hostConnected('h2', T0 + 30 * SECOND);
    room.hostMessage('h2', { type: 'resume', hostToken: HOST_HASH }, T0 + 30 * SECOND);
    expect(room.tick(T0 + 2 * MINUTE)).toEqual([]);
  });
});

describe('empty and idle rooms', () => {
  it('ends an empty room after 5 minutes, not after the host grace', () => {
    const room = newRoom();
    room.disconnected(HOST, T0);
    expect(room.tick(T0 + 4 * MINUTE)).toEqual([]);
    expect(ended(room.tick(T0 + 5 * MINUTE))).toBe(true);
  });

  it('switches from the host grace to the empty timer when the last controller leaves', () => {
    const room = newRoom();
    join(room, 'a', 'token-a');
    room.disconnected(HOST, T0);
    room.disconnected('a', T0 + 10 * SECOND);
    expect(room.nextDeadline()).toBe(T0 + 10 * SECOND + ROOM_DEFAULTS.emptyRoomMs);
  });

  it('counts a created room whose host never connects as empty', () => {
    const room = Room.create({ code: 'K7M2Q', game, hostTokenHash: HOST_HASH, now: T0 });
    expect(room.nextDeadline()).toBe(T0 + ROOM_DEFAULTS.emptyRoomMs);
  });

  it('ends a room after 2 hours without a round start', () => {
    const room = newRoom();
    join(room, 'a', 'token-a');
    expect(room.nextDeadline()).toBe(T0 + ROOM_DEFAULTS.idleRoomMs);
    command(room, 'start', T0 + 60 * MINUTE);
    expect(room.tick(T0 + 120 * MINUTE)).toEqual([]);
    expect(ended(room.tick(T0 + 180 * MINUTE))).toBe(true);
  });
});

describe('snapshot and restore', () => {
  it('survives a JSON round trip with the same behavior', () => {
    const room = newRoom();
    join(room, 'a', 'token-a');
    join(room, 'b', 'token-b');
    join(room, 'c', 'token-c');
    room.hostMessage(HOST, { type: 'host_command', command: 'kick', slot: 3 }, T0);
    command(room, 'start');
    room.disconnected('b', T0);

    const snapshot = JSON.parse(JSON.stringify(room.snapshot()));
    const restored = Room.restore(snapshot, { connections: [{ conn: 'pending', role: 'controller' }] });

    expect(restored.snapshot()).toEqual(room.snapshot());
    expect(restored.phase).toBe('playing');
    expect(restored.roundId).toBe(1);
    expect(restored.slots().map((slot) => slot.connected)).toEqual([true, false, false, false]);
    expect(closes(join(restored, 'c2', 'token-c'))).toEqual([{ conn: 'c2', code: 'kicked' }]);
    expect(sentTo(join(restored, 'b2', 'token-b'), 'b2')).toMatchObject([{ type: 'welcome', slot: 2 }]);
    expect(
      sentTo(restored.controllerMessage('a', { type: 'input', seq: 1, axes: { steer: 1 }, buttons: {} }, T0), HOST),
    ).toHaveLength(1);
  });

  it('marks the room dirty on persistent changes only', () => {
    const room = newRoom();
    room.takeDirty();
    join(room, 'a', 'token-a');
    expect(room.takeDirty()).toBe(true);
    command(room, 'start');
    expect(room.takeDirty()).toBe(true);
    room.controllerMessage('a', { type: 'input', seq: 1, axes: {}, buttons: {} }, T0);
    room.hostMessage(HOST, { type: 'broadcast', payload: {} }, T0);
    expect(room.takeDirty()).toBe(false);
  });
});
