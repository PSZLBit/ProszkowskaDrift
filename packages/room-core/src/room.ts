import {
  inputSchemaFor,
  isErrorCode,
  isHostDeniedCode,
  validateInput,
  type ControllerToRoom,
  type Failure,
  type ErrorCode,
  type GameManifest,
  type GameRef,
  type HostCommand,
  type HostDeniedCode,
  type HostToRoom,
  type InputSchema,
  type Phase,
  type PlayerInfo,
  type RoomToController,
  type RoomToHost,
} from '@pd/protocol';
import { RateLimiter, Sequence } from './limits';

/**
 * Pure room logic for one hosted room (H2, D-56): slots, tokens, phases, host
 * commands, input validation, and timers. Port of `server/internal/session`,
 * `server/internal/validation`, and the abuse thresholds of
 * `server/internal/gameserver`.
 *
 * The caller (the Room Durable Object, H3) owns sockets, storage, alarms, and
 * hashing. Every entry point takes the current time in milliseconds and
 * returns effects for the caller to apply. Token fields (`hostToken`,
 * `playerToken`) must already carry the caller's hash of the token, so the
 * room never stores a raw token.
 */

export type ConnId = string;
export type Role = 'host' | 'controller';

export type Effect =
  | { kind: 'send'; conn: ConnId; message: RoomToHost | RoomToController }
  /** Send `error {code, message}`, then close the socket with `code` as the reason. */
  | { kind: 'close'; conn: ConnId; code: ErrorCode; message: string }
  /** The room is over: close every socket and delete all stored state. */
  | { kind: 'end' };

export type RoomOptions = {
  resolveGame: (id: string) => GameManifest | undefined;
  rateLimit: number;
  rateWindowMs: number;
  invalidThreshold: number;
  rateThreshold: number;
  allDisconnectedGraceMs: number;
  hostGraceMs: number;
  emptyRoomMs: number;
  idleRoomMs: number;
};

export const ROOM_DEFAULTS: Omit<RoomOptions, 'resolveGame'> = {
  rateLimit: 60,
  rateWindowMs: 1000,
  invalidThreshold: 10,
  rateThreshold: 20,
  allDisconnectedGraceMs: 10_000,
  hostGraceMs: 60_000,
  emptyRoomMs: 5 * 60_000,
  idleRoomMs: 2 * 60 * 60_000,
};

export const SLOT_COLORS = ['red', 'blue', 'green', 'yellow', 'orange', 'purple', 'cyan', 'pink'] as const;

export type SlotRecord = {
  slot: number;
  label: string;
  color: string;
  /** The player's display name (D-65); it lives as long as the slot's token. */
  name?: string | undefined;
  tokenHash?: string | undefined;
  connId?: ConnId | undefined;
};

/** Persistent room state: JSON-serializable, stored by the caller when dirty. */
export type RoomSnapshot = {
  code: string;
  game: GameManifest;
  phase: Phase;
  roundId: number;
  hostTokenHash: string;
  hostConnId?: ConnId | undefined;
  hostGoneSince?: number | undefined;
  emptySince?: number | undefined;
  allDisconnectedSince?: number | undefined;
  lastRoundAt: number;
  slots: SlotRecord[];
  blockedTokens: string[];
};

export type SlotView = { slot: number; label: string; color: string; assigned: boolean; connected: boolean };

type Connection = { role: Role; authenticated: boolean; slot?: number | undefined; invalid: number; rate: number };
type SlotRuntime = { sequence: Sequence; limiter: RateLimiter };

function makeSlot(slot: number): SlotRecord {
  return { slot, label: `P${slot}`, color: SLOT_COLORS[slot - 1] ?? 'white' };
}

function playerInfo({ slot, label, color, name }: SlotRecord): PlayerInfo {
  return { slot, label, color, ...(name === undefined ? {} : { name }) };
}

function noGame(): GameManifest | undefined {
  return undefined;
}

