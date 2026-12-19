import {
  encodeControllerInput,
  encodeMessage,
  isFatalError,
  parseFrame,
  parseRoomToController,
  type ErrorCode,
  type InputValues,
  type JsonObject,
  type RoomToController,
} from '@pd/protocol';
import { Backoff } from './backoff';

/** The part of the browser WebSocket the connection uses, so tests can fake it. */
export type SocketLike = {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number; reason: string }) => void) | null;
  onerror: (() => void) | null;
};

export type ConnectionStatus =
  | { kind: 'connecting'; attempt: number; unreachable: boolean }
  | { kind: 'joined' }
  | { kind: 'stopped'; reason: ErrorCode | 'room_ended' | 'left' };

type Message<T extends RoomToController['type']> = Omit<Extract<RoomToController, { type: T }>, 'type'>;

type Events = {
  status: ConnectionStatus;
  welcome: Message<'welcome'>;
  game_changed: Message<'game_changed'>;
  phase: Message<'phase'>;
  feedback: Message<'feedback'>;
  error: Message<'error'>;
};

export type ControllerConnectionOptions = {
  url: string;
  playerToken: string;
  appVersion: string;
  createSocket?: (url: string) => SocketLike;
  random?: () => number;
};

const OPEN = 1;
const PING_INTERVAL_MS = 25_000;
const PONG_TIMEOUT_MS = 10_000;
/** Sockets that never open in a row before the room is reported unreachable. */
const UNREACHABLE_AFTER = 3;

