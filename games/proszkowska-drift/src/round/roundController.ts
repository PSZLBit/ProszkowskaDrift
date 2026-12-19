/**
 * Round orchestration for the MFD (P6). Port of the round part of
 * `game/scripts/server_input.gd`: start, pause, resume, reset, end, kick, early
 * finish, expiry, the F12 serverless debug round, and the live scoreboard rows.
 *
 * The server is the authority for phase and slots (ADR-0004: roundId comes from
 * the server). This controller follows the host commands it receives and sends
 * the task results back. It owns the clock, the score model, and the task
 * manager, and it does not touch the network directly: `send` is injected.
 */
import { RoundClock, DEFAULT_ROUND_LENGTH_MS } from './roundClock';
import { ScoreModel } from '../scoring/scoreModel';
import { TaskManager, type CarSample, type TaskResult } from '../tasks/taskManager';
import { formatResultLine, type ResultRow } from '../ui/roundText';

export type RoundPhase = 'attract' | 'ready' | 'playing' | 'paused' | 'results' | 'ended';

export interface BoardRow {
  slot: number;
  score: number;
  /** "Parked", the spot label while driving, "Reconnecting", or empty in the lobby. */
  status: string;
  hits: number;
}

export interface RoundControllerOptions {
  /** Sends one message to the server. Returns false when it cannot be sent. */
  send: (type: string, data: Record<string, unknown>) => boolean;
  /** True while a server connection is open; the debug round is refused then. */
  isConnected: () => boolean;
}

/**
 * How a slot's car takes part: `driving` for a joined slot, `reserved` for a
 * slot that left mid-round and keeps its task (D-24), `empty` otherwise.
 */
export type CarPresence = 'driving' | 'reserved' | 'empty';

export type HostKeyCommand = 'start' | 'pause' | 'resume' | 'reset';

/**
 * Maps a host key to a host command for the phase, as the Godot client does:
 * Enter starts or resumes, P pauses or resumes, R resets. Null means no command.
 */
export function hostKeyCommand(phase: RoundPhase, key: 'Enter' | 'p' | 'r'): HostKeyCommand | null {
  switch (key) {
    case 'Enter':
      if (phase === 'paused') return 'resume';
      if (phase === 'attract' || phase === 'ready' || phase === 'results') return 'start';
      return null;
    case 'p':
      if (phase === 'paused') return 'resume';
      if (phase === 'playing') return 'pause';
      return null;
    case 'r':
      if (phase === 'playing' || phase === 'paused' || phase === 'results') return 'reset';
      return null;
  }
}

export class RoundController {
  readonly clock = new RoundClock(DEFAULT_ROUND_LENGTH_MS);
  readonly scores = new ScoreModel();
  readonly tasks = new TaskManager();

  phase: RoundPhase = 'attract';
  roundId = 0;
  /** Set by the scene to show short notices such as "P1 parked!". */
  onNotice: ((text: string) => void) | null = null;

  private readonly active = new Set<number>();
  private roundDurationMs = DEFAULT_ROUND_LENGTH_MS;
  private debugDrive = false;
  private debugRoundId = 0;

  constructor(private readonly options: RoundControllerOptions) {
    this.tasks.onTaskCompleted = (result) => this.onTaskCompleted(result);
    this.tasks.onCollisionsChanged = (slot, count) => {
      this.scores.setCollisions(slot, count);
    };
    this.clock.onFinished = () => this.endRound();
  }

  /** Round length from the server config. Applies to the next round. */
  configure(durationMs: number): void {
    this.roundDurationMs = Math.max(1, Math.trunc(durationMs));
    this.clock.configure(this.roundDurationMs);
  }

  slotJoined(slot: number): void {
    this.active.add(slot);
    this.tasks.setSlotConnected(slot, true);
  }

  slotLeft(slot: number): void {
    this.active.delete(slot);
    this.tasks.setSlotConnected(slot, false);
    this.checkEarlyFinish();
  }

  /**
   * The server connection dropped. The server returns the session to attract and
   * keeps the slots reserved (server.go onGameDisconnected, session.ResetForGame),
   * and the Godot client resets its clock, scores, and lobby the same way
   * (server_input.gd _reset_connection_state). A round that is still running
   * would otherwise expire and send stale results. An ended session stays ended;
   * only its round state is dropped.
   */
  connectionLost(): void {
    if (this.phase !== 'ended') {
      this.phase = 'attract';
      this.roundId = 0;
    }
    this.clearRound();
    this.active.clear();
    this.clock.reset();
    this.scores.resetRound();
  }