export class Room {
  private state: RoomSnapshot;
  private readonly options: RoomOptions;
  private readonly connections = new Map<ConnId, Connection>();
  private readonly runtime = new Map<number, SlotRuntime>();
  private schema: InputSchema;
  private dirty = false;

  private constructor(state: RoomSnapshot, options: Partial<RoomOptions>) {
    this.state = state;
    this.options = { resolveGame: noGame, ...ROOM_DEFAULTS, ...options };
    this.schema = inputSchemaFor(state.game.controller);
  }

  static create(init: {
    code: string;
    game: GameManifest;
    hostTokenHash: string;
    now: number;
    options?: Partial<RoomOptions>;
  }): Room {
    const slots = Array.from({ length: init.game.maxPlayers }, (_, i) => makeSlot(i + 1));
    const room = new Room(
      {
        code: init.code,
        game: init.game,
        phase: 'attract',
        roundId: 0,
        hostTokenHash: init.hostTokenHash,
        emptySince: init.now,
        lastRoundAt: init.now,
        slots,
        blockedTokens: [],
      },
      init.options ?? {},
    );
    room.dirty = true;
    return room;
  }

  /**
   * Rebuilds a room from a stored snapshot, for example after hibernation.
   * Joined controllers and the host come from the snapshot; `connections`
   * lists other open sockets (not yet joined). Rate windows, sequences, and
   * abuse counters start empty.
   */
  static restore(
    snapshot: RoomSnapshot,
    init: { options?: Partial<RoomOptions>; connections?: Array<{ conn: ConnId; role: Role }> } = {},
  ): Room {
    const room = new Room(structuredCopy(snapshot), init.options ?? {});
    if (snapshot.hostConnId !== undefined) {
      room.connections.set(snapshot.hostConnId, { role: 'host', authenticated: true, invalid: 0, rate: 0 });
    }
    for (const slot of snapshot.slots) {
      if (slot.connId !== undefined) {
        room.connections.set(slot.connId, { role: 'controller', authenticated: true, slot: slot.slot, invalid: 0, rate: 0 });
      }
    }
    for (const { conn, role } of init.connections ?? []) {
      if (!room.connections.has(conn)) {
        room.connections.set(conn, { role, authenticated: false, invalid: 0, rate: 0 });
      }
    }
    return room;
  }

  snapshot(): RoomSnapshot {
    return structuredCopy(this.state);
  }

  /** Reports whether persistent state changed since the last call. */
  takeDirty(): boolean {
    const dirty = this.dirty;
    this.dirty = false;
    return dirty;
  }

  get phase(): Phase {
    return this.state.phase;
  }

  get roundId(): number {
    return this.state.roundId;
  }

  get isEnded(): boolean {
    return this.state.phase === 'ended';
  }

  slots(): SlotView[] {
    return this.state.slots.map((slot) => ({
      slot: slot.slot,
      label: slot.label,
      color: slot.color,
      assigned: slot.tokenHash !== undefined,
      connected: slot.connId !== undefined,
    }));
  }

  // ---- Connections -------------------------------------------------------

  hostConnected(conn: ConnId, now: number): Effect[] {
    return this.mutate(() => this.register(conn, 'host', now));
  }

  controllerConnected(conn: ConnId, now: number): Effect[] {
    return this.mutate(() => this.register(conn, 'controller', now));
  }

  /** A socket closed or errored. Unknown or already closed connections are ignored. */
  disconnected(conn: ConnId, now: number): Effect[] {
    return this.mutate(() => {
      const effects: Effect[] = [];
      this.drop(conn, 'disconnected', now, effects);
      return effects;
    });
  }

  private register(conn: ConnId, role: Role, now: number): Effect[] {
    if (this.isEnded) {
      return [this.closeEffect(conn, 'room_not_found', 'The room has ended.')];
    }
    if (!this.connections.has(conn)) {
      this.connections.set(conn, { role, authenticated: false, invalid: 0, rate: 0 });
    }
    this.updatePresence(now);
    return [];
  }

