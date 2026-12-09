/**
 * Single game connection to the Go server (protocol.md). Port of the network
 * part of `game/scripts/server_input.gd`: handshake, heartbeat, reconnect with
 * backoff, token handling, fatal errors, per-slot input, and host commands.
 *
 * The round orchestration (task manager, scores, board, clock) is not here. It
 * subscribes to the events below in phase P6. The server stays the authority for
 * phase and slots; this client only reports what the server said.
 *
 * The socket and the clock are injected, so the connection is testable without a
 * browser or a real server. A browser WebSocket satisfies SocketLike.
 */
import { isFatalError, parseEnvelope, parseInput, validateConfig, validateGameHello, PROTOCOL_VERSION, type ValidConfig } from '../protocol/protocol';
import { SlotInputStore, type SlotInput } from '../input/slotInputStore';
import { MAP_VERSION } from '../map/mfdMap';

export const HEARTBEAT_INTERVAL_MS = 1_000;
export const CONNECT_TIMEOUT_MS = 5_000;
export const RECONNECT_BASE_MS = 1_000;
export const RECONNECT_MAX_MS = 30_000;
export const DEV_AUTO_START_DELAY_MS = 1_000;
export const DEV_AUTO_START_RETRY_MS = 2_000;
export const GAME_VERSION = '0.1.0';

/** WebSocket readyState values (same as the browser WebSocket). */
export const WS_CONNECTING = 0;
export const WS_OPEN = 1;
export const WS_CLOSING = 2;
export const WS_CLOSED = 3;

export type ClientPhase = 'attract' | 'ready' | 'playing' | 'paused' | 'results' | 'ended';
export type HostCommand = 'start' | 'pause' | 'resume' | 'reset' | 'end' | 'kick';

const HOST_COMMANDS: readonly string[] = ['start', 'pause', 'resume', 'reset', 'end', 'kick'];

/** The subset of the browser WebSocket API the connection uses. */
export interface SocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: { code: number; reason: string }) => void) | null;
}

export type SocketFactory = (url: string) => SocketLike;

export interface ServerConnectionOptions {
  /** Base URL, for example ws://127.0.0.1:8080/ws/game. Never contains the token. */
  serverUrl: string;
  /** Per-launch game token, sent as a query parameter. */
  gameToken: string;
  createSocket: SocketFactory;
  /** Monotonic milliseconds. */
  now: () => number;
  /** Development convenience: ask the server to start a round after game_ready. */
  devAutoStart?: boolean;
  /** Time left in the round, sent with the playing phase. Optional. */
  timeLeftMs?: () => number;
  /**
   * True while the game itself is running a round. The periodic playing phase
   * report is skipped when this returns false, so a round that the game has
   * already ended is not reported as playing again. Defaults to always true.
   */
  isRoundPlaying?: () => boolean;
  /** Diagnostic log. Defaults to silent. */
  log?: (message: string) => void;
}

export interface EventMap {
  connectionState: boolean;
  slotJoined: { slot: number; label: string; color: string };
  slotLeft: { slot: number; reason: string };
  config: ValidConfig;
  hostCommand: { command: HostCommand; slot: number; roundId: number };
  hostDenied: { command: string; code: string; message: string };
  fatalError: { code: string; message: string };
}

type Listener<T> = (payload: T) => void;

function readInt(data: Record<string, unknown>, key: string, fallback = 0): number {
  const value = data[key];
  return typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : fallback;
}

function readString(data: Record<string, unknown>, key: string): string {
  const value = data[key];
  return typeof value === 'string' ? value : '';
}

export class ServerConnection {
  private readonly store = new SlotInputStore();
  private readonly listeners = new Map<keyof EventMap, Set<Listener<unknown>>>();
  private readonly loggedOnce = new Set<string>();
  private readonly activeSlotSet = new Set<number>();

  private socket: SocketLike | null = null;
  private connected = false;
  private exiting = false;
  private fatalReason: string | null = null;
  private connectStartedMs = 0;
  private openedMs = 0;
  private reconnectAtMs: number | null = null;
  private reconnectAttempt = 0;

