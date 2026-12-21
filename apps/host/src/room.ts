import type { HostCommand, Phase, PlayerInfo, SlotInfo } from '@pd/protocol';
import type { RoomToHostMessage } from '@pd/sdk';

/** A slot as the host page shows it: `reserved` while a player token holds it (D-62). */
export type HostSlot = SlotInfo;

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

/** A reported round id, or the kept one; `ready` and `attract` without one clear it (D-63). */
function reportedRoundId(current: number, phase: Phase, reported: number): number {
  if (reported > 0) return reported;
  return phase === 'ready' || phase === 'attract' ? 0 : current;
}

/**
 * The host page's view of its room, from Room → Host messages and the phases
 * the game reported (D-61). `room_state` carries each slot's reservation
 * (D-62), so a reloaded page still sees the slots of disconnected players.
 */
export function reduceRoom(room: HostRoom | undefined, event: RoomEvent): HostRoom | undefined {
  if (event.type === 'room_state') {
    return {
      code: event.code,
      gameId: event.gameId,
      phase: event.phase,
      roundId: event.roundId,
      slots: event.slots.map((slot) => ({ ...slot })),
    };
  }
  if (!room) {
    return undefined;
  }
  switch (event.type) {
    case 'player_joined':
      return nameSlot(
        updateSlot(room, event.slot, { label: event.label, color: event.color, connected: true, reserved: true }),
        event.slot,
        event.name,
      );
    case 'player_left':
      return event.reason === 'kicked' ? freeSlot(room, event.slot) : updateSlot(room, event.slot, { connected: false });
    case 'phase_reported':
      return { ...room, phase: event.phase, roundId: reportedRoundId(room.roundId, event.phase, event.roundId) };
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
          return event.slot === undefined ? room : freeSlot(room, event.slot);
      }
  }
}

function updateSlot(room: HostRoom, slotNumber: number, changes: Partial<HostSlot>): HostRoom {
  return { ...room, slots: room.slots.map((slot) => (slot.slot === slotNumber ? { ...slot, ...changes } : slot)) };
}

/** Sets or, without a name, removes the slot's player name (D-65). */
function nameSlot(room: HostRoom, slotNumber: number, name: string | undefined): HostRoom {
  return {
    ...room,
    slots: room.slots.map((slot) => {
      if (slot.slot !== slotNumber) {
        return slot;
      }
      const { name: _previous, ...unnamed } = slot;
      return name === undefined ? unnamed : { ...unnamed, name };
    }),
  };
}

function freeSlot(room: HostRoom, slotNumber: number): HostRoom {
  return nameSlot(updateSlot(room, slotNumber, { connected: false, reserved: false }), slotNumber, undefined);
}

export type AvailableCommands = {
  start: boolean;
  pause: boolean;
  resume: boolean;
  reset: boolean;
  end: boolean;
  selectGame: boolean;
};

/** Which round commands the room accepts in each phase (protocol.md, room-core). */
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