  /** Forgets a connection; a joined controller releases (but keeps) its slot. */
  private drop(conn: ConnId, reason: string, now: number, effects: Effect[]): void {
    const connection = this.connections.get(conn);
    if (!connection) {
      return;
    }
    this.connections.delete(conn);
    if (connection.role === 'host') {
      if (this.state.hostConnId === conn) {
        this.state.hostConnId = undefined;
        this.state.hostGoneSince = now;
      }
    } else if (connection.slot !== undefined) {
      this.releaseSlot(connection.slot, conn, reason, now, effects);
    }
    this.updatePresence(now);
  }

  private releaseSlot(slotNumber: number, conn: ConnId, reason: string, now: number, effects: Effect[]): void {
    const slot = this.slot(slotNumber);
    if (!slot || slot.connId !== conn) {
      return;
    }
    slot.connId = undefined;
    this.toHost(effects, { type: 'player_left', slot: slot.slot, reason });
    this.updateAllDisconnected(now);
  }

  private updatePresence(now: number): void {
    if (this.connections.size === 0) {
      this.state.emptySince ??= now;
    } else {
      this.state.emptySince = undefined;
    }
  }

  // ---- Host --------------------------------------------------------------

  hostMessage(conn: ConnId, message: HostToRoom, now: number): Effect[] {
    return this.mutate(() => {
      if (this.isEnded) {
        return [this.closeEffect(conn, 'room_not_found', 'The room has ended.')];
      }
      let connection = this.connections.get(conn);
      if (!connection) {
        connection = { role: 'host', authenticated: false, invalid: 0, rate: 0 };
        this.connections.set(conn, connection);
      }
      const effects: Effect[] = [];
      if (message.type === 'resume') {
        this.resume(conn, connection, message.hostToken, now, effects);
        return effects;
      }
      if (!connection.authenticated || this.state.hostConnId !== conn) {
        this.close(conn, 'auth_failed', 'resume is required first.', now, effects);
        return effects;
      }
      switch (message.type) {
        case 'select_game':
          this.selectGame(message.gameId, effects);
          break;
        case 'host_command':
          this.hostCommand(message.command, message.slot, now, effects);
          break;
        case 'phase':
          this.setPhase(message.phase, message.roundId, message.timeLeftMs, now, effects);
          break;
        case 'to_player': {
          const target = this.slot(message.slot)?.connId;
          if (target !== undefined) {
            effects.push({ kind: 'send', conn: target, message: { type: 'feedback', payload: message.payload } });
          }
          break;
        }
        case 'broadcast':
          this.toControllers(effects, { type: 'feedback', payload: message.payload });
          break;
      }
      return effects;
    });
  }

  private resume(conn: ConnId, connection: Connection, tokenHash: string, now: number, effects: Effect[]): void {
    if (connection.role !== 'host' || tokenHash.length === 0 || tokenHash !== this.state.hostTokenHash) {
      this.close(conn, 'auth_failed', 'The host token is not valid for this room.', now, effects);
      return;
    }
    if (this.state.hostConnId !== undefined && this.state.hostConnId !== conn) {
      this.close(conn, 'token_in_use', 'Another host page is connected.', now, effects);
      return;
    }
    connection.authenticated = true;
    this.state.hostConnId = conn;
    this.state.hostGoneSince = undefined;
    this.updatePresence(now);
    this.toHost(effects, this.roomState());
  }

  private deny(effects: Effect[], command: string, code: HostDeniedCode, message: string, slot?: number): void {
    this.toHost(effects, { type: 'host_denied', command, ...(slot === undefined ? {} : { slot }), code, message });
  }

