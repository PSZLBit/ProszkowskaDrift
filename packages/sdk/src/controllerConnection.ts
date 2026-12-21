import {
  encodeControllerInput,
  encodeMessage,
  parseFrame,
  parseRoomToController,
  type InputValues,
  type JsonObject,
  type RoomToController,
} from '@pd/protocol';
import { Emitter, ReconnectingSocket, socketUrl, type SocketLike, type StopReason } from './reconnectingSocket';

export type { SocketLike } from './reconnectingSocket';

export type ConnectionStatus =
  | { kind: 'connecting'; attempt: number; unreachable: boolean }
  | { kind: 'joined' }
  | { kind: 'stopped'; reason: StopReason };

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

/** `wss://<host>/ws/play/<code>` from the page origin. */
export function controllerSocketUrl(origin: string, code: string): string {
  return socketUrl(origin, `/ws/play/${code}`);
}

/**
 * One reconnecting controller socket (protocol v2, D-60). It joins on every
 * open, retries with capped backoff, stops on fatal errors and room end, and
 * keeps the socket alive with `ping` text frames (see `ReconnectingSocket`).
 */
export class ControllerConnection {
  private readonly socket: ReconnectingSocket;
  private readonly events = new Emitter<Events>();
  private joined = false;
  private seq = 0;
  /** Only in memory: the phone never stores the name (D-65). */
  private name: string | undefined;

  constructor(private readonly options: ControllerConnectionOptions) {
    this.socket = new ReconnectingSocket(options, {
      connecting: (attempt, unreachable) => {
        this.joined = false;
        this.events.emit('status', { kind: 'connecting', attempt, unreachable });
      },
      opened: () => {
        this.seq = 0;
        this.socket.send(
          encodeMessage({
            type: 'join',
            playerToken: this.options.playerToken,
            appVersion: this.options.appVersion,
            ...(this.name === undefined ? {} : { name: this.name }),
          }),
        );
      },
      message: (text) => this.handleMessage(text),
      closed: () => {
        this.joined = false;
      },
      stopped: (reason) => {
        this.joined = false;
        this.events.emit('status', { kind: 'stopped', reason });
      },
    });
  }

  on<K extends keyof Events>(type: K, listener: (value: Events[K]) => void): () => void {
    return this.events.on(type, listener);
  }

  get isJoined(): boolean {
    return this.joined;
  }

  /** Connects and joins, with the player's display name if they gave one (D-65). */
  start(name?: string): void {
    this.name = name;
    this.socket.start();
  }

  /** Sends input with the next sequence number; false when not joined. */
  sendInput(values: InputValues): boolean {
    if (!this.canSend()) {
      return false;
    }
    this.seq += 1;
    return this.socket.send(encodeControllerInput(values, this.seq));
  }

  sendCustom(payload: JsonObject): boolean {
    return this.canSend() && this.socket.send(encodeMessage({ type: 'custom', payload }));
  }

  /** Clean leave: the slot stays reserved for this token; no reconnect. */
  leave(): void {
    if (this.canSend()) {
      this.socket.send(encodeMessage({ type: 'leave' }));
    }
    this.socket.close('left', 1000, 'leave');
  }

  /** Stops without telling the room (page teardown). */
  dispose(): void {
    this.socket.dispose();
  }

  private canSend(): boolean {
    return this.joined && this.socket.isOpen;
  }

  private handleMessage(text: string): void {
    const frame = parseFrame(text);
    const parsed = frame.ok ? parseRoomToController(frame.value) : frame;
    if (!parsed.ok) {
      return;
    }
    const { type, ...message } = parsed.value;
    switch (type) {
      case 'welcome':
        this.joined = true;
        this.socket.accepted();
        this.events.emit('status', { kind: 'joined' });
        this.events.emit('welcome', message as Events['welcome']);
        break;
      case 'error': {
        const error = message as Events['error'];
        this.socket.fatalError(error.code);
        this.events.emit('error', error);
        break;
      }
      default:
        this.events.emit(type, message as never);
    }
  }
}
