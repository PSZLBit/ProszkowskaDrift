import { describe, expect, it } from 'vitest';
import { hostKeyCommand, RoundController } from '../src/round/roundController';
import type { CarSample } from '../src/tasks/taskManager';
import { rectCenter } from '../src/geometry/geometry';
import { DEFAULT_ROUND_LENGTH_MS } from '../src/round/roundClock';

interface Sent {
  type: string;
  data: Record<string, unknown>;
}

function harness(options: { connected?: boolean } = {}) {
  const sent: Sent[] = [];
  const notices: string[] = [];
  const clock = { now: 0 };
  const connected = options.connected ?? true;
  const controller = new RoundController({
    now: () => clock.now,
    send: (type, data) => {
      sent.push({ type, data });
      return connected;
    },
    isConnected: () => connected,
  });
  controller.onNotice = (text) => notices.push(text);
  return {
    c: controller,
    sent,
    notices,
    at: (ms: number) => {
      clock.now = ms;
    },
  };
}

/** A car sitting still in the middle of the slot's assigned spot, facing the spot. */
function parkedCars(c: RoundController, slots: number[]): Map<number, CarSample> {
  const cars = new Map<number, CarSample>();
  for (const slot of slots) {
    const task = c.tasks.getTask(slot);
    if (task === undefined) continue;
    cars.set(slot, {
      position: rectCenter(task.spotRect),
      rotation: (task.spotFacingDeg * Math.PI) / 180,
      speed: 0,
    });
  }
  return cars;
}

describe('round start and configuration', () => {
  it('starts with a valid server roundId and assigns one task per active slot', () => {
    const h = harness();
    h.c.slotJoined(1);
    h.c.slotJoined(2);
    h.c.hostCommand('start', 0, 5);
    expect(h.c.phase).toBe('playing');
    expect(h.c.roundId).toBe(5);
    expect(h.c.tasks.taskCount()).toBe(2);
    expect(h.c.clock.phase).toBe(1);
  });

  it('ignores a start without a valid roundId', () => {
    const h = harness();
    h.c.slotJoined(1);
    h.c.hostCommand('start', 0, 0);
    expect(h.c.phase).toBe('attract');
    expect(h.c.tasks.taskCount()).toBe(0);
  });

  it('uses the configured round length for the clock', () => {
    const h = harness();
    h.c.configure(90_000);
    h.c.slotJoined(1);
    h.c.hostCommand('start', 0, 1);
    expect(h.c.remainingMs()).toBe(90_000);
  });

  it('counts the clock down only while playing', () => {
    const h = harness();
    h.c.configure(10_000);
    h.c.slotJoined(1);
    h.c.hostCommand('start', 0, 1);
    h.c.update(2, new Map());
    expect(h.c.remainingMs()).toBe(8_000);
    h.c.hostCommand('pause', 0, 0);
    h.c.update(5, new Map());
    expect(h.c.remainingMs()).toBe(8_000);
  });

  it('reports the remaining time with the playing phase while a round runs', () => {
    const h = harness();
    h.c.configure(10_000);
    h.c.slotJoined(1);
    h.c.hostCommand('start', 0, 1);
    expect(h.sent.some((m) => m.type === 'phase' && m.data['timeLeftMs'] === 10_000)).toBe(true);
  });
});

describe('task completion and early finish', () => {
  it('sends task_result and a notice when a slot parks', () => {
    const h = harness();
    h.c.slotJoined(1);
    h.c.hostCommand('start', 0, 1);
    h.c.update(0.5, parkedCars(h.c, [1]));
    const result = h.sent.find((m) => m.type === 'task_result');
    expect(result?.data['slot']).toBe(1);
    expect(h.notices).toEqual(['P1 parked!']);
    expect(h.c.scores.tasksCompleted(1)).toBe(1);
  });

  it('keeps the round running until every connected slot has parked', () => {
    const h = harness();
    h.c.slotJoined(1);
    h.c.slotJoined(2);
    h.c.hostCommand('start', 0, 1);
    h.c.update(0.5, parkedCars(h.c, [1]));
    expect(h.c.phase).toBe('playing');
    h.c.update(0.5, parkedCars(h.c, [2]));
    expect(h.c.phase).toBe('results');
    expect(h.sent.some((m) => m.type === 'round_result')).toBe(true);
    expect(h.sent.find((m) => m.type === 'phase' && m.data['phase'] === 'results')?.data['timeLeftMs']).toBe(0);
  });

  it('a disconnected slot does not block the early finish', () => {
    const h = harness();
    h.c.slotJoined(1);
    h.c.slotJoined(2);
    h.c.hostCommand('start', 0, 1);
    h.c.update(0.5, parkedCars(h.c, [1]));
    h.c.slotLeft(2);
    expect(h.c.phase).toBe('results');
  });

  it('round_result lists the winner from completed tasks', () => {
    const h = harness();
    h.c.slotJoined(1);
    h.c.hostCommand('start', 0, 9);
    h.c.update(0.5, parkedCars(h.c, [1]));
    const round = h.sent.find((m) => m.type === 'round_result');
    expect(round?.data['roundId']).toBe(9);
    expect(round?.data['winnerSlot']).toBe(1);
    expect(h.c.winnerLine()).toBe('Winner: P1');
  });

  it('ends the round when the clock expires', () => {
    const h = harness();
    h.c.configure(1_000);
    h.c.slotJoined(1);
    h.c.hostCommand('start', 0, 1);
    h.c.update(1, new Map());
    expect(h.c.phase).toBe('results');
    expect(h.c.remainingMs()).toBe(0);
    expect(h.sent.some((m) => m.type === 'round_result')).toBe(true);
  });

  it('shows the result line with the parked time in seconds', () => {
    const h = harness();
    h.c.slotJoined(1);
    h.c.hostCommand('start', 0, 1);
    h.at(4_000);
    h.c.update(0.5, parkedCars(h.c, [1]));
    expect(h.c.resultLines()[0]).toMatch(/^1\. P1 {3}\d+ {3}Parked {3}0 hits {3}4\.0 s$/);
  });
});

