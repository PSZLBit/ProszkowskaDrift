import {
  encodeMessage,
  parseFrame,
  parseRoomToController,
  parseRoomToHost,
  type ErrorCode,
  type HostCommand,
  type HostToRoom,
  type JsonObject,
  type PhaseUpdate,
  type RoomToHost,
} from '@pd/protocol';
import { Emitter, ReconnectingSocket, socketUrl, type SocketLike, type StopReason } from './reconnectingSocket';

export type HostConnectionStatus =
  | { kind: 'connecting'; attempt: number; unreachable: boolean }
  | { kind: 'connected' }
  | { kind: 'stopped'; reason: StopReason };

export type RoomToHostMessage<T extends RoomToHost['type']> = Omit<Extract<RoomToHost, { type: T }>, 'type'>;

type Events = {
  status: HostConnectionStatus;
  room_state: RoomToHostMessage<'room_state'>;
  player_joined: RoomToHostMessage<'player_joined'>;
  player_left: RoomToHostMessage<'player_left'>;
  input: RoomToHostMessage<'input'>;
  custom: RoomToHostMessage<'custom'>;
  host_command: RoomToHostMessage<'host_command'>;
  host_denied: RoomToHostMessage<'host_denied'>;
  /** The `error` frame the room sends before a protocol close. */
  error: { code: ErrorCode; message: string };
};

export type HostConnectionOptions = {
  url: string;
  hostToken: string;
  createSocket?: (url: string) => SocketLike;
  random?: () => number;
};

/** `wss://<host>/ws/host/<code>` from the page origin. */
export function hostSocketUrl(origin: string, code: string): string {
  return socketUrl(origin, `/ws/host/${code}`);
}

/**
 * The host page's reconnecting room socket (protocol v2, D-61). It sends
 * `resume` with the host token on every open, counts as connected once the
 * room answers with `room_state`, retries `token_in_use` with backoff, and
 * stops on fatal errors and room end. The session cookie travels with the
 * upgrade request; the Worker checks it there.
 */
export class HostConnection {
  private readonly socket: ReconnectingSocket;
  private readonly events = new Emitter<Events>();
  private connected = false;

  constructor(private readonly options: HostConnectionOptions) {
    this.socket = new ReconnectingSocket(options, {
      connecting: (attempt, unreachable) => {
        this.connected = false;
        this.events.emit('status', { kind: 'connecting', attempt, unreachable });
      },
      opened: () => {
        this.socket.send(encodeMessage({ type: 'resume', hostToken: this.options.hostToken }));
      },
      message: (text) => this.handleMessage(text),
      closed: () => {
        this.connected = false;
      },
      stopped: (reason) => {
        this.connected = false;
        this.events.emit('status', { kind: 'stopped', reason });
      },
    });
  }

  on<K extends keyof Events>(type: K, listener: (value: Events[K]) => void): () => void {
    return this.events.on(type, listener);
  }

  get isConnected(): boolean {
    return this.connected;
  }

  start(): void {
    this.socket.start();
  }

  command(command: HostCommand, slot?: number): boolean {
    return this.send({ type: 'host_command', command, ...(slot === undefined ? {} : { slot }) });
  }

  selectGame(gameId: string): boolean {
    return this.send({ type: 'select_game', gameId });
  }

  phase(update: PhaseUpdate): boolean {
    return this.send({ type: 'phase', ...update });
  }

  toPlayer(slot: number, payload: JsonObject): boolean {
    return this.send({ type: 'to_player', slot, payload });
  }

  broadcast(payload: JsonObject): boolean {
    return this.send({ type: 'broadcast', payload });
  }

  /** Stops without telling the room (page teardown); the room keeps its host grace. */
  dispose(): void {
    this.socket.dispose();
  }

  private send(message: Exclude<HostToRoom, { type: 'resume' }>): boolean {
    return this.connected && this.socket.send(encodeMessage(message));
  }

  private handleMessage(text: string): void {
    const frame = parseFrame(text);
    if (!frame.ok) {
      return;
    }
    if (frame.value.type === 'error') {
      const parsed = parseRoomToController(frame.value);
      if (parsed.ok && parsed.value.type === 'error') {
        this.socket.fatalError(parsed.value.code);
        this.events.emit('error', { code: parsed.value.code, message: parsed.value.message });
      }
      return;
    }
    const parsed = parseRoomToHost(frame.value);
    if (!parsed.ok) {
      return;
    }
    const { type, ...message } = parsed.value;
    if (type === 'room_state' && !this.connected) {
      this.connected = true;
      this.socket.accepted();
      this.events.emit('status', { kind: 'connected' });
    }
    this.events.emit(type, message as never);
  }
}
