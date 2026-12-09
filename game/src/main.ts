/**
 * Entry point for the Phaser client scaffold (D-43, phase P2).
 *
 * The server connection, the round lifecycle, and the Phaser scene arrive in
 * later phases. Until then this only proves that the bundle builds and loads.
 */
import { RoundClock } from './round/roundClock';
import { ScoreModel } from './scoring/scoreModel';
import { SlotInputStore } from './input/slotInputStore';

export function createGameState(): {
  clock: RoundClock;
  scores: ScoreModel;
  input: SlotInputStore;
} {
  return {
    clock: new RoundClock(),
    scores: new ScoreModel(),
    input: new SlotInputStore(),
  };
}

// Touch the state once so the bundle includes the pure modules in P2.
const state = createGameState();
document.documentElement.dataset.phase = String(state.clock.phase);