describe('pause, resume, reset, end, kick', () => {
  it('excludes paused time from the completion time', () => {
    const h = harness();
    h.c.slotJoined(1);
    h.at(0);
    h.c.hostCommand('start', 0, 1);
    h.at(10_000);
    h.c.hostCommand('pause', 0, 0);
    h.at(30_000);
    h.c.hostCommand('resume', 0, 0);
    h.at(31_000);
    h.c.update(0.5, parkedCars(h.c, [1]));
    expect(h.c.scores.completionTimeMs(1)).toBe(11_000);
  });

  it('pausing stops task progress until resume', () => {
    const h = harness();
    h.c.slotJoined(1);
    h.c.hostCommand('start', 0, 1);
    h.c.hostCommand('pause', 0, 0);
    h.c.update(0.5, parkedCars(h.c, [1]));
    expect(h.c.scores.tasksCompleted(1)).toBe(0);
    expect(h.c.stateText()).toBe('Paused');
  });

  it('reset returns to ready and clears the round', () => {
    const h = harness();
    h.c.configure(90_000);
    h.c.slotJoined(1);
    h.c.hostCommand('start', 0, 1);
    h.c.hostCommand('reset', 0, 0);
    expect(h.c.phase).toBe('ready');
    expect(h.c.tasks.taskCount()).toBe(0);
    expect(h.c.scores.hasPlayer(1)).toBe(false);
    expect(h.c.remainingMs()).toBe(90_000);
  });

  it('end clears the active slots and the round', () => {
    const h = harness();
    h.c.slotJoined(1);
    h.c.hostCommand('start', 0, 1);
    h.c.hostCommand('end', 0, 0);
    expect(h.c.phase).toBe('ended');
    expect(h.c.activeSlots()).toEqual([]);
    expect(h.c.tasks.taskCount()).toBe(0);
  });

  it('kick removes the slot from the task, the scores, and the board', () => {
    const h = harness();
    h.c.slotJoined(1);
    h.c.slotJoined(2);
    h.c.hostCommand('start', 0, 1);
    h.c.hostCommand('kick', 2, 0);
    expect(h.c.tasks.getTask(2)).toBeUndefined();
    expect(h.c.scores.hasPlayer(2)).toBe(false);
    expect(h.c.activeSlots()).toEqual([1]);
    expect(h.c.boardRows().map((r) => r.slot)).toEqual([1]);
  });
});

describe('kick during a round', () => {
  it('ends the round early when the remaining joined slots have all parked', () => {
    const h = harness();
    h.c.slotJoined(1);
    h.c.slotJoined(2);
    h.c.hostCommand('start', 0, 1);
    h.c.update(0.5, parkedCars(h.c, [1]));
    expect(h.c.phase).toBe('playing');
    h.c.hostCommand('kick', 2, 0);
    expect(h.c.phase).toBe('results');
  });
});

describe('scoreboard', () => {
  it('counts live collisions on an unfinished task', () => {
    const h = harness();
    h.c.slotJoined(1);
    h.c.hostCommand('start', 0, 1);
    h.c.handleCollision(1);
    h.c.handleCollision(1);
    const row = h.c.boardRows().find((r) => r.slot === 1);
    expect(row?.hits).toBe(2);
    expect(row?.status).toBe(h.c.tasks.getTask(1)?.spotLabel);
  });

  it('shows Reconnecting for a registered slot that left mid-round', () => {
    const h = harness();
    h.c.slotJoined(1);
    h.c.hostCommand('start', 0, 1);
    h.c.slotLeft(1);
    expect(h.c.boardRows().find((r) => r.slot === 1)?.status).toBe('Reconnecting');
  });

  it('shows Parked after completion', () => {
    const h = harness();
    h.c.slotJoined(1);
    h.c.slotJoined(2);
    h.c.hostCommand('start', 0, 1);
    h.c.update(0.5, parkedCars(h.c, [1]));
    expect(h.c.boardRows().find((r) => r.slot === 1)?.status).toBe('Parked');
  });

  it('uses the state line text for each phase', () => {
    const h = harness();
    expect(h.c.stateText()).toBe('Press Enter to start');
    h.c.slotJoined(1);
    h.c.hostCommand('start', 0, 1);
    expect(h.c.stateText()).toBe('Drive to your spot');
  });
});

