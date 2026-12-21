import { describe, expect, it } from 'vitest';
import { Room } from '../src/index';
import { HOST, HOST_HASH, T0, command, join, newRoom, sentTo } from './helpers';

/** The names the host sees in a fresh `room_state`, by slot. */
function hostNames(room: Room): Array<string | undefined> {
  const [state] = sentTo(room.hostMessage(HOST, { type: 'resume', hostToken: HOST_HASH }, T0), HOST);
  return state?.type === 'room_state' ? state.slots.map((slot) => slot.name) : [];
}

describe('player names (D-65)', () => {
  it('sends the name to the host and to its own player only', () => {
    const room = newRoom();
    join(room, 'b', 'token-b');
    const effects = join(room, 'a', 'token-a', T0, 'Ana');
    expect(sentTo(effects, 'a')).toMatchObject([{ type: 'welcome', slot: 2, label: 'P2', name: 'Ana' }]);
    expect(sentTo(effects, HOST)).toEqual([{ type: 'player_joined', slot: 2, label: 'P2', color: 'blue', name: 'Ana' }]);
    expect(sentTo(effects, 'b')).toEqual([]);
    expect(hostNames(room)).toEqual([undefined, 'Ana', undefined, undefined]);
  });

  it('allows the same name twice', () => {
    const room = newRoom();
    join(room, 'a', 'token-a', T0, 'Ana');
    join(room, 'b', 'token-b', T0, 'Ana');
    expect(hostNames(room).slice(0, 2)).toEqual(['Ana', 'Ana']);
  });

  it('keeps the name across a disconnect and a leave, and replaces it with a new one', () => {
    const room = newRoom();
    join(room, 'a', 'token-a', T0, 'Ana');
    room.disconnected('a', T0);
    expect(hostNames(room)[0]).toBe('Ana');
    expect(sentTo(join(room, 'a2', 'token-a'), 'a2')).toMatchObject([{ name: 'Ana' }]);
    room.controllerMessage('a2', { type: 'leave' }, T0);
    expect(sentTo(join(room, 'a3', 'token-a', T0, 'Ola'), HOST)).toMatchObject([{ type: 'player_joined', name: 'Ola' }]);
    expect(hostNames(room)[0]).toBe('Ola');
  });

  it('removes the name on a kick, so the next player in the slot has none', () => {
    const room = newRoom();
    join(room, 'a', 'token-a', T0, 'Ana');
    room.hostMessage(HOST, { type: 'host_command', command: 'kick', slot: 1 }, T0);
    expect(JSON.stringify(room.snapshot())).not.toContain('Ana');
    expect(sentTo(join(room, 'b', 'token-b'), HOST)).toEqual([{ type: 'player_joined', slot: 1, label: 'P1', color: 'red' }]);
  });

  it('survives a restore from the snapshot and is removed when the room ends', () => {
    const room = newRoom();
    join(room, 'a', 'token-a', T0, 'Ana');
    const restored = Room.restore(room.snapshot());
    expect(hostNames(restored)[0]).toBe('Ana');
    command(restored, 'end');
    expect(JSON.stringify(restored.snapshot())).not.toContain('Ana');
  });
});
