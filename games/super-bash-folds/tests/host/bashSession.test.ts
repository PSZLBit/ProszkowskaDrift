import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FIGHTER_IDS } from '../../src/engine/roster';
import { BashSession, RESULTS_DELAY_MS, type BashView } from '../../src/host/bashSession';
import { fakeHostSdk } from './fakeHostSdk';

const FRAME = 1000 / 60;

function fakeView() {
  return {
    showIdle: vi.fn(),
    showSelect: vi.fn<BashView['showSelect']>(),
    showLoading: vi.fn(),
    load: vi.fn<BashView['load']>(async () => {}),
    beginMatch: vi.fn<BashView['beginMatch']>(),
    renamePlayer: vi.fn<BashView['renamePlayer']>(),
    drawMatch: vi.fn(),
    showResults: vi.fn<BashView['showResults']>(),
    showError: vi.fn(),
    setPaused: vi.fn(),
    sound: vi.fn(),
  } satisfies BashView;
}

function setup(connected: number[] = [1, 2], options: { phase?: 'playing'; seconds?: number } = {}) {
  const room = fakeHostSdk({ connected, ...(options.phase ? { phase: options.phase } : {}) });
  const view = fakeView();
  const session = new BashSession({ sdk: room.sdk, view, matchSeconds: options.seconds ?? 180, random: () => 0 });
  session.start();
  const command = (name: 'start' | 'pause' | 'resume' | 'reset' | 'end', roundId?: number) =>
    room.emit('host_command', { command: name, ...(roundId ? { roundId } : {}) });
  const run = (ms: number) => {
    for (let elapsed = 0; elapsed < ms; elapsed += FRAME) session.tick(FRAME);
  };
  /** Picks a fighter with both phones and waits for the match to begin. */
  const fight = async () => {
    command('start', 1);
    room.input(1, 0, 0, 'attack');
    if (connected.includes(2)) room.input(2, 0, 0, 'attack');
    session.tick(FRAME);
    room.input(1, 0, 0);
    if (connected.includes(2)) room.input(2, 0, 0);
    await vi.waitFor(() => expect(view.beginMatch).toHaveBeenCalled());
  };
  return { room, view, session, command, run, fight };
}