describe('connection loss', () => {
  it('returns to attract and clears the round, as the server does', () => {
    const h = harness();
    h.c.slotJoined(1);
    h.c.slotJoined(2);
    h.c.hostCommand('start', 0, 5);
    h.c.connectionLost();
    expect(h.c.phase).toBe('attract');
    expect(h.c.roundId).toBe(0);
    expect(h.c.activeSlots()).toEqual([]);
    expect(h.c.tasks.taskCount()).toBe(0);
    expect(h.c.boardRows()).toEqual([]);
    expect(h.c.remainingMs()).toBe(DEFAULT_ROUND_LENGTH_MS);
  });

  it('does not send stale results when the old clock would have expired', () => {
    const h = harness();
    h.c.slotJoined(1);
    h.c.hostCommand('start', 0, 5);
    h.c.connectionLost();
    h.sent.length = 0;
    h.c.update(DEFAULT_ROUND_LENGTH_MS / 1000 + 1, new Map());
    expect(h.sent.filter((m) => m.type === 'round_result' || m.type === 'phase')).toEqual([]);
    expect(h.c.phase).toBe('attract');
  });

  it('accepts a new round after the server reconnects', () => {
    const h = harness();
    h.c.slotJoined(1);
    h.c.hostCommand('start', 0, 5);
    h.c.connectionLost();
    h.c.slotJoined(1);
    h.c.hostCommand('start', 0, 7);
    expect(h.c.phase).toBe('playing');
    expect(h.c.roundId).toBe(7);
    expect(h.c.tasks.taskCount()).toBe(1);
  });

  it('keeps an ended session ended, as the server does', () => {
    const h = harness();
    h.c.slotJoined(1);
    h.c.hostCommand('start', 0, 5);
    h.c.hostCommand('end', 0, 5);
    h.c.connectionLost();
    expect(h.c.phase).toBe('ended');
  });
});

describe('car collisions', () => {
  it('counts a fast bump hit as one collision', () => {
    const h = harness();
    h.c.slotJoined(1);
    h.c.hostCommand('start', 0, 1);
    h.c.handleCarStep(1, { collisionStarted: false, bumpHit: true });
    expect(h.c.tasks.getTask(1)?.collisions).toBe(1);
  });

  it('counts a contact and a bump in the same frame as two collisions', () => {
    const h = harness();
    h.c.slotJoined(1);
    h.c.hostCommand('start', 0, 1);
    h.c.handleCarStep(1, { collisionStarted: true, bumpHit: true });
    expect(h.c.tasks.getTask(1)?.collisions).toBe(2);
  });

  it('counts nothing when the step has no hit', () => {
    const h = harness();
    h.c.slotJoined(1);
    h.c.hostCommand('start', 0, 1);
    h.c.handleCarStep(1, { collisionStarted: false, bumpHit: false });
    expect(h.c.tasks.getTask(1)?.collisions).toBe(0);
  });
});

describe('debug drive (F12)', () => {
  it('is refused while connected', () => {
    const h = harness({ connected: true });
    expect(h.c.toggleDebugDrive()).toBe(false);
    expect(h.c.phase).toBe('attract');
  });

  it('starts a local round for slot 1 and returns to the lobby on the second toggle', () => {
    const h = harness({ connected: false });
    expect(h.c.toggleDebugDrive()).toBe(true);
    expect(h.c.phase).toBe('playing');
    expect(h.c.roundId).toBe(1);
    expect(h.c.activeSlots()).toEqual([1]);
    expect(h.c.toggleDebugDrive()).toBe(true);
    expect(h.c.phase).toBe('ready');
    expect(h.c.activeSlots()).toEqual([]);
    expect(h.c.tasks.taskCount()).toBe(0);
  });
});

describe('host keys (Enter, P, R)', () => {
  it('Enter starts from attract, ready, and results, and resumes when paused', () => {
    expect(hostKeyCommand('attract', 'Enter')).toBe('start');
    expect(hostKeyCommand('ready', 'Enter')).toBe('start');
    expect(hostKeyCommand('results', 'Enter')).toBe('start');
    expect(hostKeyCommand('paused', 'Enter')).toBe('resume');
    expect(hostKeyCommand('playing', 'Enter')).toBeNull();
    expect(hostKeyCommand('ended', 'Enter')).toBeNull();
  });

  it('P pauses while playing and resumes while paused', () => {
    expect(hostKeyCommand('playing', 'p')).toBe('pause');
    expect(hostKeyCommand('paused', 'p')).toBe('resume');
    expect(hostKeyCommand('attract', 'p')).toBeNull();
  });

  it('R resets while playing, paused, or showing results', () => {
    expect(hostKeyCommand('playing', 'r')).toBe('reset');
    expect(hostKeyCommand('paused', 'r')).toBe('reset');
    expect(hostKeyCommand('results', 'r')).toBe('reset');
    expect(hostKeyCommand('attract', 'r')).toBeNull();
  });
});
