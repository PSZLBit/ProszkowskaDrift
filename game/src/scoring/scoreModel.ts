/**
 * MFD scoring for one parking task per player (D-38). Port of
 * `game/scripts/score_model.gd`; the formulas and ranking are unchanged.
 *
 * Single implementation source is the MFD Baseline in
 * documentation/02-game-domain/game-design.md. One task per player, no finish
 * bonus. A player who completes the task keeps the task score; a player who
 * does not complete scores 0 for the round.
 */

/** Half of the shorter bay side, in pixels (96 / 2). */
export const CENTER_HALF_PX = 48;
/** Collision penalty step and cap. */
export const COLLISION_STEP = 10;
export const MAX_COLLISION_PENALTY = 30;
/** Minimum time score floor. */
export const MIN_TIME_SCORE = 10;

export type Rating = 'perfect' | 'great' | 'good' | 'parked';

interface PlayerEntry {
  completed: boolean;
  taskId: number;
  completionMs: number;
  centerOffsetPx: number;
  angleDeg: number;
  collisions: number;
  timeScore: number;
  precisionScore: number;
  centerScore: number;
  angleScore: number;
  collisionPenalty: number;
  taskScore: number;
}

export interface TaskResultPayload {
  taskId: number;
  points: number;
  timeScore: number;
  precisionScore: number;
  collisionPenalty: number;
  rating: Rating;
  totalScore: number;
}

export interface RoundResultPayload {
  roundId: number;
  winnerSlot: number;
  scores: { slot: number; score: number; tasks: number; collisions: number }[];
}

const NOT_COMPLETED_SORT_KEY = Number.MAX_SAFE_INTEGER;

function blankEntry(): PlayerEntry {
  return {
    completed: false,
    taskId: 0,
    completionMs: -1,
    centerOffsetPx: 0,
    angleDeg: 0,
    collisions: 0,
    timeScore: 0,
    precisionScore: 0,
    centerScore: 0,
    angleScore: 0,
    collisionPenalty: 0,
    taskScore: 0,
  };
}

export function computeTimeScore(elapsedMs: number): number {
  // Integer division is intentional: the MFD baseline specifies
  // max(10, 100 - (3 * elapsed_ms) / 1000) with integer division.
  return Math.max(MIN_TIME_SCORE, 100 - Math.trunc((3 * elapsedMs) / 1000));
}

export function computeCenterScore(offsetPx: number): number {
  return Math.max(0, 20 - Math.floor((20 * offsetPx) / CENTER_HALF_PX));
}

export function computeAngleScore(angleDeg: number): number {
  if (angleDeg <= 10) {
    return 20;
  }
  if (angleDeg >= 35) {
    return 0;
  }
  return Math.floor((20 * (35 - angleDeg)) / 25);
}

export function computePenalty(collisions: number): number {
  return Math.min(MAX_COLLISION_PENALTY, COLLISION_STEP * Math.max(0, collisions));
}

/** Precision rating for the task_result payload. */
export function ratingFor(precisionScore: number): Rating {
  if (precisionScore >= 35) {
    return 'perfect';
  }
  if (precisionScore >= 25) {
    return 'great';
  }
  if (precisionScore >= 15) {
    return 'good';
  }
  return 'parked';
}

function completionSortKey(completionMs: number): number {
  // A non-completing player (-1) sorts after every completing one.
  return completionMs < 0 ? NOT_COMPLETED_SORT_KEY : completionMs;
}

export class ScoreModel {
  private readonly players = new Map<number, PlayerEntry>();

  /**
   * Registers one active slot for the round. Only registered slots appear in
   * results. Registering twice keeps the existing entry.
   */
  register(slot: number): boolean {
    if (!Number.isInteger(slot) || slot < 1 || slot > 4) {
      return false;
    }
    if (!this.players.has(slot)) {
      this.players.set(slot, blankEntry());
    }
    return true;
  }

  unregister(slot: number): void {
    this.players.delete(slot);
  }

  resetRound(): void {
    this.players.clear();
  }

  hasPlayer(slot: number): boolean {
    return this.players.has(slot);
  }

