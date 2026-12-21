/**
 * Connects the room (through `HostSdk`) to the round controller (H6, D-63),
 * with no Phaser dependency so it is unit-tested. The room owns slots and
 * accepted round commands; the game reports the phases that follow and sends
 * per-player feedback with `toPlayer`. Results stay on the host page.
 */
import { layoutFeedback, type LayoutFeedback, type Phase, type SlotInfo } from '@pd/protocol';
import type { HostSdk } from '@pd/sdk';
import { SlotInputStore } from '../input/slotInputStore';
import { RoundController } from '../round/roundController';
import type { RoundResultPayload, TaskResultPayload } from '../scoring/scoreModel';
import type { CarInput } from '../sim/car';
import { COLLISION_VIBRATE, CollisionThrottle, parkedFeedback, rankFeedback, spotFeedback } from './feedback';
import { carInputFromButtons } from './inputMapping';

export type DriftSessionOptions = {
  sdk: HostSdk;
  roundLengthMs: number;
  /** Milliseconds, monotonic (`performance.now`). */
  now: () => number;
};

/** Phases a reloaded host page cannot continue: the round lived in the old page. */
const ROUND_PHASES: ReadonlySet<Phase> = new Set(['countdown', 'playing', 'paused', 'results']);

export class DriftSession {
  readonly controller: RoundController;
  private readonly inputs = new SlotInputStore();
  private readonly collisions = new CollisionThrottle();
  private offs: Array<() => void> = [];

  constructor(private readonly options: DriftSessionOptions) {
    const { sdk } = options;
    this.controller = new RoundController({
      send: (type, data) => this.onControllerSend(type, data),
      debugBlocked: () => sdk.players().some((slot) => slot.connected),
    });
    this.controller.configure(options.roundLengthMs);
    this.controller.onCollision = (slot) => this.onCollision(slot);
  }

  /** Subscribes to the room and takes over its current players. */
  start(): void {
    const { sdk } = this.options;
    for (const slot of sdk.players()) {
      if (slot.connected) this.controller.slotJoined(slot.slot);
    }
    if (ROUND_PHASES.has(sdk.phase())) {
      sdk.reportPhase({ phase: 'ready', roundId: 0 });
      sdk.broadcast(layoutFeedback({ status: '' }));
    }
    this.offs = [
      sdk.on('player_joined', ({ slot }) => {
        this.controller.stopDebugDrive();
        this.inputs.clearSlot(slot);
        this.controller.slotJoined(slot);
        // A phone that rejoins mid-round starts with an empty status line.
        this.sendStatus(slot);
      }),
      sdk.on('player_left', ({ slot }) => {
        this.inputs.clearSlot(slot);
        this.controller.slotLeft(slot);
      }),
      sdk.on('input', ({ slot, seq, buttons }) => {
        const { steer, throttle } = carInputFromButtons(buttons);
        this.inputs.setInput(slot, steer, throttle, seq, this.options.now());
      }),
      sdk.on('host_command', ({ command, slot, roundId }) => this.onHostCommand(command, slot ?? 0, roundId ?? 0)),
      sdk.on('room_state', (state) => this.onRoomState(state.phase, state.roundId, state.slots)),
    ];
  }

  /** The latest input of a slot, neutral once stale. */
  input(slot: number): CarInput {
    return this.inputs.getInput(slot, this.options.now());
  }

  dispose(): void {
    for (const off of this.offs) off();
    this.offs = [];
  }

  private onHostCommand(command: string, slot: number, roundId: number): void {
    const { sdk } = this.options;
    this.controller.stopDebugDrive();
    this.controller.hostCommand(command, slot, roundId);
    switch (command) {
      case 'pause':
      case 'resume':
        sdk.reportPhase({
          phase: this.controller.phase,
          roundId: this.controller.roundId,
          timeLeftMs: this.controller.remainingMs(),
        });
        return;
      case 'reset':
        sdk.reportPhase({ phase: 'ready', roundId: 0 });
        sdk.broadcast(layoutFeedback({ status: '' }));
        return;
    }
  }

