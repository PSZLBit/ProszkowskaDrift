import {
  encodeMessage,
  parseControllerMessage,
  parseFrame,
  parseHostMessage,
  type Failure,
  type GameManifest,
} from '@pd/protocol';
import { Room, type Effect, type Role, type RoomSnapshot } from '@pd/room-core';
import { DurableObject } from 'cloudflare:workers';
import { resolveGame } from './catalog';
import { sha256Hex } from './crypto';

/** Role header the Worker sets when it forwards a WebSocket upgrade. */
export const ROLE_HEADER = 'X-PD-Role';

const STATE_KEY = 'room';

type Attachment = { connId: string; role: Role };

/**
 * A browser cannot read the status of a refused upgrade, so an unknown or
 * ended room accepts the socket only to send `error room_not_found` and close
 * it with `4000`, as protocol closes do; the client then stops (D-60).
 */
function roomNotFound(): Response {
  const pair = new WebSocketPair();
  const [client, server] = [pair[0], pair[1]];
  server.accept();
  server.send(encodeMessage({ type: 'error', code: 'room_not_found', message: 'This room does not exist.' }));
  server.close(4000, 'room_not_found');
  return new Response(null, { status: 101, webSocket: client });
}

export type InitRoom = { code: string; game: GameManifest; hostTokenHash: string };

/**
 * One Durable Object per room (D-50). It owns the sockets, storage, and the
 * alarm, and drives the pure `Room` reducer from `@pd/room-core` (D-56).
 * Sockets use the Hibernation API; `ping` is answered by the auto-response and
 * never wakes the object.
 */
export class RoomObject extends DurableObject<Env> {
  private room: Room | undefined;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    void ctx.blockConcurrencyWhile(async () => {
      const snapshot = await ctx.storage.get<RoomSnapshot>(STATE_KEY);
      if (snapshot) {
        const connections = ctx
          .getWebSockets()
          .map((ws) => ws.deserializeAttachment() as Attachment | null)
          .flatMap((attachment) => (attachment ? [{ conn: attachment.connId, role: attachment.role }] : []));
        this.room = Room.restore(snapshot, { options: { resolveGame }, connections });
      }
    });
  }

  /** Creates the room. Returns false if this code is already in use. */
  async init({ code, game, hostTokenHash }: InitRoom): Promise<boolean> {
    if (this.room) {
      return false;
    }
    this.room = Room.create({ code, game, hostTokenHash, now: Date.now(), options: { resolveGame } });
    await this.apply([]);
    return true;
  }

  override async fetch(request: Request): Promise<Response> {
    const room = this.room;
    const role = request.headers.get(ROLE_HEADER);
    if ((role !== 'host' && role !== 'controller') || request.headers.get('Upgrade') !== 'websocket') {
      return new Response(room ? 'bad_request' : 'room_not_found', { status: room ? 400 : 404 });
    }
    if (!room) {
      return roomNotFound();
    }
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    const connId = crypto.randomUUID();
    this.ctx.acceptWebSocket(server, [connId]);
    server.serializeAttachment({ connId, role } satisfies Attachment);
    const now = Date.now();
    await this.apply(role === 'host' ? room.hostConnected(connId, now) : room.controllerConnected(connId, now));
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const attachment = ws.deserializeAttachment() as Attachment | null;
    const room = this.room;
    if (!attachment || !room) {
      ws.close(4000, 'room_not_found');
      return;
    }
    const { connId, role } = attachment;
    const now = Date.now();
    const reject = (type: string | undefined, failure: Failure) =>
      this.apply(room.rejectFrame(connId, role, type, failure, now));

    if (typeof message !== 'string') {
      await reject(undefined, { ok: false, code: 'invalid_input', message: 'Binary frames are not supported.', fatal: false });
      return;
    }
    const frame = parseFrame(message);
    if (!frame.ok) {
      await reject(undefined, frame);
      return;
    }
    if (role === 'host') {
      const parsed = parseHostMessage(frame.value);
      if (!parsed.ok) {
        await reject(frame.value.type, parsed);
        return;
      }
      const hostMessage =
        parsed.value.type === 'resume' ? { ...parsed.value, hostToken: await sha256Hex(parsed.value.hostToken) } : parsed.value;
      await this.apply(room.hostMessage(connId, hostMessage, now));
    } else {
      const parsed = parseControllerMessage(frame.value);
      if (!parsed.ok) {
        await reject(frame.value.type, parsed);
        return;
      }
      const controllerMessage =
        parsed.value.type === 'join'
          ? { ...parsed.value, playerToken: await sha256Hex(parsed.value.playerToken) }
          : parsed.value;
      await this.apply(room.controllerMessage(connId, controllerMessage, now));
    }
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    await this.socketGone(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.socketGone(ws);
  }

  override async alarm(): Promise<void> {
    if (this.room) {
      await this.apply(this.room.tick(Date.now()));
    }
  }

  private async socketGone(ws: WebSocket): Promise<void> {
    const attachment = ws.deserializeAttachment() as Attachment | null;
    if (attachment && this.room) {
      await this.apply(this.room.disconnected(attachment.connId, Date.now()));
    }
  }

  /** Applies effects, then persists the snapshot and the alarm when the state changed. */
  private async apply(effects: Effect[]): Promise<void> {
    for (const effect of effects) {
      if (effect.kind === 'end') {
        await this.endRoom();
        return;
      }
      const socket = this.ctx.getWebSockets(effect.conn)[0];
      if (!socket) {
        continue;
      }
      try {
        if (effect.kind === 'send') {
          socket.send(encodeMessage(effect.message));
        } else {
          socket.send(encodeMessage({ type: 'error', code: effect.code, message: effect.message }));
          socket.close(4000, effect.code);
        }
      } catch {
        // The socket is already closing; its close event releases the slot.
      }
    }
    const room = this.room;
    if (room?.takeDirty()) {
      await this.ctx.storage.put(STATE_KEY, room.snapshot());
      const deadline = room.nextDeadline();
      if (deadline === undefined) {
        await this.ctx.storage.deleteAlarm();
      } else {
        await this.ctx.storage.setAlarm(deadline);
      }
    }
  }

  /** Room end (D-56): close every socket and delete all stored state. */
  private async endRoom(): Promise<void> {
    this.room = undefined;
    for (const socket of this.ctx.getWebSockets()) {
      try {
        socket.close(1000, 'room_ended');
      } catch {
        // Already closed.
      }
    }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }
}