  /** Port of `Session.HostCommand`; accepted commands are echoed to the host. */
  private hostCommand(command: HostCommand, slotNumber: number | undefined, now: number, effects: Effect[]): void {
    const phase = this.state.phase;
    switch (command) {
      case 'kick': {
        const slot = slotNumber === undefined ? undefined : this.slot(slotNumber);
        if (!slot || slot.tokenHash === undefined) {
          this.deny(effects, command, 'not_authorized', 'The slot is not assigned.', slotNumber);
          return;
        }
        this.state.blockedTokens.push(slot.tokenHash);
        const conn = slot.connId;
        slot.tokenHash = undefined;
        slot.name = undefined;
        slot.connId = undefined;
        this.runtime.delete(slot.slot);
        if (conn !== undefined) {
          this.connections.delete(conn);
          effects.push(this.closeEffect(conn, 'kicked', 'The host removed you from the room.'));
        }
        this.toHost(effects, { type: 'player_left', slot: slot.slot, reason: 'kicked' });
        this.toHost(effects, { type: 'host_command', command, slot: slot.slot });
        this.updatePresence(now);
        this.updateAllDisconnected(now);
        this.closeGapsInLobby(effects);
        return;
      }
      case 'start':
        if (this.connectedCount() < Math.max(1, this.state.game.minPlayers)) {
          this.deny(effects, command, 'no_players', 'Not enough players are connected.');
          return;
        }
        if (phase !== 'attract' && phase !== 'ready' && phase !== 'results') {
          this.deny(effects, command, 'invalid_phase', `Cannot start from ${phase}.`);
          return;
        }
        // Before the echo: the game reads its players when the round starts.
        this.closeGaps(effects);
        this.state.phase = 'playing';
        this.state.roundId += 1;
        this.state.lastRoundAt = now;
        this.toHost(effects, { type: 'host_command', command, roundId: this.state.roundId });
        return;
      case 'pause':
        if (phase !== 'playing') {
          this.deny(effects, command, 'invalid_phase', `Cannot pause from ${phase}.`);
          return;
        }
        this.state.phase = 'paused';
        break;
      case 'resume':
        if (phase !== 'paused') {
          this.deny(effects, command, 'invalid_phase', `Cannot resume from ${phase}.`);
          return;
        }
        this.state.phase = 'playing';
        break;
      case 'reset':
        if (phase !== 'countdown' && phase !== 'playing' && phase !== 'paused' && phase !== 'results') {
          this.deny(effects, command, 'invalid_phase', `Cannot reset from ${phase}.`);
          return;
        }
        this.state.phase = 'ready';
        this.state.roundId = 0;
        break;
      case 'end':
        this.toHost(effects, { type: 'host_command', command });
        this.toControllers(effects, { type: 'phase', phase: 'ended', roundId: 0 });
        this.end(effects);
        return;
    }
    this.updateAllDisconnected(now);
    this.toHost(effects, { type: 'host_command', command });
    this.closeGapsInLobby(effects);
  }

  /** Port of `Session.SetPhase`: the host (the game) reports its phase. */
  private setPhase(phase: Phase, roundId: number, timeLeftMs: number | undefined, now: number, effects: Effect[]): void {
    if (phase === 'ended') {
      this.deny(effects, 'phase', 'invalid_phase', 'The room ends only through host_command end.');
      return;
    }
    this.state.phase = phase;
    if (roundId > 0) {
      this.state.roundId = roundId;
    } else if (phase === 'ready' || phase === 'attract') {
      // Between rounds without a round id: no round is left (D-63), as after reset.
      this.state.roundId = 0;
    }
    this.updateAllDisconnected(now);
    this.toControllers(effects, {
      type: 'phase',
      phase,
      ...(timeLeftMs === undefined ? {} : { timeLeftMs }),
      roundId: this.state.roundId,
    });
    this.closeGapsInLobby(effects);
  }

