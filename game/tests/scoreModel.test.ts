import { describe, expect, it } from 'vitest';
import {
  ScoreModel,
  computeAngleScore,
  computeCenterScore,
  computePenalty,
  computeTimeScore,
  ratingFor,
} from '../src/scoring/scoreModel';

describe('score formulas (MFD baseline)', () => {
  it('time score follows the 100 -> 10 curve with a floor', () => {
    expect(computeTimeScore(0)).toBe(100);
    expect(computeTimeScore(12_400)).toBe(63);
    expect(computeTimeScore(18_900)).toBe(44);
    expect(computeTimeScore(30_000)).toBe(10);
    expect(computeTimeScore(60_000)).toBe(10);
  });

  it('center score is 20 at the center and 0 at half a bay', () => {
    expect(computeCenterScore(0)).toBe(20);
    expect(computeCenterScore(48)).toBe(0);
  });

  it('angle score is full up to 10 degrees and zero from 35 degrees', () => {
    expect(computeAngleScore(0)).toBe(20);
    expect(computeAngleScore(10)).toBe(20);
    expect(computeAngleScore(35)).toBe(0);
  });

  it('penalty is 10 per hit with a cap of 30', () => {
    expect(computePenalty(0)).toBe(0);
    expect(computePenalty(1)).toBe(10);
    expect(computePenalty(9)).toBe(30);
  });

  it('rating thresholds', () => {
    expect(ratingFor(40)).toBe('perfect');
    expect(ratingFor(25)).toBe('great');
    expect(ratingFor(15)).toBe('good');
    expect(ratingFor(0)).toBe('parked');
  });
});

describe('ScoreModel', () => {
  it('registers only slots 1-4 and scores unfinished players zero', () => {
    const scores = new ScoreModel();
    expect(scores.register(0)).toBe(false);
    expect(scores.register(5)).toBe(false);
    expect(scores.register(1)).toBe(true);
    expect(scores.total(1)).toBe(0);
    expect(scores.tasksCompleted(1)).toBe(0);
    expect(scores.total(99)).toBe(0);
    expect(scores.recordCompletion(99, 1, 1000, 0, 0, 0)).toBe(false);
  });

  it('reproduces the worked examples 103 and 74', () => {
    const scores = new ScoreModel();
    scores.register(1);
    scores.register(2);
    scores.register(3);
    expect(scores.recordCompletion(2, 12, 12_400, 0, 0, 0)).toBe(true);
    expect(scores.recordCompletion(1, 11, 18_900, 0, 0, 1)).toBe(true);
    expect(scores.total(2)).toBe(103);
    expect(scores.total(1)).toBe(74);
    expect(scores.recordCompletion(2, 12, 13_000, 0, 0, 0)).toBe(false);
    expect(scores.total(2)).toBe(103);
    expect(scores.ranking()).toEqual([2, 1, 3]);
    expect(scores.winnerSlot()).toBe(2);
  });

  it('ranks unfinished players by slot and reports no winner', () => {
    const scores = new ScoreModel();
    scores.register(1);
    scores.register(2);
    expect(scores.ranking()).toEqual([1, 2]);
    expect(scores.winnerSlot()).toBe(0);
  });

  it('builds the task_result payload for a completed slot only', () => {
    const scores = new ScoreModel();
    scores.register(2);
    scores.register(3);
    scores.recordCompletion(2, 12, 12_400, 0, 0, 0);
    expect(scores.taskResultPayload(2)).toEqual({
      taskId: 12,
      points: 103,
      timeScore: 63,
      precisionScore: 40,
      collisionPenalty: 0,
      rating: 'perfect',
      totalScore: 103,
    });
    expect(scores.taskResultPayload(3)).toBeNull();
  });

  it('builds the round_result payload in rank order for every slot', () => {
    const scores = new ScoreModel();
    scores.register(1);
    scores.register(2);
    scores.register(3);
    scores.recordCompletion(2, 12, 12_400, 0, 0, 0);
    scores.recordCompletion(1, 11, 18_900, 0, 0, 1);
    expect(scores.roundResultPayload(7)).toEqual({
      roundId: 7,
      winnerSlot: 2,
      scores: [
        { slot: 2, score: 103, tasks: 1, collisions: 0 },
        { slot: 1, score: 74, tasks: 1, collisions: 1 },
        { slot: 3, score: 0, tasks: 0, collisions: 0 },
      ],
    });
  });

  it('breaks equal scores by fewer collisions', () => {
    const scores = new ScoreModel();
    scores.register(1);
    scores.register(2);
    scores.recordCompletion(1, 11, 5_000, 0, 0, 1);
    scores.recordCompletion(2, 12, 5_000, 0, 0, 0);
    expect(scores.ranking()).toEqual([2, 1]);
  });

  it('ranks a higher score above a faster completion', () => {
    const scores = new ScoreModel();
    scores.register(1);
    scores.register(2);
    scores.recordCompletion(1, 11, 9_000, 0, 0, 0);
    scores.recordCompletion(2, 12, 9_000, 24, 20, 1);
    // Slot 1: time 73 + precision 40 = 113. Slot 2: time 73 + center 10 +
    // angle 12 - 10 = 85.
    expect(scores.total(1)).toBe(113);
    expect(scores.total(2)).toBe(85);
    expect(scores.ranking()).toEqual([1, 2]);
  });

  it('lets a completed task with zero points outrank unfinished players', () => {
    const scores = new ScoreModel();
    scores.register(1);
    scores.register(2);
    scores.register(3);
    scores.recordCompletion(3, 13, 29_000, 47, 34, 9);
    expect(scores.total(3)).toBe(0);
    expect(scores.tasksCompleted(3)).toBe(1);
    expect(scores.ranking()[0]).toBe(3);
  });

  it('rejects invalid measurements', () => {
    const scores = new ScoreModel();
    scores.register(1);
    expect(scores.recordCompletion(1, 11, -5, 0, 0, 0)).toBe(false);
    expect(scores.recordCompletion(1, 11, 1_000, Number.POSITIVE_INFINITY, 0, 0)).toBe(false);
    expect(scores.recordCompletion(1, 11, 1_000, 0, Number.NaN, 0)).toBe(false);
    expect(scores.recordCompletion(1, 11, 1_000, 0, 0, -1)).toBe(false);
    expect(scores.total(1)).toBe(0);
  });

  it('removes a kicked slot from results', () => {
    const scores = new ScoreModel();
    scores.register(1);
    scores.register(2);
    scores.recordCompletion(1, 11, 5_000, 0, 0, 0);
    scores.unregister(2);
    expect(scores.hasPlayer(2)).toBe(false);
    expect(scores.ranking()).toEqual([1]);
  });

  it('records live hits for unfinished slots and freezes them on completion', () => {
    const scores = new ScoreModel();
    scores.register(1);
    scores.register(2);
    scores.register(3);
    expect(scores.setCollisions(1, 2)).toBe(true);
    expect(scores.setCollisions(2, 0)).toBe(true);
    expect(scores.collisions(1)).toBe(2);
    expect(scores.setCollisions(9, 1)).toBe(false);
    expect(scores.setCollisions(1, -1)).toBe(false);
    scores.setCollisions(3, 1);
    // Both unfinished: fewer hits first, then the lower slot.
    expect(scores.ranking()).toEqual([2, 3, 1]);
    expect(scores.recordCompletion(1, 11, 5_000, 0, 0, 2)).toBe(true);
    expect(scores.setCollisions(1, 5)).toBe(false);
    expect(scores.collisions(1)).toBe(2);
  });
});