  /**
   * Feeds one car step to the round. Each flag counts as its own collision, as in
   * Godot (task_manager.gd connects collision_started and bump_hit to the same
   * register_collision), so a frame with both counts twice.
   */
  handleCarStep(slot: number, step: { collisionStarted: boolean; bumpHit: boolean }): void {
    if (step.collisionStarted) this.handleCollision(slot);
    if (step.bumpHit) this.handleCollision(slot);
  }

  /** Applies a host command the server has accepted. */
  hostCommand(command: string, slot: number, roundId: number): void {
    switch (command) {
      case 'start':
        // ADR-0004: without a valid roundId there is no task assignment.
        if (roundId <= 0) return;
        this.roundId = roundId;
        this.startRound();
        return;
      case 'pause':
        this.phase = 'paused';
        this.tasks.setRunning(false, this.roundTimeMs());
        this.clock.pause();
        return;
      case 'resume':
        this.phase = 'playing';
        this.tasks.setRunning(true, this.roundTimeMs());
        this.clock.resume();
        return;
      case 'reset':
        this.phase = 'ready';
        this.clearRound();
        this.clock.reset();
        this.scores.resetRound();
        return;
      case 'end':
        this.phase = 'ended';
        this.clearRound();
        this.active.clear();
        this.clock.reset();
        this.scores.resetRound();
        return;
      case 'kick':
        this.active.delete(slot);
        this.scores.unregister(slot);
        this.tasks.releaseSlot(slot);
        this.checkEarlyFinish();
        return;
    }
  }

  /** A car touched the environment. Counted against its unfinished task. */
  handleCollision(slot: number): void {
    this.tasks.registerCollision(slot);
  }

  /**
   * Advances the round by one frame. Ticks the clock first, so an expiry ends
   * the round before the task check; then runs the parking detection.
   */
  update(deltaSec: number, cars: ReadonlyMap<number, CarSample>): void {
    this.clock.tick(deltaSec);
    this.tasks.updateTasks(deltaSec, cars, this.roundTimeMs());
  }

  /**
   * Toggles the serverless debug round (F12): slot 1 driven by the arrow keys.
   * Refused while connected, so it cannot disturb a real server round. Returns
   * false when refused.
   */
  toggleDebugDrive(): boolean {
    if (this.options.isConnected()) {
      return false;
    }
    if (this.debugDrive) {
      this.debugDrive = false;
      this.stopDebugRound();
      return true;
    }
    this.debugDrive = true;
    this.active.add(1);
    this.debugRoundId += 1;
    this.roundId = this.debugRoundId;
    this.startRound();
    return true;
  }

  /**
   * Starts the next debug round from the results (Enter in the debug round), so
   * a tester does not need F12 twice. Returns false outside the debug results.
   */
  restartDebugRound(): boolean {
    if (!this.debugDrive || this.phase !== 'results' || this.options.isConnected()) {
      return false;
    }
    this.debugRoundId += 1;
    this.roundId = this.debugRoundId;
    this.startRound();
    return true;
  }

  isDebugDrive(): boolean {
    return this.debugDrive;
  }

  /** Cars take input only during a playing round. */
  drivable(): boolean {
    return this.phase === 'playing';
  }

  remainingMs(): number {
    return this.clock.remainingMs;
  }

  carPresence(slot: number): CarPresence {
    if (this.active.has(slot)) return 'driving';
    if (this.tasks.getTask(slot) !== undefined || this.scores.hasPlayer(slot)) return 'reserved';
    return 'empty';
  }

  /** Sorted slots currently joined. */
  activeSlots(): number[] {
    return [...this.active].sort((a, b) => a - b);
  }

  /** The state line text for the current phase. */
  stateText(): string {
    switch (this.phase) {
      case 'playing':
        return 'Drive to your spot';
      case 'paused':
        return 'Paused';
      case 'results':
        return 'Round over';
      case 'ended':
        // The server rejects every reconnect after a session end.
        return 'Session ended. Restart the server';
      default:
        return 'Press Enter to start';
    }
  }