  private selectGame(gameId: string, effects: Effect[]): void {
    const phase = this.state.phase;
    if (phase !== 'attract' && phase !== 'ready' && phase !== 'results') {
      this.deny(effects, 'select_game', 'invalid_phase', `Cannot change the game during ${phase}.`);
      return;
    }
    const game = this.options.resolveGame(gameId);
    if (!game) {
      this.deny(effects, 'select_game', 'not_authorized', `Unknown game ${gameId}.`);
      return;
    }
    const connected = this.connectedCount();
    if (connected > game.maxPlayers) {
      this.deny(
        effects,
        'select_game',
        'invalid_phase',
        `${connected} players are connected, but this game takes at most ${game.maxPlayers}. Remove players first.`,
      );
      return;
    }
    // Connected players always stay; away players, in slot order, while there is room.
    let awayPlaces = game.maxPlayers - connected;
    const staying = this.players().filter((player) => player.connId !== undefined || awayPlaces-- > 0);
    this.state.game = game;
    this.schema = inputSchemaFor(game.controller);
    const moved = this.seat(staying);
    for (const slot of this.state.slots) {
      if (slot.connId !== undefined) {
        const message: RoomToController = moved.has(slot) ? this.welcome(slot) : { type: 'game_changed', game: this.gameRef() };
        effects.push({ kind: 'send', conn: slot.connId, message });
      }
    }
    this.toHost(effects, this.roomState());
  }

  // ---- Slot list (D-72) --------------------------------------------------

  /** The players in slot order, connected or away. */
  private players(): SlotRecord[] {
    return this.state.slots.filter((slot) => slot.tokenHash !== undefined);
  }

  /** Gives the players slots 1, 2, ... in this order; returns the slots whose player had another one. */
  private seat(players: readonly SlotRecord[]): Set<SlotRecord> {
    const runtime = new Map(this.runtime);
    this.runtime.clear();
    const moved = new Set<SlotRecord>();
    this.state.slots = Array.from({ length: this.state.game.maxPlayers }, (_, i) => {
      const slot = makeSlot(i + 1);
      const player = players[i];
      if (!player) {
        return slot;
      }
      slot.name = player.name;
      slot.tokenHash = player.tokenHash;
      slot.connId = player.connId;
      // The input sequence and the rate window belong to the player, not to the slot.
      const limits = runtime.get(player.slot);
      if (limits) {
        this.runtime.set(slot.slot, limits);
      }
      const connection = slot.connId === undefined ? undefined : this.connections.get(slot.connId);
      if (connection) {
        connection.slot = slot.slot;
      }
      if (player.slot !== slot.slot) {
        moved.add(slot);
      }
      return slot;
    });
    return moved;
  }

  /** Moves the players behind a free slot up; a moved phone learns its new slot from a `welcome`. */
  private closeGaps(effects: Effect[]): void {
    const players = this.players();
    if (players.every((player, i) => player.slot === i + 1)) {
      return;
    }
    for (const slot of this.seat(players)) {
      if (slot.connId !== undefined) {
        effects.push({ kind: 'send', conn: slot.connId, message: this.welcome(slot) });
      }
    }
    this.toHost(effects, this.roomState());
  }

  /** During a round and its results every player keeps the slot: the game's cars and scores are per slot. */
  private closeGapsInLobby(effects: Effect[]): void {
    if (this.state.phase === 'attract' || this.state.phase === 'ready') {
      this.closeGaps(effects);
    }
  }

  // ---- Controllers -------------------------------------------------------

  controllerMessage(conn: ConnId, message: ControllerToRoom, now: number): Effect[] {
    return this.mutate(() => {
      if (this.isEnded) {
        return [this.closeEffect(conn, 'room_not_found', 'The room has ended.')];
      }
      let connection = this.connections.get(conn);
      if (!connection) {
        connection = { role: 'controller', authenticated: false, invalid: 0, rate: 0 };
        this.connections.set(conn, connection);
        this.updatePresence(now);
      }
      const effects: Effect[] = [];
      if (message.type === 'join') {
        if (connection.slot !== undefined) {
          this.rejectInvalid(conn, connection, 'Already joined.', now, effects);
        } else {
          this.join(conn, connection, message.playerToken, message.name, now, effects);
        }
        return effects;
      }
      const slot = connection.slot === undefined ? undefined : this.slot(connection.slot);
      if (!slot || slot.connId !== conn) {
        this.rejectInvalid(conn, connection, 'join is required first.', now, effects);
        return effects;
      }
      switch (message.type) {
        case 'leave':
          connection.slot = undefined;
          this.releaseSlot(slot.slot, conn, 'left', now, effects);
          break;
        case 'input':
          this.input(conn, connection, slot, message, now, effects);
          break;
        case 'custom':
          this.custom(conn, connection, slot, message.payload, now, effects);
          break;
      }
      return effects;
    });
  }

