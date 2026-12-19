import type { GameManifest, Phase, PhaseUpdate, SlotInfo } from '@pd/protocol';
import type { HostConnection, HostSdk, HostSdkEvents } from '@pd/sdk';

export type HostSdkOptions = {
  code: string;
  game: GameManifest;
  connection: HostConnection;
  players: () => readonly SlotInfo[];
  phase: () => Phase;
  /** The shell's own view follows the phases the game reports. */
  phaseReported: (update: PhaseUpdate) => void;
};

/** The `HostSdk` a screen module gets; `dispose` drops its listeners on unmount. */
export function createHostSdk(options: HostSdkOptions): { sdk: HostSdk; dispose: () => void } {
  const { connection } = options;
  const unsubscribers = new Set<() => void>();
  const sdk: HostSdk = {
    code: options.code,
    game: options.game,
    players: options.players,
    phase: options.phase,
    reportPhase(update) {
      if (connection.phase(update)) {
        options.phaseReported(update);
      }
    },
    toPlayer(slot, payload) {
      connection.toPlayer(slot, payload);
    },
    broadcast(payload) {
      connection.broadcast(payload);
    },
    on<K extends keyof HostSdkEvents>(event: K, listener: (value: HostSdkEvents[K]) => void) {
      const off = connection.on(event, listener as never);
      unsubscribers.add(off);
      return () => {
        off();
        unsubscribers.delete(off);
      };
    },
  };
  return {
    sdk,
    dispose: () => {
      for (const off of unsubscribers) {
        off();
      }
      unsubscribers.clear();
    },
  };
}