  private gotGameHello = false;
  private gotConfig = false;
  private gameReadySent = false;
  private heartbeatAccumMs = 0;
  private currentPhase: ClientPhase = 'attract';
  private startAccepted = false;
  private nextAutoStartAtMs = 0;
  private config: ValidConfig | null = null;
  private currentRoundId = 0;

  constructor(private readonly options: ServerConnectionOptions) {}

  /** Subscribes to an event. Returns an unsubscribe function. */
  on<K extends keyof EventMap>(event: K, listener: Listener<EventMap[K]>): () => void {
    let set = this.listeners.get(event);
    if (set === undefined) {
      set = new Set();
      this.listeners.set(event, set);
    }
    const wrapped = listener as Listener<unknown>;
    set.add(wrapped);
    return () => {
      set?.delete(wrapped);
    };
  }

  /** Starts the connection. Refuses without a token, as the Godot client does. */
  start(): void {
    if (this.options.gameToken.trim().length === 0) {
      this.fatal('missing_token', 'A game token is required before the game starts.');
      return;
    }
    this.options.gameToken = this.options.gameToken.trim();
    this.connect();
  }

  /**
   * Advances timers. Call every frame with the frame delta in seconds. Connect
   * timeouts, reconnect delays, heartbeats, and the dev auto start run here.
   */
  tick(deltaSec: number): void {
    if (this.fatalReason !== null || this.exiting) {
      return;
    }
    const socket = this.socket;
    if (socket === null) {
      if (this.reconnectAtMs !== null && this.options.now() >= this.reconnectAtMs) {
        this.connect();
      }
      return;
    }
    if (socket.readyState === WS_CONNECTING) {
      if (this.options.now() - this.connectStartedMs >= CONNECT_TIMEOUT_MS) {
        this.scheduleReconnect('connect timed out');
      }
      return;
    }
    if (socket.readyState === WS_OPEN && this.connected) {
      this.tickTimers(deltaSec);
    }
  }

  /** Latest input for one slot, with the 500 ms per-slot timeout applied. */
  getInput(slot: number): SlotInput {
    return this.store.getInput(slot, this.options.now());
  }

  /** Clears all current input samples. */
  clearInput(): void {
    this.store.clearAll();
  }

  isConnected(): boolean {
    return this.connected;
  }

  phase(): ClientPhase {
    return this.currentPhase;
  }

  roundId(): number {
    return this.currentRoundId;
  }

  /** Sorted slots the server reported as joined and not yet left. */
  activeSlots(): number[] {
    return [...this.activeSlotSet].sort((a, b) => a - b);
  }

  /** Null while the connection is usable; otherwise "code: message". */
  fatalStatus(): string | null {
    return this.fatalReason;
  }

  /** Sends one message to the server. Returns false when it cannot be sent. */
  send(type: string, data: Record<string, unknown>): boolean {
    const socket = this.socket;
    if (!this.connected || socket === null || socket.readyState !== WS_OPEN) {
      return false;
    }
    try {
      socket.send(JSON.stringify({ v: PROTOCOL_VERSION, type, data }));
    } catch {
      this.scheduleReconnect(`send ${type} failed`);
      return false;
    }
    return true;
  }

  /** Asks the server to run a host command. The server validates and answers. */
  sendHostRequest(command: string, slot = 0): boolean {
    const data: Record<string, unknown> = { command };
    if (slot > 0) {
      data['slot'] = slot;
    }
    const sent = this.send('host_request', data);
    if (sent) {
      this.log(`host_request ${command} sent.`);
    }
    return sent;
  }

  /** Closes the connection for a normal game exit. */
  close(): void {
    this.exiting = true;
    const socket = this.socket;
    this.socket = null;
    socket?.close(1000, 'game_exit');
  }

  private emit<K extends keyof EventMap>(event: K, payload: EventMap[K]): void {
    this.listeners.get(event)?.forEach((listener) => listener(payload));
  }