/** `wss://<host>/ws/play/<code>` from the page origin. */
export function controllerSocketUrl(origin: string, code: string): string {
  const url = new URL(`/ws/play/${code}`, origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.href;
}

/**
 * One reconnecting controller socket (protocol v2, D-60). It joins on every
 * open, retries with capped backoff, stops on fatal errors and room end, and
 * keeps the socket alive with `ping` text frames that the Durable Object
 * answers through its auto-response.
 */
export class ControllerConnection {
  private socket: SocketLike | undefined;
  private readonly backoff: Backoff;
  private readonly listeners = new Map<keyof Events, Set<(value: never) => void>>();
  private attempt = 0;
  private neverOpened = 0;
  private opened = false;
  private joined = false;
  private seq = 0;
  private fatal: ErrorCode | undefined;
  private stopped = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private pingTimer: ReturnType<typeof setTimeout> | undefined;
  private pongTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly options: ControllerConnectionOptions) {
    this.backoff = new Backoff(options.random ? { random: options.random } : {});
  }

  on<K extends keyof Events>(type: K, listener: (value: Events[K]) => void): () => void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener as (value: never) => void);
    this.listeners.set(type, set);
    return () => set.delete(listener as (value: never) => void);
  }

  get isJoined(): boolean {
    return this.joined;
  }

  start(): void {
    this.stopped = false;
    this.open();
  }

  /** Sends input with the next sequence number; false when not joined. */
  sendInput(values: InputValues): boolean {
    if (!this.canSend()) {
      return false;
    }
    this.seq += 1;
    this.socket!.send(encodeControllerInput(values, this.seq));
    return true;
  }

  sendCustom(payload: JsonObject): boolean {
    if (!this.canSend()) {
      return false;
    }
    this.socket!.send(encodeMessage({ type: 'custom', payload }));
    return true;
  }

  /** Clean leave: the slot stays reserved for this token; no reconnect. */
  leave(): void {
    if (this.canSend()) {
      this.socket!.send(encodeMessage({ type: 'leave' }));
    }
    this.stop('left');
    this.socket?.close(1000, 'leave');
  }

  /** Stops without telling the room (page teardown). */
  dispose(): void {
    this.stopped = true;
    this.clearTimers();
    this.detach();
    this.socket?.close(1000, 'dispose');
  }

  private canSend(): boolean {
    return this.joined && this.socket?.readyState === OPEN;
  }

  private emit<K extends keyof Events>(type: K, value: Events[K]): void {
    for (const listener of this.listeners.get(type) ?? []) {
      (listener as (value: Events[K]) => void)(value);
    }
  }

  private open(): void {
    this.attempt += 1;
    this.opened = false;
    this.joined = false;
    this.fatal = undefined;
    this.emit('status', { kind: 'connecting', attempt: this.attempt, unreachable: this.neverOpened >= UNREACHABLE_AFTER });
    const socket = (this.options.createSocket ?? ((url) => new WebSocket(url) as unknown as SocketLike))(this.options.url);
    this.socket = socket;
    socket.onopen = () => this.handleOpen();
    socket.onmessage = (event) => this.handleMessage(event.data);
    socket.onclose = (event) => this.handleClose(event.code, event.reason);
    socket.onerror = () => {};
  }

  private handleOpen(): void {
    this.opened = true;
    this.neverOpened = 0;
    this.seq = 0;
    this.socket?.send(
      encodeMessage({ type: 'join', playerToken: this.options.playerToken, appVersion: this.options.appVersion }),
    );
    this.schedulePing();
  }

  private handleMessage(data: unknown): void {
    if (typeof data !== 'string') {
      return;
    }
    if (data === 'pong') {
      clearTimeout(this.pongTimer);
      this.pongTimer = undefined;
      return;
    }
    const frame = parseFrame(data);
    const parsed = frame.ok ? parseRoomToController(frame.value) : frame;
    if (!parsed.ok) {
      return;
    }
    const { type, ...message } = parsed.value;
    switch (type) {
      case 'welcome':
        this.joined = true;
        this.attempt = 0;
        this.backoff.reset();
        this.emit('status', { kind: 'joined' });
        this.emit('welcome', message as Events['welcome']);
        break;
      case 'error': {
        const error = message as Events['error'];
        if (isFatalError(error.code)) {
          this.fatal = error.code;
        }
        this.emit('error', error);
        break;
      }
      default:
        this.emit(type, message as never);
    }
  }

  private handleClose(code: number, reason: string): void {
    this.clearTimers();
    this.detach();
    this.joined = false;
    if (this.stopped) {
      return;
    }
    if (code === 1000 && reason === 'room_ended') {
      this.stop('room_ended');
      return;
    }
    const fatal = this.fatal ?? (code === 4000 && isFatalError(reason) ? (reason as ErrorCode) : undefined);
    if (fatal) {
      this.stop(fatal);
      return;
    }
    if (!this.opened) {
      this.neverOpened += 1;
    }
    this.reconnectTimer = setTimeout(() => this.open(), this.backoff.next());
  }

  private stop(reason: Extract<ConnectionStatus, { kind: 'stopped' }>['reason']): void {
    this.stopped = true;
    this.joined = false;
    this.clearTimers();
    this.emit('status', { kind: 'stopped', reason });
  }

  private schedulePing(): void {
    this.pingTimer = setTimeout(() => {
      if (this.socket?.readyState !== OPEN) {
        return;
      }
      this.socket.send('ping');
      this.pongTimer = setTimeout(() => {
        // No pong: the link is dead even if the browser has not noticed yet.
        const socket = this.socket;
        this.handleClose(4001, 'ping_timeout');
        socket?.close(4001, 'ping_timeout');
      }, PONG_TIMEOUT_MS);
      this.schedulePing();
    }, PING_INTERVAL_MS);
  }

  private detach(): void {
    if (this.socket) {
      this.socket.onopen = null;
      this.socket.onmessage = null;
      this.socket.onclose = null;
    }
  }

  private clearTimers(): void {
    clearTimeout(this.reconnectTimer);
    clearTimeout(this.pingTimer);
    clearTimeout(this.pongTimer);
    this.reconnectTimer = undefined;
    this.pingTimer = undefined;
    this.pongTimer = undefined;
  }
}
