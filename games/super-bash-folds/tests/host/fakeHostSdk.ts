import type { GameManifest, JsonObject, Phase, PhaseUpdate, SlotInfo } from '@pd/protocol';
import type { HostSdk, HostSdkEvents } from '@pd/sdk';
import manifest from '../../manifest.json';

type Listener = (value: never) => void;

/** A HostSdk that records what the game sends and lets a test emit room events. */
export function fakeHostSdk(options: { connected?: number[]; phase?: Phase } = {}) {
  const slots: SlotInfo[] = [1, 2].map((slot) => ({
    slot,
    label: `P${slot}`,
    color: slot === 1 ? 'red' : 'blue',
    connected: options.connected?.includes(slot) ?? false,
    reserved: options.connected?.includes(slot) ?? false,
  }));
  const phases: PhaseUpdate[] = [];
  const toPlayer: Array<{ slot: number; payload: JsonObject }> = [];
  const listeners = new Map<keyof HostSdkEvents, Set<Listener>>();
  let phase: Phase = options.phase ?? 'attract';

  const sdk: HostSdk = {
    code: 'K7M2Q',
    game: manifest as unknown as GameManifest,
    players: () => slots,
    phase: () => phase,
    reportPhase: (update) => {
      phases.push(update);
      phase = update.phase;
    },
    toPlayer: (slot, payload) => void toPlayer.push({ slot, payload }),
    broadcast: (payload) => {
      for (const { slot } of slots) toPlayer.push({ slot, payload });
    },
    on(event, listener) {
      const set = listeners.get(event) ?? new Set<Listener>();
      listeners.set(event, set);
      set.add(listener as Listener);
      return () => void set.delete(listener as Listener);
    },
  };

  function emit<K extends keyof HostSdkEvents>(event: K, value: HostSdkEvents[K]): void {
    for (const listener of listeners.get(event) ?? []) (listener as (value: HostSdkEvents[K]) => void)(value);
  }

  const setConnected = (slot: number, connected: boolean) => {
    slots[slot - 1]!.connected = connected;
    slots[slot - 1]!.reserved = true;
  };

  let seq = 0;
  return {
    sdk,
    slots,
    phases,
    toPlayer,
    emit,
    join(slot: number) {
      setConnected(slot, true);
      emit('player_joined', { slot, label: `P${slot}`, color: slots[slot - 1]!.color });
    },
    leave(slot: number) {
      setConnected(slot, false);
      emit('player_left', { slot, reason: 'disconnect' });
    },
    /** One input message: the stick and the held buttons. */
    input(slot: number, x: number, y: number, ...held: string[]) {
      const buttons = Object.fromEntries(['attack', 'special', 'jump', 'shield', 'grab'].map((id) => [id, held.includes(id)]));
      emit('input', { slot, seq: ++seq, axes: { 'stick.x': x, 'stick.y': y }, buttons });
    },
    lastStatus: (slot: number) => toPlayer.filter((sent) => sent.slot === slot && 'status' in sent.payload).at(-1)?.payload['status'],
    listenerCount: () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0),
  };
}
