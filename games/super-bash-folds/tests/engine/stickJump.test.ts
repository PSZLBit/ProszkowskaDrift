/** Not from upstream: the pad jumps with the stick (D-73), so up attacks start with a jump press. */
import { describe, expect, it } from 'vitest';
import type { ActionName, InputFrame, MatchConfig } from '../../src/engine/contracts';
import { createEmptyInput, createGame } from '../../src/engine/engine';
import { DEFAULT_STAGE_ID } from '../../src/engine/stages';

const config: MatchConfig = {
  players: [
    { fighter: 'kaykit-knight', skin: '00', name: 'P1', slot: 0, cpu: false, cpuLevel: 1 },
    { fighter: 'george', skin: '00', name: 'P2', slot: 1, cpu: false, cpuLevel: 1 },
  ],
  stocks: 3,
  items: false,
  itemFrequency: 'medium',
  stage: DEFAULT_STAGE_ID,
};

const up = (pressed: ActionName[], held: ActionName[] = ['up', 'jump']): InputFrame => ({
  held: new Set([...held, ...pressed]),
  pressed: new Set(pressed),
  released: new Set(),
  direction: { x: 0, y: 1 },
  analog: true,
});

/** Pushes the stick up and presses `button` the given number of frames later. */
function play(button: ActionName, delay: number) {
  const game = createGame(config, { countdownFrames: 0 });
  for (let frame = 0; frame < 30; frame += 1) game.step([createEmptyInput(), createEmptyInput()]);
  if (delay === 0) return game.step([up(['up', 'jump', button]), createEmptyInput()]);
  game.step([up(['up', 'jump']), createEmptyInput()]);
  for (let frame = 1; frame < delay; frame += 1) game.step([up([]), createEmptyInput()]);
  return game.step([up([button]), createEmptyInput()]);
}

describe('stick jump', () => {
  it.each([0, 1, 3])('attacks upwards from the ground, %i frames after the push', (delay) => {
    const fighter = play('attack', delay).fighters[0];
    expect(fighter.currentMove).toBe('up-smash');
    expect(fighter.grounded).toBe(true);
  });

  it.each([0, 1, 3, 12])('recovers with the up special, %i frames after the push', (delay) => {
    expect(play('special', delay).fighters[0].currentMove).toBe('up-special');
  });

  it('attacks in the air once the jump has started', () => {
    const fighter = play('attack', 12).fighters[0];
    expect(fighter.currentMove).toBe('up-air');
    expect(fighter.grounded).toBe(false);
  });
});
