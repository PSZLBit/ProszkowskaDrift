import type { GameManifest, JsonObject, Phase, PhaseUpdate, SlotInfo } from '@pd/protocol';
import type { HostSdk, HostSdkEvents } from '@pd/sdk';
import manifest from '../../manifest.json';

type Listeners = { [K in keyof HostSdkEvents]?: Set<(value: HostSdkEvents[K]) => void> };

/** A HostSdk that records what the game sends and lets a test emit room events. */
export function fakeHostSdk(options: { slots?: SlotInfo[]; phase?: Phase } = {}) {
  const slots: SlotInfo[] = options.slots ?? [];
  const phases: PhaseUpdate[] = [];
  const toPlayer: Array<{ slot: number; payload: JsonObject }> = [];
  const broadcasts: JsonObject[] = [];
  const listeners: Listeners = {};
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
    toPlayer: (slot, payload) => toPlayer.push({ slot, payload }),
    broadcast: (payload) => broadcasts.push(payload),
    on(event, listener) {
      const set = (listeners[event] ??= new Set()) as Set<typeof listener>;
      set.add(listener);
      return () => set.delete(listener);
    },
  };

  function emit<K extends keyof HostSdkEvents>(event: K, value: HostSdkEvents[K]): void {
    for (const listener of (listeners[event] ?? []) as Set<(value: HostSdkEvents[K]) => void>) {
      listener(value);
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

  const listenerCount = () => Object.values(listeners).reduce((sum, set) => sum + (set?.size ?? 0), 0);

  return { sdk, phases, toPlayer, broadcasts, emit, join, leave, listenerCount };
}