  /** Port of `Session.Hello`. */
  private join(
    conn: ConnId,
    connection: Connection,
    tokenHash: string,
    name: string | undefined,
    now: number,
    effects: Effect[],
  ): void {
    if (tokenHash.length === 0) {
      this.close(conn, 'auth_failed', 'The player token is not valid.', now, effects);
      return;
    }
    if (this.state.blockedTokens.includes(tokenHash)) {
      this.close(conn, 'kicked', 'The host removed you from the room.', now, effects);
      return;
    }
    let slot = this.state.slots.find((candidate) => candidate.tokenHash === tokenHash);
    if (slot?.connId !== undefined) {
      this.close(conn, 'token_in_use', 'This player is already connected.', now, effects);
      return;
    }
    if (!slot) {
      slot = this.state.slots.find((candidate) => candidate.tokenHash === undefined);
      if (!slot) {
        this.close(conn, 'room_full', 'No free player slot.', now, effects);
        return;
      }
      slot.tokenHash = tokenHash;
      slot.name = undefined;
      this.runtime.delete(slot.slot);
    }
    // Without a name, a returning player keeps the stored one (D-65).
    slot.name = name ?? slot.name;
    slot.connId = conn;
    connection.slot = slot.slot;
    connection.authenticated = true;
    this.slotRuntime(slot.slot).sequence.reset();
    this.updateAllDisconnected(now);

    effects.push({ kind: 'send', conn, message: this.welcome(slot) });
    this.toHost(effects, { type: 'player_joined', ...playerInfo(slot) });
  }

  /** Port of `Session.ValidateInput`: phase, rate, schema, then sequence. */
  private input(
    conn: ConnId,
    connection: Connection,
    slot: SlotRecord,
    message: Extract<ControllerToRoom, { type: 'input' }>,
    now: number,
    effects: Effect[],
  ): void {
    if (this.state.phase !== 'playing') {
      return;
    }
    const runtime = this.slotRuntime(slot.slot);
    if (!runtime.limiter.allow(now)) {
      this.rejectRate(conn, connection, now, effects);
      return;
    }
    const values = validateInput({ axes: message.axes, buttons: message.buttons }, this.schema);
    if (!values.ok) {
      this.rejectInvalid(conn, connection, values.message, now, effects);
      return;
    }
    if (!runtime.sequence.accept(message.seq)) {
      this.rejectInvalid(conn, connection, 'Input sequence is stale.', now, effects);
      return;
    }
    connection.invalid = 0;
    connection.rate = 0;
    this.toHost(effects, { type: 'input', slot: slot.slot, seq: message.seq, ...values.value });
  }

  private custom(
    conn: ConnId,
    connection: Connection,
    slot: SlotRecord,
    payload: Extract<ControllerToRoom, { type: 'custom' }>['payload'],
    now: number,
    effects: Effect[],
  ): void {
    if (this.state.game.controller.kind !== 'custom') {
      this.rejectInvalid(conn, connection, 'This game has no custom controller.', now, effects);
      return;
    }
    if (this.state.phase !== 'playing') {
      return;
    }
    if (!this.slotRuntime(slot.slot).limiter.allow(now)) {
      this.rejectRate(conn, connection, now, effects);
      return;
    }
    connection.invalid = 0;
    connection.rate = 0;
    this.toHost(effects, { type: 'custom', slot: slot.slot, payload });
  }