  /**
   * The host page reconnected (D-63). Room events and the game's own reports
   * from the gap were dropped, so take the room's slots, follow a pause the
   * room made (all phones gone) or a reset whose command got lost, report a
   * phase the room missed (e.g. the results of a round that expired), and send
   * every phone its status again.
   */
  private onRoomState(phase: Phase, roundId: number, slots: readonly SlotInfo[]): void {
    const { controller } = this;
    const active = new Set(controller.activeSlots());
    for (const { slot, connected } of slots) {
      if (connected && !active.has(slot)) {
        this.inputs.clearSlot(slot);
        controller.slotJoined(slot);
      } else if (!connected && active.has(slot)) {
        this.inputs.clearSlot(slot);
        controller.slotLeft(slot);
      }
    }
    if (controller.isDebugDrive()) return;
    if ((phase === 'ready' || phase === 'attract') && ROUND_PHASES.has(controller.phase)) {
      this.onHostCommand('reset', 0, 0);
      return;
    }
    if (controller.roundId <= 0 || roundId !== controller.roundId) return;
    if (phase === 'paused' && controller.phase === 'playing') {
      this.onHostCommand('pause', 0, 0);
    } else if (phase !== controller.phase) {
      this.options.sdk.reportPhase({
        phase: controller.phase,
        roundId: controller.roundId,
        timeLeftMs: controller.remainingMs(),
      });
    }
    for (const slot of controller.activeSlots()) this.sendStatus(slot);
  }

  private onControllerSend(type: string, data: Record<string, unknown>): boolean {
    if (this.controller.isDebugDrive()) {
      // The debug round is local: the room and the phones never see it.
      return true;
    }
    const { sdk } = this.options;
    switch (type) {
      case 'phase': {
        const phase = data['phase'] as Phase;
        const roundId = data['roundId'] as number;
        const timeLeftMs = data['timeLeftMs'] as number;
        sdk.reportPhase({ phase, roundId, timeLeftMs });
        if (phase === 'playing') {
          this.collisions.reset();
          for (const slot of this.controller.activeSlots()) {
            const task = this.controller.tasks.getTask(slot);
            if (task !== undefined) this.toPlayer(slot, spotFeedback(task.spotLabel));
          }
        }
        return true;
      }
      case 'task_result': {
        const result = data as unknown as TaskResultPayload & { slot: number };
        this.toPlayer(result.slot, parkedFeedback(result.points));
        return true;
      }
      case 'round_result': {
        const result = data as unknown as RoundResultPayload;
        result.scores.forEach(({ slot, score }, index) => this.toPlayer(slot, rankFeedback(index + 1, score)));
        return true;
      }
      default:
        return false;
    }
  }

  private onCollision(slot: number): void {
    if (this.controller.phase !== 'playing' || this.controller.isDebugDrive()) return;
    if (this.collisions.allow(slot, this.options.now())) {
      this.toPlayer(slot, { vibrate: [...COLLISION_VIBRATE] });
    }
  }

  /** Sends a slot its current status line (no vibration); nothing between rounds. */
  private sendStatus(slot: number): void {
    const status = this.currentStatus(slot);
    if (status !== undefined) this.toPlayer(slot, { status });
  }

  private currentStatus(slot: number): string | undefined {
    const { controller } = this;
    if (controller.isDebugDrive()) return undefined;
    switch (controller.phase) {
      case 'playing':
      case 'paused': {
        if (controller.scores.tasksCompleted(slot) > 0) {
          const points = controller.scores.taskResultPayload(slot)?.points ?? 0;
          return parkedFeedback(points).status;
        }
        const task = controller.tasks.getTask(slot);
        return task === undefined ? undefined : spotFeedback(task.spotLabel).status;
      }
      case 'results': {
        const rank = controller.scores.ranking().indexOf(slot);
        return rank < 0 ? undefined : rankFeedback(rank + 1, controller.scores.total(slot)).status;
      }
      default:
        return undefined;
    }
  }

  private toPlayer(slot: number, feedback: LayoutFeedback): void {
    this.options.sdk.toPlayer(slot, layoutFeedback(feedback));
  }
}
