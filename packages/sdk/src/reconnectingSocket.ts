import { isFatalError, type ErrorCode } from '@pd/protocol';
import { Backoff } from './backoff';

/** The part of the browser WebSocket the connections use, so tests can fake it. */
export type SocketLike = {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number; reason: string }) => void) | null;
  onerror: (() => void) | null;
};

export type StopReason = ErrorCode | 'room_ended' | 'left';

export type ReconnectingSocketHandlers = {
  /** A new socket is being opened. */
  connecting(attempt: number, unreachable: boolean): void;
  /** The socket opened; send the first protocol message here. */
  opened(): void;
  /** A text frame other than `pong`. */
  message(text: string): void;
  /** The socket closed; a reconnect or a stop follows. */
  closed(): void;
  /** No more reconnects. */
  stopped(reason: StopReason): void;
};

export type ReconnectingSocketOptions = {
  url: string;
  createSocket?: (url: string) => SocketLike;
  random?: () => number;
};

const OPEN = 1;
const PING_INTERVAL_MS = 25_000;
const PONG_TIMEOUT_MS = 10_000;
/** Sockets that never open in a row before the room is reported unreachable. */
const UNREACHABLE_AFTER = 3;

/** `ws(s)://<host><path>` from the page origin. */
export function socketUrl(origin: string, path: string): string {
  const url = new URL(path, origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.href;
}

/**
 * The reconnect core shared by the controller and host connections (D-60):
 * capped backoff, "unreachable" after sockets that never opened, a stop on
 * fatal errors and room end, and `ping` text frames every 25 s that the
 * Durable Object answers through its auto-response, with a 10 s `pong`
 * watchdog.
 */
export class ReconnectingSocket {
  private socket: SocketLike | undefined;
  private readonly backoff: Backoff;
  private attempt = 0;
  private neverOpened = 0;
  private opened = false;
  private fatal: ErrorCode | undefined;
  private stopped = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private pingTimer: ReturnType<typeof setTimeout> | undefined;
  private pongTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly options: ReconnectingSocketOptions,
    private readonly handlers: ReconnectingSocketHandlers,
  ) {
    this.backoff = new Backoff(options.random ? { random: options.random } : {});
  }

  get isOpen(): boolean {
    return this.socket?.readyState === OPEN;
  }

  start(): void {
    this.stopped = false;
    this.open();
  }

  /** Sends a text frame; false when the socket is not open. */
  send(text: string): boolean {
    if (!this.isOpen) {
      return false;
    }
    this.socket!.send(text);
    return true;
  }

  /** The room accepted this connection: the next disconnect starts the backoff anew. */
  accepted(): void {
    this.attempt = 0;
    this.backoff.reset();
  }

  /** Remembers a fatal error frame; the following close stops reconnecting. */
  fatalError(code: ErrorCode): void {
    if (isFatalError(code)) {
      this.fatal = code;
    }
  }

  /** Stops reconnecting and closes the socket. */
  close(reason: StopReason, code: number, closeReason: string): void {
    this.stop(reason);
    this.socket?.close(code, closeReason);
  }

  /** Stops without reporting a stop (page teardown). */
  dispose(): void {
    this.stopped = true;
    this.clearTimers();
    this.detach();
    this.socket?.close(1000, 'dispose');
  }

  private open(): void {
    this.attempt += 1;
    this.opened = false;
    this.fatal = undefined;
    this.handlers.connecting(this.attempt, this.neverOpened >= UNREACHABLE_AFTER);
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
    this.handlers.opened();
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
    this.handlers.message(data);
  }

  private handleClose(code: number, reason: string): void {
    this.clearTimers();
    this.detach();
    this.handlers.closed();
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

  private stop(reason: StopReason): void {
    this.stopped = true;
    this.clearTimers();
    this.handlers.stopped(reason);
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

/** A minimal typed event emitter for the connections. */
export class Emitter<Events extends Record<string, unknown>> {
  private readonly listeners = new Map<keyof Events, Set<(value: never) => void>>();

  on<K extends keyof Events>(type: K, listener: (value: Events[K]) => void): () => void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener as (value: never) => void);
    this.listeners.set(type, set);
    return () => set.delete(listener as (value: never) => void);
  }

  emit<K extends keyof Events>(type: K, value: Events[K]): void {
    for (const listener of this.listeners.get(type) ?? []) {
      (listener as (value: Events[K]) => void)(value);
    }
  }
}