  /**
   * Records one task completion. Returns false for an unknown slot, a repeated
   * completion, or non-finite/negative measurements.
   */
  recordCompletion(
    slot: number,
    taskId: number,
    completionMs: number,
    centerOffsetPx: number,
    angleDeg: number,
    collisionCount: number,
  ): boolean {
    const entry = this.players.get(slot);
    if (entry === undefined || entry.completed) {
      return false;
    }
    if (completionMs < 0 || collisionCount < 0) {
      return false;
    }
    if (!Number.isFinite(centerOffsetPx) || !Number.isFinite(angleDeg)) {
      return false;
    }
    if (centerOffsetPx < 0) {
      return false;
    }

    const angle = Math.min(180, Math.max(0, Math.abs(angleDeg)));
    const time = computeTimeScore(completionMs);
    const center = computeCenterScore(centerOffsetPx);
    const angleScore = computeAngleScore(angle);
    const precision = center + angleScore;
    const penalty = computePenalty(collisionCount);

    entry.completed = true;
    entry.taskId = taskId;
    entry.completionMs = completionMs;
    entry.centerOffsetPx = centerOffsetPx;
    entry.angleDeg = angle;
    entry.collisions = collisionCount;
    entry.timeScore = time;
    entry.precisionScore = precision;
    entry.centerScore = center;
    entry.angleScore = angleScore;
    entry.collisionPenalty = penalty;
    entry.taskScore = Math.max(0, time + precision - penalty);
    return true;
  }

  /** Round score: the task score when completed, else 0. */
  total(slot: number): number {
    const entry = this.players.get(slot);
    if (entry === undefined || !entry.completed) {
      return 0;
    }
    return entry.taskScore;
  }

  /** Completed tasks for the slot: 0 or 1 in the MFD. */
  tasksCompleted(slot: number): number {
    return this.players.get(slot)?.completed ? 1 : 0;
  }

  collisions(slot: number): number {
    return this.players.get(slot)?.collisions ?? 0;
  }

  /**
   * Updates the live collision count for an unfinished slot so the scoreboard
   * and the final ranking show hits even when the task never completes.
   * Returns false for an unknown slot, a completed task, or a negative count.
   */
  setCollisions(slot: number, collisionCount: number): boolean {
    const entry = this.players.get(slot);
    if (entry === undefined || entry.completed || collisionCount < 0) {
      return false;
    }
    entry.collisions = collisionCount;
    return true;
  }

  /** Completion time in ms from round start, or -1 when not completed. */
  completionTimeMs(slot: number): number {
    const entry = this.players.get(slot);
    if (entry === undefined || !entry.completed) {
      return -1;
    }
    return entry.completionMs;
  }

  /** First player in MFD ranking order, or 0 when nobody completed a task. */
  winnerSlot(): number {
    for (const slot of this.ranking()) {
      if (this.tasksCompleted(slot) > 0) {
        return slot;
      }
    }
    return 0;
  }

  /**
   * MFD ranking: more completed tasks, higher score, fewer collisions, shorter
   * completion time (a non-completing player is slower than any completing
   * one), lower slot number.
   */
  ranking(): number[] {
    return [...this.players.keys()].sort((a, b) => {
      const ca = this.tasksCompleted(a);
      const cb = this.tasksCompleted(b);
      if (ca !== cb) {
        return cb - ca;
      }
      const ta = this.total(a);
      const tb = this.total(b);
      if (ta !== tb) {
        return tb - ta;
      }
      const ka = this.collisions(a);
      const kb = this.collisions(b);
      if (ka !== kb) {
        return ka - kb;
      }
      const fa = completionSortKey(this.completionTimeMs(a));
      const fb = completionSortKey(this.completionTimeMs(b));
      if (fa !== fb) {
        return fa - fb;
      }
      return a - b;
    });
  }

  /** Server -> controller task_result payload for one completed slot, or null. */
  taskResultPayload(slot: number): TaskResultPayload | null {
    const entry = this.players.get(slot);
    if (entry === undefined || !entry.completed) {
      return null;
    }
    return {
      taskId: entry.taskId,
      points: entry.taskScore,
      timeScore: entry.timeScore,
      precisionScore: entry.precisionScore,
      collisionPenalty: entry.collisionPenalty,
      rating: ratingFor(entry.precisionScore),
      totalScore: entry.taskScore,
    };
  }

  /** Server -> controller round_result payload for every registered slot. */
  roundResultPayload(roundId: number): RoundResultPayload {
    return {
      roundId,
      winnerSlot: this.winnerSlot(),
      scores: this.ranking().map((slot) => ({
        slot,
        score: this.total(slot),
        tasks: this.tasksCompleted(slot),
        collisions: this.collisions(slot),
      })),
    };
  }
}
