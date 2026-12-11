import { describe, expect, it } from 'vitest';
import { assignTasks, taskIdFor } from '../src/tasks/taskAssignment';

describe('task assignment (D-38)', () => {
  it('gives four active slots four exclusive spots in slot order', () => {
    const round1 = assignTasks([1, 2, 3, 4], 1, 180_000);
    expect(round1.size).toBe(4);
    const labels = [1, 2, 3, 4].map((slot) => round1.get(slot)?.spotLabel).sort();
    expect(labels).toEqual(['A-01', 'A-02', 'A-03', 'A-04']);
    expect(round1.get(1)?.spotIndex).toBe(0);
    expect(round1.get(1)?.taskId).toBe(11);
    expect(round1.get(4)?.taskId).toBe(14);
  });

  it('rotates the starting spot per round and wraps around', () => {
    const round2 = assignTasks([1, 2, 3, 4], 2, 180_000);
    expect(round2.get(1)?.spotIndex).toBe(1);
    expect(round2.get(4)?.spotIndex).toBe(0);
  });

  it('keeps spots exclusive for partial rounds', () => {
    const partial = assignTasks([1, 3], 1, 180_000);
    expect(partial.size).toBe(2);
    expect(partial.get(1)?.spotIndex).not.toBe(partial.get(3)?.spotIndex);
  });

  it('assigns nothing for an empty list or out-of-range slots', () => {
    expect(assignTasks([], 1, 180_000).size).toBe(0);
    expect(assignTasks([0, 5], 1, 180_000).size).toBe(0);
  });

  it('assigns a duplicate slot once', () => {
    expect(assignTasks([2, 2, 1], 1, 180_000).size).toBe(2);
  });

  it('uses the baseline hint and the round duration as deadline', () => {
    const round1 = assignTasks([1], 1, 180_000);
    expect(round1.get(1)?.hint).toBe('north');
    expect(round1.get(1)?.deadlineMs).toBe(180_000);
  });

  it('builds the task id from round and spot', () => {
    expect(taskIdFor(1, 0)).toBe(11);
    expect(taskIdFor(2, 3)).toBe(24);
  });
});
