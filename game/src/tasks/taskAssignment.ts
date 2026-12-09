/**
 * Exclusive MFD task assignment (D-38). Port of `game/scripts/task_assignment.gd`.
 *
 * At round start every connected slot receives one task. Active slots are
 * processed in ascending order and the starting spot rotates per round:
 * start = (roundId - 1) mod 4, spot = (start + i) mod 4. No two active players
 * share a spot. Disconnected, empty, and kicked slots are never assigned.
 */
import { spotCount, spotLabel } from '../map/mfdMap';

export interface TaskAssignment {
  taskId: number;
  spotIndex: number;
  spotLabel: string;
  hint: 'north';
  deadlineMs: number;
}

export function taskIdFor(roundId: number, spotIndex: number): number {
  return roundId * 10 + (spotIndex + 1);
}

export function makeTask(spotIndex: number, roundId: number, roundDurationMs: number): TaskAssignment {
  return {
    taskId: taskIdFor(roundId, spotIndex),
    spotIndex,
    spotLabel: spotLabel(spotIndex),
    hint: 'north',
    deadlineMs: roundDurationMs,
  };
}

/** Assigns one task per active slot. Returns a map from slot to assignment. */
export function assignTasks(
  activeSlots: readonly number[],
  roundId: number,
  roundDurationMs: number,
): Map<number, TaskAssignment> {
  const valid = [...new Set(activeSlots)]
    .filter((slot) => Number.isInteger(slot) && slot >= 1 && slot <= 4)
    .sort((a, b) => a - b);

  const count = spotCount();
  const start = (((roundId - 1) % count) + count) % count;
  const tasks = new Map<number, TaskAssignment>();
  valid.forEach((slot, i) => {
    tasks.set(slot, makeTask((start + i) % count, roundId, roundDurationMs));
  });
  return tasks;
}
