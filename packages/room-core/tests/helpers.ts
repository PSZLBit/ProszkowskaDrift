import type { GameManifest, RoomToController, RoomToHost } from '@pd/protocol';
import { Room, type ConnId, type Effect, type RoomOptions } from '../src/index';

export const T0 = 1_000_000;
export const HOST = 'host-1';
export const HOST_HASH = 'host-hash';

export const game: GameManifest = {
  id: 'test-game',
  version: '1.0.0',
  name: 'Test Game',
  minPlayers: 1,
  maxPlayers: 4,
  controller: {
    kind: 'layout',
    layout: {
      orientation: 'landscape',
      controls: [
        { id: 'steer', type: 'axis-x', zone: 'left' },
        { id: 'gas', type: 'button', zone: 'right' },
      ],
    },
  },
};

export const customGame: GameManifest = {
  id: 'custom-game',
  version: '1.0.0',
  name: 'Custom Game',
  minPlayers: 1,
  maxPlayers: 2,
  controller: { kind: 'custom', entry: 'controller.ts', inputSchema: { axes: ['x'], buttons: [] } },
};

export const catalog = new Map([game, customGame].map((manifest) => [manifest.id, manifest]));

export function newRoom(options: Partial<RoomOptions> = {}, manifest: GameManifest = game): Room {
  const room = Room.create({
    code: 'K7M2Q',
    game: manifest,
    hostTokenHash: HOST_HASH,
    now: T0,
    options: { resolveGame: (id) => catalog.get(id), ...options },
  });
  room.hostConnected(HOST, T0);
  room.hostMessage(HOST, { type: 'resume', hostToken: HOST_HASH }, T0);
  return room;
}

export function join(room: Room, conn: ConnId, token: string, now = T0, name?: string): Effect[] {
  room.controllerConnected(conn, now);
  return room.controllerMessage(conn, { type: 'join', playerToken: token, appVersion: '1.0.0', ...(name === undefined ? {} : { name }) }, now);
}

export function command(room: Room, name: 'start' | 'pause' | 'resume' | 'reset' | 'end', now = T0): Effect[] {
  return room.hostMessage(HOST, { type: 'host_command', command: name }, now);
}

export function sentTo(effects: Effect[], conn: ConnId): Array<RoomToHost | RoomToController> {
  return effects.flatMap((effect) => (effect.kind === 'send' && effect.conn === conn ? [effect.message] : []));
}

export function closes(effects: Effect[]): Array<{ conn: ConnId; code: string }> {
  return effects.flatMap((effect) => (effect.kind === 'close' ? [{ conn: effect.conn, code: effect.code }] : []));
}

export function ended(effects: Effect[]): boolean {
  return effects.some((effect) => effect.kind === 'end');
}
