import type { InputValues, JsonObject, Phase } from '@pd/protocol';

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

/** A game's screen module for the host page; defined in H5. */
export type GameModule = {
  mount(element: HTMLElement, sdk: unknown): void;
  unmount(): void;
};
