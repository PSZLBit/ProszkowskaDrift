import type { GameManifest, JsonObject, Phase, PhaseUpdate, SlotInfo } from '@pd/protocol';
import type { HostSdk, HostSdkEvents } from '@pd/sdk';
import manifest from '../../manifest.json';

type Listener = (value: never) => void;

/** A HostSdk that records what the game sends and lets a test emit room events. */
export function fakeHostSdk(options: { slots?: SlotInfo[]; phase?: Phase } = {}) {
  const slots: SlotInfo[] = options.slots ?? [];
  const phases: PhaseUpdate[] = [];
  const toPlayer: Array<{ slot: number; payload: JsonObject }> = [];
  const broadcasts: JsonObject[] = [];
  const listeners = new Map<keyof HostSdkEvents, Set<Listener>>();
  let phase: Phase = options.phase ?? 'attract';
  // While offline, sends are dropped, as by a disconnected HostConnection.
  let online = true;

  const sdk: HostSdk = {
    code: 'K7M2Q',
    game: manifest as unknown as GameManifest,
    players: () => slots,
    phase: () => phase,
    reportPhase: (update) => {
      if (!online) return;
      phases.push(update);
      phase = update.phase;
    },
    toPlayer: (slot, payload) => {
      if (online) toPlayer.push({ slot, payload });
    },
    broadcast: (payload) => {
      if (online) broadcasts.push(payload);
    },
    on(event, listener) {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      const entry = listener as Listener;
      set.add(entry);
      return () => {
        set.delete(entry);
      };
    },
  };

  function emit<K extends keyof HostSdkEvents>(event: K, value: HostSdkEvents[K]): void {
    for (const listener of listeners.get(event) ?? []) {
      (listener as (value: HostSdkEvents[K]) => void)(value);
    }
  }

  function join(slot: number): void {
    const info = { slot, label: `P${slot}`, color: '#fff', connected: true, reserved: true };
    const index = slots.findIndex((entry) => entry.slot === slot);
    if (index >= 0) slots[index] = info;
    else slots.push(info);
    emit('player_joined', { slot, label: info.label, color: info.color });
  }

  function leave(slot: number): void {
    const entry = slots.find((candidate) => candidate.slot === slot);
    if (entry) entry.connected = false;
    emit('player_left', { slot, reason: 'disconnected' });
  }

  /** Goes offline; `reconnect` comes back with the room's state, as the room sends it. */
  function disconnect(): void {
    online = false;
  }

  function reconnect(state: { phase: Phase; roundId: number }): void {
    online = true;
    phase = state.phase;
    emit('room_state', { code: 'K7M2Q', gameId: 'proszkowska-drift', phase: state.phase, roundId: state.roundId, slots: [...slots] });
  }

  const listenerCount = () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0);

  return { sdk, phases, toPlayer, broadcasts, emit, join, leave, disconnect, reconnect, listenerCount };
}