  private rejectInvalid(
    conn: ConnId,
    connection: Connection,
    message: string,
    now: number,
    effects: Effect[],
    code: ErrorCode = 'invalid_input',
  ): void {
    connection.invalid += 1;
    if (connection.invalid >= this.options.invalidThreshold) {
      this.close(conn, 'invalid_input', 'Too many invalid messages.', now, effects);
    } else {
      effects.push({ kind: 'send', conn, message: { type: 'error', code, message } });
    }
  }

  private rejectRate(conn: ConnId, connection: Connection, now: number, effects: Effect[]): void {
    connection.rate += 1;
    if (connection.rate >= this.options.rateThreshold) {
      this.close(conn, 'rate_limited', 'Too many messages.', now, effects);
    } else {
      effects.push({ kind: 'send', conn, message: { type: 'error', code: 'rate_limited', message: 'Input rate exceeded.' } });
    }
  }

  /**
   * A frame failed `@pd/protocol` parsing (D-57). Unknown types are dropped;
   * fatal failures close the socket. A controller gets an `error` and the
   * failure counts toward the invalid threshold. The host gets `host_denied`
   * for an unknown command; its other non-fatal failures are ignored.
   */
  rejectFrame(conn: ConnId, role: Role, type: string | undefined, failure: Failure, now: number): Effect[] {
    return this.mutate(() => {
      const effects: Effect[] = [];
      if (this.isEnded || failure.code === 'unknown_type') {
        return effects;
      }
      if (failure.fatal && isErrorCode(failure.code)) {
        this.close(conn, failure.code, failure.message, now, effects);
        return effects;
      }
      if (role === 'host') {
        if (this.state.hostConnId === conn && isHostDeniedCode(failure.code)) {
          this.deny(effects, type ?? 'unknown', failure.code, failure.message);
        }
        return effects;
      }
      let connection = this.connections.get(conn);
      if (!connection) {
        connection = { role: 'controller', authenticated: false, invalid: 0, rate: 0 };
        this.connections.set(conn, connection);
        this.updatePresence(now);
      }
      const code = isErrorCode(failure.code) ? failure.code : 'invalid_input';
      this.rejectInvalid(conn, connection, failure.message, now, effects, code);
      return effects;
    });
  }

  // ---- Timers ------------------------------------------------------------

  /** The earliest time `tick` has work to do, for the caller's alarm. */
  nextDeadline(): number | undefined {
    if (this.isEnded) {
      return undefined;
    }
    const deadlines: number[] = [this.state.lastRoundAt + this.options.idleRoomMs];
    if (this.state.allDisconnectedSince !== undefined) {
      deadlines.push(this.state.allDisconnectedSince + this.options.allDisconnectedGraceMs);
    }
    if (this.state.emptySince !== undefined) {
      deadlines.push(this.state.emptySince + this.options.emptyRoomMs);
    } else if (this.state.hostGoneSince !== undefined) {
      deadlines.push(this.state.hostGoneSince + this.options.hostGraceMs);
    }
    return Math.min(...deadlines);
  }

  /** Runs the timers: all-disconnected pause, host grace, empty and idle room end. */
  tick(now: number): Effect[] {
    return this.mutate(() => {
      const effects: Effect[] = [];
      if (this.isEnded) {
        return effects;
      }
      if (this.updateAllDisconnected(now)) {
        this.toHost(effects, { type: 'host_command', command: 'pause' });
        this.toControllers(effects, { type: 'phase', phase: 'paused', roundId: this.state.roundId });
      }
      const { emptySince, hostGoneSince, lastRoundAt } = this.state;
      if (emptySince !== undefined && now - emptySince >= this.options.emptyRoomMs) {
        this.end(effects);
      } else if (emptySince === undefined && hostGoneSince !== undefined && now - hostGoneSince >= this.options.hostGraceMs) {
        for (const [conn, connection] of [...this.connections]) {
          if (connection.role === 'controller') {
            effects.push(this.closeEffect(conn, 'host_gone', 'The host left the room.'));
          }
        }
        this.end(effects);
      } else if (now - lastRoundAt >= this.options.idleRoomMs) {
        this.end(effects);
      }
      return effects;
    });
  }

