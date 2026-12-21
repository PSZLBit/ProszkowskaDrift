import type { SlotInfo } from '@pd/protocol';
import { describe, expect, it } from 'vitest';
import { DriftSession } from '../../src/host/driftSession';
import { COLLISION_BUZZ_MS } from '../../src/host/feedback';
import { fakeHostSdk } from './fakeHostSdk';

function setup(options: Parameters<typeof fakeHostSdk>[0] = {}, roundLengthMs = 180_000) {
  const fake = fakeHostSdk(options);
  let now = 1000;
  const session = new DriftSession({ sdk: fake.sdk, roundLengthMs, now: () => now });
  session.start();
  return {
    ...fake,
    session,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

function connected(slot: number) {
  return { slot, label: `P${slot}`, color: '#fff', connected: true, reserved: true };
}

describe('DriftSession: players and input', () => {
  it('takes the connected players at start', () => {
    const h = setup({ slots: [connected(1), { ...connected(2), connected: false }] });
    expect(h.session.controller.activeSlots()).toEqual([1]);
  });

  it('follows joins and leaves', () => {
    const h = setup();
    h.join(2);
    expect(h.session.controller.activeSlots()).toEqual([2]);
    h.leave(2);
    expect(h.session.controller.activeSlots()).toEqual([]);
  });

  it('turns room input into car input for the slot', () => {
    const h = setup();
    h.join(1);
    h.emit('input', { slot: 1, seq: 1, axes: {}, buttons: { forward: true, left: true } });
    expect(h.session.input(1)).toEqual({ steer: -1, throttle: 1 });
    expect(h.session.input(2)).toEqual({ steer: 0, throttle: 0 });
  });

  it('accepts a new sequence after a reconnect', () => {
    const h = setup();
    h.join(1);
    h.emit('input', { slot: 1, seq: 9, axes: {}, buttons: { forward: true } });
    h.join(1);
    h.emit('input', { slot: 1, seq: 1, axes: {}, buttons: { reverse: true } });
    expect(h.session.input(1)).toEqual({ steer: 0, throttle: -1 });
  });

  it('returns neutral input once a sample is stale', () => {
    const h = setup();
    h.join(1);
    h.emit('input', { slot: 1, seq: 1, axes: {}, buttons: { forward: true } });
    h.advance(600);
    expect(h.session.input(1)).toEqual({ steer: 0, throttle: 0 });
  });
});

describe('DriftSession: round phases', () => {
  it('reports playing with the round id and tells each player their spot', () => {
    const h = setup({}, 60_000);
    h.join(1);
    h.join(2);
    h.emit('host_command', { command: 'start', roundId: 3 });
    expect(h.phases).toEqual([{ phase: 'playing', roundId: 3, timeLeftMs: 60_000 }]);
    const spots = h.toPlayer.map(({ slot, payload }) => [slot, payload['status']]);
    expect(spots).toHaveLength(2);
    for (const [slot, status] of spots) {
      expect(status).toBe(`Park in ${h.session.controller.tasks.getTask(slot as number)?.spotLabel}`);
    }
  });

  it('reports pause, resume, and reset, and clears the phone status on reset', () => {
    const h = setup();
    h.join(1);
    h.emit('host_command', { command: 'start', roundId: 1 });
    h.emit('host_command', { command: 'pause' });
    h.emit('host_command', { command: 'resume' });
    h.emit('host_command', { command: 'reset' });
    expect(h.phases.map((update) => [update.phase, update.roundId])).toEqual([
      ['playing', 1],
      ['paused', 1],
      ['playing', 1],
      ['ready', 0],
    ]);
    expect(h.broadcasts).toEqual([{ status: '' }]);
  });

  it('reports results and sends each player their rank when the round expires', () => {
    const h = setup({}, 5_000);
    h.join(1);
    h.join(2);
    h.emit('host_command', { command: 'start', roundId: 1 });
    h.toPlayer.length = 0;
    h.session.controller.update(6, new Map());
    expect(h.phases.at(-1)).toEqual({ phase: 'results', roundId: 1, timeLeftMs: 0 });
    expect(h.toPlayer.map(({ slot, payload }) => [slot, payload['status']])).toEqual([
      [1, '1st · 0 pts'],
      [2, '2nd · 0 pts'],
    ]);
  });

  it('reports results again when the room pauses a round that already ended here', () => {
    const h = setup({}, 5_000);
    h.join(1);
    h.emit('host_command', { command: 'start', roundId: 1 });
    h.session.controller.update(6, new Map());
    h.emit('host_command', { command: 'pause' });
    expect(h.session.controller.phase).toBe('results');
    expect(h.phases.at(-1)).toEqual({ phase: 'results', roundId: 1, timeLeftMs: 0 });
  });

  it('sends the points to a player who parks', () => {
    const h = setup();
    h.join(1);
    h.join(2);
    h.emit('host_command', { command: 'start', roundId: 1 });
    h.toPlayer.length = 0;
    const task = h.session.controller.tasks.getTask(1)!;
    const sample = {
      position: { x: task.spotRect.x + task.spotRect.width / 2, y: task.spotRect.y + task.spotRect.height / 2 },
      rotation: (task.spotFacingDeg * Math.PI) / 180,
      speed: 0,
    };
    for (let i = 0; i < 120; i++) {
      h.session.controller.update(1 / 60, new Map([[1, sample]]));
    }
    const parked = h.toPlayer.find(({ slot }) => slot === 1);
    expect(parked?.payload['status']).toMatch(/^Parked! \+\d+$/);
    expect(parked?.payload['vibrate']).toEqual([80, 40, 80, 40, 160]);
  });

  it('tells a player who rejoins mid-round their spot again', () => {
    const h = setup();
    h.join(1);
    h.emit('host_command', { command: 'start', roundId: 1 });
    h.leave(1);
    h.toPlayer.length = 0;
    h.join(1);
    const spot = h.session.controller.tasks.getTask(1)!.spotLabel;
    expect(h.toPlayer).toEqual([{ slot: 1, payload: { status: `Park in ${spot}` } }]);
  });

  it('tells a player who rejoins during the results their rank', () => {
    const h = setup({}, 5_000);
    h.join(1);
    h.join(2);
    h.emit('host_command', { command: 'start', roundId: 1 });
    h.session.controller.update(6, new Map());
    h.leave(2);
    h.toPlayer.length = 0;
    h.join(2);
    expect(h.toPlayer).toEqual([{ slot: 2, payload: { status: '2nd · 0 pts' } }]);
  });

  it('sends nothing to a player who joins between rounds', () => {
    const h = setup();
    h.join(1);
    expect(h.toPlayer).toEqual([]);
  });

  it('resets a round left running by a host page reload', () => {
    const h = setup({ slots: [connected(1)], phase: 'playing' });
    expect(h.phases).toEqual([{ phase: 'ready', roundId: 0 }]);
    expect(h.broadcasts).toEqual([{ status: '' }]);
  });

  it('reports nothing at start in a fresh room', () => {
    const h = setup();
    expect(h.phases).toEqual([]);
  });
});

describe('DriftSession: host page reconnect', () => {
  it('reports the results and ranks of a round that ended while the host was offline', () => {
    const h = setup({}, 5_000);
    h.join(1);
    h.join(2);
    h.emit('host_command', { command: 'start', roundId: 1 });
    h.disconnect();
    h.session.controller.update(6, new Map());
    h.reconnect({ phase: 'playing', roundId: 1 });
    expect(h.phases.at(-1)).toEqual({ phase: 'results', roundId: 1, timeLeftMs: 0 });
    expect(h.toPlayer.slice(-2).map(({ slot, payload }) => [slot, payload['status']])).toEqual([
      [1, '1st · 0 pts'],
      [2, '2nd · 0 pts'],
    ]);
  });

  it('follows a pause the room made while the host was offline', () => {
    const h = setup();
    h.join(1);
    h.emit('host_command', { command: 'start', roundId: 1 });
    h.disconnect();
    h.reconnect({ phase: 'paused', roundId: 1 });
    expect(h.session.controller.phase).toBe('paused');
    expect(h.phases.at(-1)).toMatchObject({ phase: 'paused', roundId: 1 });
  });

  it('ends a round the room reset while the host was offline', () => {
    const h = setup({}, 5_000);
    h.join(1);
    h.emit('host_command', { command: 'start', roundId: 1 });
    h.disconnect();
    h.reconnect({ phase: 'ready', roundId: 0 });
    expect(h.session.controller.phase).toBe('ready');
    expect(h.phases.at(-1)).toEqual({ phase: 'ready', roundId: 0 });
    expect(h.broadcasts.at(-1)).toEqual({ status: '' });
    h.session.controller.update(6, new Map());
    expect(h.phases.at(-1)).toEqual({ phase: 'ready', roundId: 0 });
  });

  it('reports nothing on a reconnect between rounds', () => {
    const h = setup();
    h.join(1);
    h.emit('host_command', { command: 'start', roundId: 1 });
    h.emit('host_command', { command: 'reset' });
    const reported = h.phases.length;
    h.disconnect();
    h.reconnect({ phase: 'ready', roundId: 0 });
    expect(h.phases).toHaveLength(reported);
  });

  it('takes players who left or joined while the host was offline', () => {
    const h = setup();
    h.join(1);
    h.join(2);
    h.disconnect();
    const slots = h.sdk.players() as SlotInfo[];
    slots.find((entry) => entry.slot === 2)!.connected = false;
    slots.push(connected(3));
    h.reconnect({ phase: 'ready', roundId: 0 });
    expect(h.session.controller.activeSlots()).toEqual([1, 3]);
  });

  it('reports nothing when the room already has the game phase', () => {
    const h = setup();
    h.join(1);
    h.emit('host_command', { command: 'start', roundId: 1 });
    const reported = h.phases.length;
    h.disconnect();
    h.reconnect({ phase: 'playing', roundId: 1 });
    expect(h.phases).toHaveLength(reported);
  });
});

describe('DriftSession: collisions', () => {
  it('buzzes a player at most once per window while playing', () => {
    const h = setup();
    h.join(1);
    h.emit('host_command', { command: 'start', roundId: 1 });
    h.toPlayer.length = 0;
    h.session.controller.handleCollision(1);
    h.session.controller.handleCollision(1);
    h.advance(COLLISION_BUZZ_MS);
    h.session.controller.handleCollision(1);
    expect(h.toPlayer).toEqual([
      { slot: 1, payload: { vibrate: [40] } },
      { slot: 1, payload: { vibrate: [40] } },
    ]);
  });
});

describe('DriftSession: debug round', () => {
  it('runs without reporting to the room while nobody is connected', () => {
    const h = setup();
    expect(h.session.controller.toggleDebugDrive()).toBe(true);
    expect(h.session.controller.phase).toBe('playing');
    h.session.controller.handleCollision(1);
    expect(h.phases).toEqual([]);
    expect(h.toPlayer).toEqual([]);
  });

  it('is refused while a player is connected', () => {
    const h = setup({ slots: [connected(1)] });
    expect(h.session.controller.toggleDebugDrive()).toBe(false);
  });

  it('stops when a player joins', () => {
    const h = setup();
    h.session.controller.toggleDebugDrive();
    h.join(2);
    expect(h.session.controller.isDebugDrive()).toBe(false);
    expect(h.session.controller.phase).toBe('ready');
    expect(h.session.controller.activeSlots()).toEqual([2]);
  });
});

describe('DriftSession: dispose', () => {
  it('drops its room listeners', () => {
    const h = setup();
    expect(h.listenerCount()).toBeGreaterThan(0);
    h.session.dispose();
    expect(h.listenerCount()).toBe(0);
  });
});