describe('BashSession', () => {
  let game: ReturnType<typeof setup>;
  beforeEach(() => {
    game = setup();
  });

  it('opens the round with the fighter select, playing so the phones can send input', () => {
    game.command('start', 1);
    expect(game.room.phases).toEqual([{ phase: 'playing', roundId: 1 }]);
    expect(game.session.stage).toBe('select');
    game.room.input(1, 1, 0);
    game.session.tick(FRAME);
    expect(game.view.showSelect.mock.lastCall![0].seat(0).cursor).toBe(1);
    expect(game.room.lastStatus(1)).toBe('Pick your fighter, then press Attack');
  });

  it('ignores a start without a round id', () => {
    game.command('start');
    expect(game.session.stage).toBe('idle');
  });

  it('starts the match with the picked fighters and moves a fighter with its phone', async () => {
    await game.fight();
    expect(game.session.stage).toBe('fight');
    const config = game.view.beginMatch.mock.lastCall![0];
    expect(config.players.map(({ fighter, cpu }) => [fighter, cpu])).toEqual([[FIGHTER_IDS[0], false], [FIGHTER_IDS[1], false]]);
    expect(game.room.lastStatus(1)).toMatch(/: 3 lives left$/);
    const before = game.session.snapshot()!.fighters.map(({ position }) => position.x);
    game.room.input(1, -1, 0);
    game.run(4600);
    const after = game.session.snapshot()!.fighters.map(({ position }) => position.x);
    expect(after[0]).toBeLessThan(before[0]! - 20);
    expect(after[1]).toBeCloseTo(before[1]!, 0);
  });

  it('gives a single player a CPU opponent, on whichever seat is free', async () => {
    game = setup([2]);
    game.command('start', 1);
    game.room.input(2, 0, 0, 'attack');
    game.session.tick(FRAME);
    await vi.waitFor(() => expect(game.view.beginMatch).toHaveBeenCalled());
    expect(game.view.beginMatch.mock.lastCall![0].players.map(({ cpu }) => cpu)).toEqual([true, false]);
  });

  it('stands still while paused and goes on after resume', async () => {
    await game.fight();
    game.run(500);
    game.command('pause');
    const frame = game.session.snapshot()!.frame;
    game.run(500);
    expect(game.session.snapshot()!.frame).toBe(frame);
    expect(game.room.phases.at(-1)).toEqual({ phase: 'paused', roundId: 1 });
    game.command('resume');
    game.run(100);
    expect(game.session.snapshot()!.frame).toBeGreaterThan(frame);
    expect(game.room.phases.at(-1)).toEqual({ phase: 'playing', roundId: 1 });
  });

  it('stops a disconnected fighter and gives it back to the same phone', async () => {
    await game.fight();
    game.run(4200);
    game.room.input(1, -1, 0);
    game.run(100);
    game.room.leave(1);
    game.run(1500);
    const stopped = game.session.snapshot()!.fighters[0].position.x;
    game.run(300);
    expect(game.session.snapshot()!.fighters[0].position.x).toBeCloseTo(stopped, 0);
    game.room.join(1);
    game.room.input(1, 1, 0);
    game.run(400);
    expect(game.session.snapshot()!.fighters[0].position.x).toBeGreaterThan(stopped + 5);
  });

  it('lets the CPU take over for a kicked player and keeps a newcomer out until the next round', async () => {
    await game.fight();
    game.room.emit('host_command', { command: 'kick', slot: 2 });
    game.room.join(2);
    expect(game.session.isCpu(1)).toBe(true);
    expect(game.room.lastStatus(2)).toBe('You play in the next round');
  });

  it('takes the name of a kicked player off the screen', async () => {
    game.room.slots[1]!.name = 'Rude';
    await game.fight();
    const { players } = game.view.beginMatch.mock.lastCall![0];
    expect(players[1].name).toBe('Rude');
    game.room.emit('host_command', { command: 'kick', slot: 2 });
    expect(game.view.renamePlayer).toHaveBeenCalledWith(1, 'CPU');
    // The results are shown from the same players.
    expect(players[1].name).toBe('CPU');
  });

  it('starts the match without the name of a player kicked while it loads', async () => {
    let finish = () => {};
    game.view.load.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)));
    game.room.slots[1]!.name = 'Rude';
    game.command('start', 1);
    game.room.input(1, 0, 0, 'attack');
    game.room.input(2, 0, 0, 'attack');
    game.session.tick(FRAME);
    game.room.emit('host_command', { command: 'kick', slot: 2 });
    finish();
    await vi.waitFor(() => expect(game.view.beginMatch).toHaveBeenCalled());
    expect(game.view.beginMatch.mock.lastCall![0].players[1].name).toBe('CPU');
  });

  it('reports the results after a player has lost every life', async () => {
    await game.fight();
    game.run(4200);
    // P1 runs off the stage until it is out of lives.
    for (let i = 0; i < 40 && game.session.stage === 'fight'; i++) {
      game.room.input(1, -1, 0);
      game.run(1000);
      game.room.input(1, 0, -1);
      game.run(300);
    }
    expect(game.session.stage).toBe('results');
    expect(game.room.phases.at(-1)).toEqual({ phase: 'results', roundId: 1 });
    expect(game.view.showResults.mock.lastCall![0].winner).toBe(1);
    expect(game.room.lastStatus(1)).toBe('P2 wins');
    expect(game.room.lastStatus(2)).toBe('You win!');
    expect(RESULTS_DELAY_MS).toBeGreaterThan(0);
    game.room.emit('host_command', { command: 'kick', slot: 2 });
    expect(game.view.renamePlayer).toHaveBeenLastCalledWith(1, 'P2');
  });

  it('remembers the picked fighters for the next round', async () => {
    game.command('start', 1);
    game.room.input(1, 0, 1);
    game.session.tick(FRAME);
    game.command('reset');
    expect(game.room.phases.at(-1)).toEqual({ phase: 'ready', roundId: 0 });
    expect(game.session.stage).toBe('idle');
    game.command('start', 2);
    expect(game.view.showSelect.mock.lastCall![0].seat(0).cursor).toBe(7);
  });

  it('drops a match that finishes loading after a reset', async () => {
    let finish = () => {};
    game.view.load.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)));
    game.command('start', 1);
    game.room.input(1, 0, 0, 'attack');
    game.room.input(2, 0, 0, 'attack');
    game.session.tick(FRAME);
    expect(game.session.stage).toBe('loading');
    game.command('reset');
    finish();
    await Promise.resolve();
    expect(game.view.beginMatch).not.toHaveBeenCalled();
    expect(game.session.stage).toBe('idle');
  });

  it('returns to ready when the fighters cannot be loaded', async () => {
    game.view.load.mockRejectedValueOnce(new Error('offline'));
    game.command('start', 1);
    game.room.input(1, 0, 0, 'attack');
    game.room.input(2, 0, 0, 'attack');
    game.session.tick(FRAME);
    await vi.waitFor(() => expect(game.view.showError).toHaveBeenCalled());
    expect(game.room.phases.at(-1)).toEqual({ phase: 'ready', roundId: 0 });
  });

  it('puts the room back to ready when the page was reloaded during a round', () => {
    game = setup([1, 2], { phase: 'playing' });
    expect(game.room.phases).toEqual([{ phase: 'ready', roundId: 0 }]);
  });

  it('answers a pad that asks for its status', () => {
    game.command('start', 1);
    game.room.toPlayer.length = 0;
    game.room.emit('custom', { slot: 2, payload: { hello: true } });
    expect(game.room.toPlayer).toEqual([{ slot: 2, payload: { status: 'Pick your fighter, then press Attack' } }]);
  });

  it('follows a pause the room made while the host page was offline', async () => {
    await game.fight();
    game.room.emit('room_state', { code: 'K7M2Q', gameId: 'super-bash-folds', phase: 'paused', roundId: 1, slots: game.room.slots });
    const frame = game.session.snapshot()!.frame;
    game.run(200);
    expect(game.session.snapshot()!.frame).toBe(frame);
  });

  it('ends a round the room reset while the host page was offline', async () => {
    await game.fight();
    game.room.emit('room_state', { code: 'K7M2Q', gameId: 'super-bash-folds', phase: 'ready', roundId: 0, slots: game.room.slots });
    expect(game.session.stage).toBe('idle');
    expect(game.session.snapshot()).toBeUndefined();
    expect(game.room.phases.at(-1)).toEqual({ phase: 'ready', roundId: 0 });
    expect(game.room.lastStatus(1)).toBe('');
  });

  it('drops its listeners on dispose', () => {
    expect(game.room.listenerCount()).toBeGreaterThan(0);
    game.session.dispose();
    expect(game.room.listenerCount()).toBe(0);
  });
});