  /**
   * Port of `updateAllDisconnectedLocked`: tracks the grace while no
   * controller is connected during `countdown` or `playing`, and pauses the
   * round when it runs out. Returns true when it paused.
   */
  private updateAllDisconnected(now: number): boolean {
    const phase = this.state.phase;
    if (this.connectedCount() === 0 && (phase === 'countdown' || phase === 'playing')) {
      const since = this.state.allDisconnectedSince;
      if (since === undefined) {
        this.state.allDisconnectedSince = now;
        return false;
      }
      if (now - since >= this.options.allDisconnectedGraceMs) {
        this.state.phase = 'paused';
        this.state.allDisconnectedSince = undefined;
        return true;
      }
      return false;
    }
    this.state.allDisconnectedSince = undefined;
    return false;
  }

  private end(effects: Effect[]): void {
    this.state.phase = 'ended';
    this.state.roundId = 0;
    this.state.blockedTokens = [];
    this.state.hostConnId = undefined;
    this.state.hostGoneSince = undefined;
    this.state.emptySince = undefined;
    this.state.allDisconnectedSince = undefined;
    for (const slot of this.state.slots) {
      slot.tokenHash = undefined;
      slot.name = undefined;
      slot.connId = undefined;
    }
    this.connections.clear();
    this.runtime.clear();
    effects.push({ kind: 'end' });
  }

  // ---- Helpers -----------------------------------------------------------

  private mutate(run: () => Effect[]): Effect[] {
    const before = JSON.stringify(this.state);
    const effects = run();
    if (JSON.stringify(this.state) !== before) {
      this.dirty = true;
    }
    return effects;
  }

  private close(conn: ConnId, code: ErrorCode, message: string, now: number, effects: Effect[]): void {
    this.drop(conn, 'disconnected', now, effects);
    effects.push(this.closeEffect(conn, code, message));
  }

  private closeEffect(conn: ConnId, code: ErrorCode, message: string): Effect {
    return { kind: 'close', conn, code, message };
  }

  private toHost(effects: Effect[], message: RoomToHost): void {
    if (this.state.hostConnId !== undefined) {
      effects.push({ kind: 'send', conn: this.state.hostConnId, message });
    }
  }

  private toControllers(effects: Effect[], message: RoomToController): void {
    for (const slot of this.state.slots) {
      if (slot.connId !== undefined) {
        effects.push({ kind: 'send', conn: slot.connId, message });
      }
    }
  }

  private slot(slotNumber: number): SlotRecord | undefined {
    return this.state.slots[slotNumber - 1];
  }

  private slotRuntime(slotNumber: number): SlotRuntime {
    let runtime = this.runtime.get(slotNumber);
    if (!runtime) {
      runtime = {
        sequence: new Sequence(),
        limiter: new RateLimiter(this.options.rateLimit, this.options.rateWindowMs),
      };
      this.runtime.set(slotNumber, runtime);
    }
    return runtime;
  }

  private connectedCount(): number {
    return this.state.slots.filter((slot) => slot.connId !== undefined).length;
  }

  private gameRef(): GameRef {
    const { id, version, controller } = this.state.game;
    return { id, version, controller };
  }

  private welcome(slot: SlotRecord): RoomToController {
    return { type: 'welcome', ...playerInfo(slot), phase: this.state.phase, game: this.gameRef() };
  }

  private roomState(): RoomToHost {
    return {
      type: 'room_state',
      code: this.state.code,
      gameId: this.state.game.id,
      phase: this.state.phase,
      roundId: this.state.roundId,
      slots: this.state.slots.map((slot) => ({
        ...playerInfo(slot),
        connected: slot.connId !== undefined,
        reserved: slot.tokenHash !== undefined,
      })),
    };
  }
}

function structuredCopy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
