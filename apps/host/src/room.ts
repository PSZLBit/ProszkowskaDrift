import type { HostCommand, Phase, PlayerInfo, SlotInfo } from '@pd/protocol';
import type { RoomToHostMessage } from '@pd/sdk';

/** A slot as the host page shows it; `assigned` is what this page has seen. */
export type HostSlot = SlotInfo & { assigned: boolean };

export type HostRoom = {
  code: string;
  gameId: string;
  phase: Phase;
  roundId: number;
  slots: HostSlot[];
};

export type RoomEvent =
  | ({ type: 'room_state' } & RoomToHostMessage<'room_state'>)
  | ({ type: 'player_joined' } & PlayerInfo)
  | { type: 'player_left'; slot: number; reason: string }
  | { type: 'host_command'; command: HostCommand; slot?: number; roundId?: number }
  | { type: 'phase_reported'; phase: Phase; roundId: number };

/**
 * The host page's view of its room, from Room → Host messages and the phases
 * the game reported (D-61). `room_state` does not say whether a disconnected
 * slot is still reserved, so `assigned` comes from joins and kicks seen here.
 */
export function reduceRoom(room: HostRoom | undefined, event: RoomEvent): HostRoom | undefined {
  if (event.type === 'room_state') {
    const known = room?.code === event.code ? room.slots : [];
    return {
      code: event.code,
      gameId: event.gameId,
      phase: event.phase,
      roundId: event.roundId,
      slots: event.slots.map((slot) => ({
        ...slot,
        assigned: slot.connected || (known.find((old) => old.slot === slot.slot)?.assigned ?? false),
      })),
    };
  }
  if (!room) {
    return undefined;
  }
  switch (event.type) {
    case 'player_joined':
      return updateSlot(room, event.slot, { label: event.label, color: event.color, connected: true, assigned: true });
    case 'player_left':
      return updateSlot(room, event.slot, { connected: false, ...(event.reason === 'kicked' ? { assigned: false } : {}) });
    case 'phase_reported':
      return { ...room, phase: event.phase, roundId: event.roundId > 0 ? event.roundId : room.roundId };
    case 'host_command':
      switch (event.command) {
        case 'start':
          return { ...room, phase: 'playing', roundId: event.roundId ?? room.roundId + 1 };
        case 'pause':
          return { ...room, phase: 'paused' };
        case 'resume':
          return { ...room, phase: 'playing' };
        case 'reset':
          return { ...room, phase: 'ready', roundId: 0 };
        case 'end':
          return { ...room, phase: 'ended', roundId: 0 };
        case 'kick':
          return event.slot === undefined ? room : updateSlot(room, event.slot, { connected: false, assigned: false });
      }
  }
}

function updateSlot(room: HostRoom, slotNumber: number, changes: Partial<HostSlot>): HostRoom {
  return { ...room, slots: room.slots.map((slot) => (slot.slot === slotNumber ? { ...slot, ...changes } : slot)) };
}

export type AvailableCommands = {
  start: boolean;
  pause: boolean;
  resume: boolean;
  reset: boolean;
  end: boolean;
  selectGame: boolean;
};

/** Which round commands the room accepts in each phase (protocol-v2.md, room-core). */
export function availableCommands(phase: Phase): AvailableCommands {
  const betweenRounds = phase === 'attract' || phase === 'ready' || phase === 'results';
  return {
    start: betweenRounds,
    pause: phase === 'playing',
    resume: phase === 'paused',
    reset: phase === 'countdown' || phase === 'playing' || phase === 'paused' || phase === 'results',
    end: phase !== 'ended',
    selectGame: betweenRounds,
  };
}
