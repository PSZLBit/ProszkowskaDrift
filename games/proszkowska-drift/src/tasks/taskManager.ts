/**
 * MFD task lifecycle for one parking task per player (D-38). Port of
 * `game/scripts/task_manager.gd` without the Phaser wiring: physics samples and
 * collisions are passed in by the caller, and the Phaser scene adapts them.
 *
 * The manager assigns exclusive targets, tracks the parking hold, counts
 * collisions, and reports each slot's completion exactly once. Scoring, the
 * timer, and the HUD stay with the round controller.
 */
import { angleDiffDeg, Hold, allInside, carCorners, speedOk } from '../parking/parkingDetector';
import { CAR_SIZE, spotFacingDeg, spotRect } from '../map/mfdMap';
import { assignTasks } from './taskAssignment';
import { distance, rectCenter, type Rect, type Vec2 } from '../geometry/geometry';

export type TaskState = 'assigned' | 'completed';

export interface TaskRecord {
  taskId: number;
  spotIndex: number;
  spotLabel: string;
  hint: 'north';
  deadlineMs: number;
  spotRect: Rect;
  spotFacingDeg: number;
  state: TaskState;
  collisions: number;
  /** Round-time origin for the task; shifted forward by paused time. */
  assignedMs: number;
}

export interface CarSample {
  position: Vec2;
  /** Heading in radians, the same convention as the car body. */
  rotation: number;
  /** Speed in px/s, the length of the velocity vector. */
  speed: number;
}

export interface TaskResult {
  slot: number;
  roundId: number;
  taskId: number;
  spotLabel: string;
  completionMs: number;
  centerOffset: number;
  angleDiff: number;
  collisions: number;
}

const RAD_TO_DEG = 180 / Math.PI;

export class TaskManager {
  onTaskCompleted: ((result: TaskResult) => void) | null = null;
  onCollisionsChanged: ((slot: number, count: number) => void) | null = null;

  private readonly tasks = new Map<number, TaskRecord>();
  private readonly holds = new Map<number, Hold>();
  private readonly connected = new Map<number, boolean>();
  private running = false;
  private roundId = 0;
  /** Timestamp when the current pause started, or -1 when not paused. */
  private pauseStartedMs = -1;

  setRunning(running: boolean, nowMs: number): void {
    if (!running && this.running) {
      this.pauseStartedMs = nowMs;
    } else if (running && !this.running && this.pauseStartedMs >= 0) {
      const pausedMs = nowMs - this.pauseStartedMs;
      for (const task of this.tasks.values()) {
        if (task.state !== 'completed') {
          task.assignedMs += pausedMs;
        }
      }
      this.pauseStartedMs = -1;
    }
    this.running = running;
    if (!running) {
      for (const hold of this.holds.values()) {
        hold.reset();
      }
    }
  }

  startRound(activeSlots: readonly number[], roundId: number, roundDurationMs: number, nowMs: number): void {
    this.clearRound();
    this.roundId = roundId;
    for (const [slot, assignment] of assignTasks(activeSlots, roundId, roundDurationMs)) {
      this.tasks.set(slot, {
        ...assignment,
        spotRect: spotRect(assignment.spotIndex),
        spotFacingDeg: spotFacingDeg(assignment.spotIndex),
        state: 'assigned',
        collisions: 0,
        assignedMs: nowMs,
      });
      this.holds.set(slot, new Hold());
      this.connected.set(slot, true);
    }
  }

  clearRound(): void {
    this.tasks.clear();
    this.holds.clear();
    this.connected.clear();
    this.roundId = 0;
    this.pauseStartedMs = -1;
  }

  setSlotConnected(slot: number, connected: boolean): void {
    if (!this.tasks.has(slot)) {
      return;
    }
    this.connected.set(slot, connected);
    if (!connected) {
      this.holds.get(slot)?.reset();
    }
  }

  releaseSlot(slot: number): void {
    this.tasks.delete(slot);
    this.holds.delete(slot);
    this.connected.delete(slot);
  }

  /**
   * Counts one environment hit against the slot's unfinished task. Ignored while
   * the round is not running (paused or over), so a car that is still moving
   * after the results cannot change them.
   */
  registerCollision(slot: number): void {
    if (!this.running) {
      return;
    }
    const task = this.tasks.get(slot);
    if (task === undefined || task.state === 'completed') {
      return;
    }
    task.collisions += 1;
    this.onCollisionsChanged?.(slot, task.collisions);
  }

  getTask(slot: number): TaskRecord | undefined {
    return this.tasks.get(slot);
  }

  taskCount(): number {
    return this.tasks.size;
  }

  /**
   * Called every frame with the car samples by slot. No completion is recorded
   * while stopped; a disconnected slot keeps its task but its hold timer resets.
   */
  updateTasks(deltaSec: number, cars: ReadonlyMap<number, CarSample>, nowMs: number): void {
    if (!this.running) {
      return;
    }
    for (const [slot, task] of this.tasks) {
      if (task.state === 'completed') {
        continue;
      }
      if (this.connected.get(slot) !== true) {
        continue;
      }
      const car = cars.get(slot);
      if (car === undefined) {
        continue;
      }
      const corners = carCorners(car.position, car.rotation, CAR_SIZE);
      const inside = allInside(corners, task.spotRect);
      const slow = speedOk(car.speed);
      const hold = this.holds.get(slot);
      if (hold?.update(deltaSec, inside, slow)) {
        this.complete(slot, car, nowMs);
      }
    }
  }

  private complete(slot: number, car: CarSample, nowMs: number): void {
    const task = this.tasks.get(slot);
    if (task === undefined || task.state === 'completed') {
      return;
    }
    task.state = 'completed';
    const result: TaskResult = {
      slot,
      roundId: this.roundId,
      taskId: task.taskId,
      spotLabel: task.spotLabel,
      completionMs: nowMs - task.assignedMs,
      centerOffset: distance(car.position, rectCenter(task.spotRect)),
      angleDiff: angleDiffDeg(car.rotation * RAD_TO_DEG, task.spotFacingDeg),
      collisions: task.collisions,
    };
    this.onTaskCompleted?.(result);
  }
}