  private log(message: string): void {
    this.options.log?.(`[ServerConnection] ${message}`);
  }

  private logOnce(key: string, message: string): void {
    if (this.loggedOnce.has(key)) {
      return;
    }
    this.loggedOnce.add(key);
    this.log(message);
  }

  private buildUrl(): string {
    const separator = this.options.serverUrl.includes('?') ? '&' : '?';
    return `${this.options.serverUrl}${separator}token=${encodeURIComponent(this.options.gameToken)}`;
  }

  private safeUrl(): string {
    const query = this.options.serverUrl.indexOf('?');
    return query >= 0 ? this.options.serverUrl.slice(0, query) : this.options.serverUrl;
  }

  private connect(): void {
    if (this.exiting || this.fatalReason !== null) {
      return;
    }
    this.reconnectAtMs = null;
    this.resetConnectionState();
    this.connectStartedMs = this.options.now();
    let socket: SocketLike;
    try {
      socket = this.options.createSocket(this.buildUrl());
    } catch {
      this.scheduleReconnect('connect failed');
      return;
    }
    this.socket = socket;
    this.log(`Connecting to ${this.safeUrl()}`);

    socket.onopen = () => {
      if (this.socket === socket) this.onOpen();
    };
    socket.onmessage = (event) => {
      if (this.socket === socket && typeof event.data === 'string') {
        this.handleText(event.data);
      }
    };
    socket.onclose = (event) => {
      if (this.socket === socket) this.onClosed(event.code, event.reason);
    };
  }

  private onOpen(): void {
    this.connected = true;
    this.openedMs = this.options.now();
    this.gotGameHello = false;
    this.gotConfig = false;
    this.gameReadySent = false;
    this.heartbeatAccumMs = 0;
    this.startAccepted = false;
    this.nextAutoStartAtMs = 0;
    this.currentPhase = 'attract';
    this.store.clearAll();
    this.log('Connected.');
    this.emit('connectionState', true);
  }

  private onClosed(code: number, reason: string): void {
    const wasConnected = this.connected;
    this.socket = null;
    this.connected = false;
    this.resetConnectionState();

    if (this.exiting) {
      return;
    }
    if (isFatalError(reason)) {
      this.fatal(reason, `server closed the connection (${reason})`);
      return;
    }
    this.emit('connectionState', false);
    if (wasConnected) {
      this.log(`Disconnected (code ${code}, reason ${reason}).`);
    } else {
      this.log(`Connection failed (code ${code}, reason ${reason}).`);
    }
    this.scheduleReconnect('connection closed');
  }

  private handleText(text: string): void {
    const parsed = parseEnvelope(text);
    if (!parsed.ok) {
      if (parsed.fatal) {
        this.fatal('protocol_error', parsed.error);
      } else {
        this.logOnce('bad_message', `Ignoring message: ${parsed.error}`);
      }
      return;
    }

    const data = parsed.data;
    switch (parsed.type) {
      case 'game_hello':
        this.handleGameHello(data);
        break;
      case 'config':
        this.handleConfig(data);
        break;
      case 'input':
        this.handleInput(data);
        break;
      case 'player_joined':
        this.handlePlayerJoined(data);
        break;
      case 'player_left':
        this.handlePlayerLeft(data);
        break;
      case 'host_command':
        this.handleHostCommand(data);
        break;
      case 'host_denied':
        this.handleHostDenied(data);
        break;
      case 'error':
        this.handleError(data);
        break;
      default:
        this.logOnce(`unknown_${parsed.type}`, `Ignoring unknown message type ${parsed.type}.`);
    }
  }

  private handleGameHello(data: Record<string, unknown>): void {
    const result = validateGameHello(data);
    if (!result.ok) {
      this.fatal('protocol_mismatch', result.error);
      return;
    }
    this.gotGameHello = true;
    this.log(`game_hello (protocol ${PROTOCOL_VERSION}).`);
    this.maybeSendGameReady();
  }