  /** Scoreboard rows for joined slots plus registered slots that left mid-round. */
  boardRows(): BoardRow[] {
    const shown = new Set<number>([...this.active, ...this.scores.ranking()]);
    return [...shown]
      .sort((a, b) => a - b)
      .map((slot) => {
        const joined = this.active.has(slot);
        let status = '';
        let hits = this.scores.collisions(slot);
        if (this.scores.tasksCompleted(slot) > 0) {
          status = 'Parked';
        } else {
          const task = this.tasks.getTask(slot);
          if (task !== undefined) {
            hits = task.collisions;
            if (joined) status = task.spotLabel;
          }
          if (status === '' && !joined) status = 'Reconnecting';
          // Late join is between rounds (D-24): a slot that joined mid-round has
          // no task and plays from the next start.
          if (task === undefined && joined && this.roundInProgress()) status = 'Next round';
        }
        return { slot, score: this.scores.total(slot), status, hits };
      });
  }

  /** Ranked result lines for the results panel. */
  resultLines(): string[] {
    return this.scores.ranking().map((slot, index) => {
      const row: ResultRow = {
        slot,
        score: this.scores.total(slot),
        parked: this.scores.tasksCompleted(slot) > 0,
        hits: this.scores.collisions(slot),
        completionMs: this.scores.completionTimeMs(slot),
      };
      return formatResultLine(index + 1, row);
    });
  }

  winnerLine(): string {
    const winner = this.scores.winnerSlot();
    return winner > 0 ? `Winner: P${winner}` : 'Winner: none';
  }

  private startRound(): void {
    this.phase = 'playing';
    const slots = this.activeSlots();
    this.scores.resetRound();
    for (const slot of slots) {
      this.scores.register(slot);
    }
    this.clock.configure(this.roundDurationMs);
    this.clock.start();
    const now = this.roundTimeMs();
    this.tasks.startRound(slots, this.roundId, this.roundDurationMs, now);
    this.tasks.setRunning(true, now);
    this.options.send('phase', {
      phase: 'playing',
      timeLeftMs: this.clock.remainingMs,
      roundId: this.roundId,
    });
  }

  private stopDebugRound(): void {
    this.phase = 'ready';
    this.clearRound();
    this.active.clear();
    this.clock.reset();
    this.scores.resetRound();
  }

  private clearRound(): void {
    this.tasks.setRunning(false, this.roundTimeMs());
    this.tasks.clearRound();
  }

  private onTaskCompleted(result: TaskResult): void {
    const recorded = this.scores.recordCompletion(
      result.slot,
      result.taskId,
      result.completionMs,
      result.centerOffset,
      result.angleDiff,
      result.collisions,
    );
    if (recorded) {
      const payload = this.scores.taskResultPayload(result.slot);
      if (payload !== null) {
        this.options.send('task_result', { ...payload, slot: result.slot });
      }
      this.onNotice?.(`P${result.slot} parked!`);
    }
    this.checkEarlyFinish();
  }

  /**
   * Round time in ms: how much of the round the clock has run. Task completion
   * times use it, so they always agree with the HUD timer, exclude paused time,
   * and do not jump when a slow frame is capped.
   */
  private roundTimeMs(): number {
    return this.clock.roundLengthMs - this.clock.remainingMs;
  }

  /** A round has started and its results are not cleared yet. */
  private roundInProgress(): boolean {
    return this.phase === 'playing' || this.phase === 'paused' || this.phase === 'results';
  }

  /**
   * Ends the round early when at least one joined slot has a task and every
   * joined slot with a task has parked. A slot that joined mid-round has no
   * task (D-24) and neither blocks nor triggers the early finish.
   */
  private checkEarlyFinish(): void {
    if (this.phase !== 'playing') return;
    let withTask = 0;
    for (const slot of this.active) {
      const task = this.tasks.getTask(slot);
      if (task === undefined) continue;
      if (task.state !== 'completed') return;
      withTask += 1;
    }
    if (withTask > 0) this.endRound();
  }

  /** Stops detection, freezes the scores, and publishes the results. */
  private endRound(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'results';
    this.tasks.setRunning(false, this.roundTimeMs());
    this.syncCollisions();
    this.clock.showResults();
    this.options.send('phase', { phase: 'results', roundId: this.roundId, timeLeftMs: 0 });
    this.options.send('round_result', { ...this.scores.roundResultPayload(this.roundId) });
  }

  /** Copies the task collision counts of unfinished slots into the scores before results. */
  private syncCollisions(): void {
    for (const slot of this.scores.ranking()) {
      if (this.scores.tasksCompleted(slot) > 0) continue;
      const task = this.tasks.getTask(slot);
      if (task !== undefined) {
        this.scores.setCollisions(slot, task.collisions);
      }
    }
  }
}
