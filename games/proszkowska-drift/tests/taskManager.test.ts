import { describe, expect, it } from 'vitest';
import { CAR_SIZE, spotRect, spotFacingDeg } from '../src/map/mfdMap';
import { TaskManager, type CarSample, type TaskResult } from '../src/tasks/taskManager';

/** Parked cars: centered in each assigned spot, facing the spot. */
function parkedCars(manager: TaskManager, speed: number): Map<number, CarSample> {
  const cars = new Map<number, CarSample>();
  for (const slot of [1, 2, 3, 4]) {
    const task = manager.getTask(slot);
    if (task === undefined) continue;
    cars.set(slot, {
      position: { x: task.spotRect.x + task.spotRect.width / 2, y: task.spotRect.y + task.spotRect.height / 2 },
      rotation: (spotFacingDeg(task.spotIndex) * Math.PI) / 180,
      speed,
    });
  }
  return cars;
}

describe('TaskManager lifecycle (D-38)', () => {
  it('starts one exclusive task per connected slot', () => {
    const manager = new TaskManager();
    manager.startRound([1, 2, 3, 4], 1, 180_000, 0);
    manager.setRunning(true, 0);
    expect(manager.taskCount()).toBe(4);
    expect(manager.getTask(4)?.spotLabel).not.toBe(manager.getTask(1)?.spotLabel);
  });

  it('completes parked cars after the hold time, once each, with collisions counted', () => {
    const manager = new TaskManager();
    manager.startRound([1, 2, 3, 4], 1, 180_000, 0);
    manager.setRunning(true, 0);
    const completed: TaskResult[] = [];
    manager.onTaskCompleted = (result) => completed.push(result);
    manager.registerCollision(1);
    manager.registerCollision(1);
    manager.updateTasks(0.6, parkedCars(manager, 0), 12_000);
    expect(completed).toHaveLength(4);
    const first = completed.find((r) => r.slot === 1);
    expect(first?.collisions).toBe(2);
    expect(completed.find((r) => r.slot === 2)?.collisions).toBe(0);
    expect(first?.completionMs).toBe(12_000);

    manager.updateTasks(0.6, parkedCars(manager, 0), 13_000);
    expect(completed).toHaveLength(4);
    manager.registerCollision(1);
    expect(manager.getTask(1)?.collisions).toBe(2);
  });

  it('ignores collisions while the round is not running', () => {
    const manager = new TaskManager();
    manager.startRound([1], 1, 180_000, 0);
    manager.registerCollision(1);
    expect(manager.getTask(1)?.collisions).toBe(0);
    manager.setRunning(true, 0);
    manager.registerCollision(1);
    manager.setRunning(false, 1_000);
    manager.registerCollision(1);
    expect(manager.getTask(1)?.collisions).toBe(1);
  });

  it('leaving the spot or speeding up prevents completion', () => {
    const manager = new TaskManager();
    manager.startRound([1], 3, 180_000, 0);
    manager.setRunning(true, 0);
    const done: number[] = [];
    manager.onTaskCompleted = (result) => done.push(result.slot);
    manager.updateTasks(0.2, parkedCars(manager, 0), 300);
    manager.updateTasks(0.2, parkedCars(manager, 100), 600);
    expect(done).toEqual([]);
  });

  it('a fast roll through the spot does not complete', () => {
    const manager = new TaskManager();
    manager.startRound([2], 1, 180_000, 0);
    manager.setRunning(true, 0);
    const done: number[] = [];
    manager.onTaskCompleted = (result) => done.push(result.slot);
    manager.updateTasks(0.6, parkedCars(manager, 100), 600);
    expect(done).toEqual([]);
  });

  it('a disconnected car keeps its task but does not complete until reconnected', () => {
    const manager = new TaskManager();
    manager.startRound([1, 2], 1, 180_000, 0);
    manager.setRunning(true, 0);
    manager.setSlotConnected(2, false);
    const done: number[] = [];
    manager.onTaskCompleted = (result) => done.push(result.slot);
    manager.updateTasks(0.6, parkedCars(manager, 0), 600);
    expect(done).toEqual([1]);
    expect(manager.getTask(2)).toBeDefined();
    manager.setSlotConnected(2, true);
    manager.updateTasks(0.6, parkedCars(manager, 0), 1_200);
    expect(done).toEqual([1, 2]);
  });

  it('a kicked slot releases its spot and only that slot', () => {
    const manager = new TaskManager();
    manager.startRound([1, 2], 1, 180_000, 0);
    manager.releaseSlot(2);
    expect(manager.getTask(2)).toBeUndefined();
    expect(manager.taskCount()).toBe(1);
  });

  it('no completion is detected while paused', () => {
    const manager = new TaskManager();
    manager.startRound([1], 1, 180_000, 0);
    manager.setRunning(false, 0);
    const done: number[] = [];
    manager.onTaskCompleted = (result) => done.push(result.slot);
    manager.updateTasks(0.6, parkedCars(manager, 0), 600);
    expect(done).toEqual([]);
  });

  it('paused time is excluded from the completion duration', () => {
    const manager = new TaskManager();
    manager.startRound([1], 1, 180_000, 1_000);
    manager.setRunning(true, 1_000);
    const results: TaskResult[] = [];
    manager.onTaskCompleted = (result) => results.push(result);
    manager.updateTasks(0.2, parkedCars(manager, 0), 1_300);
    manager.setRunning(false, 1_300);
    manager.setRunning(true, 5_300);
    manager.updateTasks(0.5, parkedCars(manager, 0), 5_800);
    expect(results.map((r) => r.slot)).toEqual([1]);
    expect(results[0]?.completionMs).toBe(800);
  });

  it('emits live collision counts', () => {
    const manager = new TaskManager();
    manager.startRound([1], 1, 180_000, 0);
    manager.setRunning(true, 0);
    const events: [number, number][] = [];
    manager.onCollisionsChanged = (slot, count) => events.push([slot, count]);
    manager.registerCollision(1);
    manager.registerCollision(1);
    expect(events).toEqual([
      [1, 1],
      [1, 2],
    ]);
    expect(manager.getTask(1)?.collisions).toBe(2);
  });

  it('uses the spot geometry from the map for the car rectangle check', () => {
    expect(CAR_SIZE).toEqual({ width: 73.75, height: 32.5 });
    expect(spotRect(0).width).toBe(96);
  });
});