  private handleConfig(data: Record<string, unknown>): void {
    const result = validateConfig(data);
    if (!result.ok) {
      this.fatal('invalid_config', result.error);
      return;
    }
    this.gotConfig = true;
    this.config = result;
    this.log(
      `config round=${result.roundDurationMs}ms tasks=${result.tasksPerPlayer} maxPlayers=${result.maxPlayers}.`,
    );
    this.emit('config', result);
    this.maybeSendGameReady();
  }

  private maybeSendGameReady(): void {
    if (!this.connected || this.gameReadySent || !this.gotGameHello || !this.gotConfig) {
      return;
    }
    const sent = this.send('game_ready', { gameVersion: GAME_VERSION, mapVersion: MAP_VERSION });
    if (sent) {
      this.gameReadySent = true;
      this.heartbeatAccumMs = 0;
      this.reconnectAttempt = 0;
      this.nextAutoStartAtMs = this.options.now() + DEV_AUTO_START_DELAY_MS;
      this.log('game_ready sent.');
    }
  }

  private handleInput(data: Record<string, unknown>): void {
    const result = parseInput(data);
    if (!result.ok) {
      this.logOnce('bad_input', `Ignoring input: ${result.error}`);
      return;
    }
    this.store.setInput(result.slot, result.steer, result.throttle, result.seq, this.options.now());
  }

  private handlePlayerJoined(data: Record<string, unknown>): void {
    const slot = readInt(data, 'slot');
    if (slot < 1 || slot > 4) {
      this.logOnce('bad_join', `Ignoring player_joined with slot ${slot}.`);
      return;
    }
    // A reconnect re-sends player_joined and restarts the controller sequence.
    this.store.clearSlot(slot);
    this.activeSlotSet.add(slot);
    const label = readString(data, 'label');
    const color = readString(data, 'color');
    this.log(`player_joined slot=${slot} label=${label} color=${color}.`);
    this.emit('slotJoined', { slot, label, color });
  }

  private handlePlayerLeft(data: Record<string, unknown>): void {
    const slot = readInt(data, 'slot');
    if (slot < 1 || slot > 4) {
      this.logOnce('bad_left', `Ignoring player_left with slot ${slot}.`);
      return;
    }
    const reason = readString(data, 'reason');
    this.store.clearSlot(slot);
    this.activeSlotSet.delete(slot);
    this.log(`player_left slot=${slot} reason=${reason}.`);
    this.emit('slotLeft', { slot, reason });
  }

  private handleHostCommand(data: Record<string, unknown>): void {
    const command = readString(data, 'command');
    const slot = readInt(data, 'slot');
    if (!HOST_COMMANDS.includes(command)) {
      this.logOnce(`bad_command_${command}`, `Ignoring unknown host command ${command}.`);
      return;
    }
    const hostCommand = command as HostCommand;

    if (hostCommand === 'start') {
      // ADR-0004: the server owns the round identifier. Without a valid roundId
      // there is no task assignment, so the round does not start.
      const roundId = readInt(data, 'roundId');
      if (roundId <= 0) {
        this.log('host_command start without a valid roundId; ignoring.');
        this.emit('hostCommand', { command: hostCommand, slot, roundId: 0 });
        return;
      }
      this.currentRoundId = roundId;
    }
    this.log(`host_command ${command} slot=${slot} round=${this.currentRoundId}.`);

    switch (hostCommand) {
      case 'start':
        this.startAccepted = true;
        this.currentPhase = 'playing';
        this.store.clearAll();
        break;
      case 'pause':
        this.currentPhase = 'paused';
        this.store.clearAll();
        break;
      case 'resume':
        this.currentPhase = 'playing';
        break;
      case 'reset':
        this.currentPhase = 'ready';
        this.store.clearAll();
        break;
      case 'end':
        this.currentPhase = 'ended';
        this.store.clearAll();
        this.activeSlotSet.clear();
        break;
      case 'kick':
        this.store.clearSlot(slot);
        this.activeSlotSet.delete(slot);
        break;
    }
    this.emit('hostCommand', { command: hostCommand, slot, roundId: this.currentRoundId });
  }

