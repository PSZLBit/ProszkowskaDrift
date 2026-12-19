import type { GameManifest, InputValues, JsonObject, Phase, PhaseUpdate, SlotInfo } from '@pd/protocol';
import type { RoomToHostMessage } from './hostConnection';

/** What the controller shell gives a custom controller module (D-51, D-60). */
export type ControllerSdk = {
  readonly slot: number;
  readonly label: string;
  readonly color: string;
  /** The current round phase; input is only forwarded while `playing`. */
  readonly phase: Phase;
  /** Input for the game's `inputSchema`; scheduled like layout input (30 Hz, 4 Hz keepalive). */
  sendInput(values: InputValues): void;
  /** A custom payload of at most 1024 bytes, forwarded to the host while playing. */
  sendCustom(payload: JsonObject): void;
  vibrate(pattern: number | number[]): void;
  on(event: 'phase', listener: (phase: Phase) => void): () => void;
  on(event: 'feedback', listener: (payload: JsonObject) => void): () => void;
};

/** A custom controller: the default export of the manifest's `entry`. */
export type ControllerModule = {
  mount(element: HTMLElement, sdk: ControllerSdk): void;
  unmount(): void;
};

/** Room events a game screen can listen to (protocol v2, Room → Host). */
export type HostSdkEvents = {
  /**
   * The room's full state, sent again after the host page reconnects. Messages
   * the game sent while disconnected were dropped, so a game reconciles here.
   */
  room_state: RoomToHostMessage<'room_state'>;
  input: RoomToHostMessage<'input'>;
  custom: RoomToHostMessage<'custom'>;
  player_joined: RoomToHostMessage<'player_joined'>;
  player_left: RoomToHostMessage<'player_left'>;
  /** Accepted round commands (start, pause, resume, reset, kick, end) from the host shell. */
  host_command: RoomToHostMessage<'host_command'>;
};

/**
 * What the host page gives a game's screen module (D-51, D-61). The shell owns
 * the room: sign-in, lobby, kick, and the round commands. The game owns the
 * simulation and reports its phase back.
 */
export type HostSdk = {
  readonly code: string;
  readonly game: GameManifest;
  /** The room's slots, with their connection state. */
  players(): readonly SlotInfo[];
  /** The room's phase as the host page last saw it, e.g. a round still running after a reload. */
  phase(): Phase;
  /** The game reports its phase; the room forwards it to controllers. */
  reportPhase(update: PhaseUpdate): void;
  /** Feedback for one player's controller. */
  toPlayer(slot: number, payload: JsonObject): void;
  /** Feedback for every controller. */
  broadcast(payload: JsonObject): void;
  on<K extends keyof HostSdkEvents>(event: K, listener: (value: HostSdkEvents[K]) => void): () => void;
};

/** A game's screen module: the default export of the manifest's `screen` entry (D-61). */
export type GameModule = {
  mount(element: HTMLElement, sdk: HostSdk): void;
  unmount(): void;
};