  private handleHostDenied(data: Record<string, unknown>): void {
    const denied = {
      command: readString(data, 'command'),
      code: readString(data, 'code'),
      message: readString(data, 'message'),
    };
    this.log(`host_denied command=${denied.command} code=${denied.code} message=${denied.message}.`);
    this.emit('hostDenied', denied);
  }

  private handleError(data: Record<string, unknown>): void {
    const code = readString(data, 'code');
    const message = readString(data, 'message');
    if (isFatalError(code)) {
      this.fatal(code, message);
      return;
    }
    this.log(`server error code=${code} message=${message}.`);
  }

  private tickTimers(deltaSec: number): void {
    if (!this.gameReadySent) {
      // A server that accepts the socket but never completes the handshake.
      if (this.options.now() - this.openedMs >= CONNECT_TIMEOUT_MS) {
        this.scheduleReconnect('handshake timed out');
      }
      return;
    }
    this.heartbeatAccumMs += deltaSec * 1000;
    while (this.heartbeatAccumMs >= HEARTBEAT_INTERVAL_MS) {
      this.heartbeatAccumMs -= HEARTBEAT_INTERVAL_MS;
      if (!this.send('heartbeat', { gameTimeMs: this.options.now() })) {
        return;
      }
      this.sendPlayingPhase();
    }

    if (this.options.devAutoStart !== true || this.startAccepted) {
      return;
    }
    if (this.currentPhase !== 'attract' && this.currentPhase !== 'ready' && this.currentPhase !== 'results') {
      return;
    }
    const now = this.options.now();
    if (now < this.nextAutoStartAtMs) {
      return;
    }
    this.nextAutoStartAtMs = now + DEV_AUTO_START_RETRY_MS;
    this.sendHostRequest('start');
  }

  /** Reports the playing phase with the authoritative time left, once a second. */
  private sendPlayingPhase(): void {
    if (this.currentPhase !== 'playing' || this.options.timeLeftMs === undefined) {
      return;
    }
    if (this.options.isRoundPlaying !== undefined && !this.options.isRoundPlaying()) {
      return;
    }
    this.send('phase', {
      phase: 'playing',
      timeLeftMs: this.options.timeLeftMs(),
      roundId: this.currentRoundId,
    });
  }

  private resetConnectionState(): void {
    this.connected = false;
    this.gotGameHello = false;
    this.gotConfig = false;
    this.gameReadySent = false;
    this.heartbeatAccumMs = 0;
    this.currentPhase = 'attract';
    this.startAccepted = false;
    this.nextAutoStartAtMs = 0;
    this.store.clearAll();
    this.activeSlotSet.clear();
  }

  private scheduleReconnect(reason: string): void {
    if (this.exiting || this.fatalReason !== null) {
      return;
    }
    const wasConnected = this.connected;
    const socket = this.socket;
    this.socket = null;
    socket?.close();
    this.resetConnectionState();
    if (wasConnected) {
      this.emit('connectionState', false);
    }

    const delay = Math.min(
      RECONNECT_BASE_MS * 2 ** Math.min(this.reconnectAttempt, 5),
      RECONNECT_MAX_MS,
    );
    this.reconnectAttempt += 1;
    this.reconnectAtMs = this.options.now() + delay;
    this.log(`${reason}; retrying in ${delay} ms.`);
  }

  private fatal(code: string, message: string): void {
    if (this.fatalReason !== null) {
      return;
    }
    this.fatalReason = `${code}: ${message}`;
    this.connected = false;
    this.store.clearAll();
    const socket = this.socket;
    this.socket = null;
    socket?.close(1008, code);
    this.log(`Fatal ${this.fatalReason}. Not reconnecting.`);
    this.emit('connectionState', false);
    this.emit('fatalError', { code, message });
  }
}
