/** The battle in the middle (D-70): the larger army wins unless luck closes a small gap. */
import type { Random, Seat } from './course';

export type BattleOutcome = { winner: Seat; survivors: number };

/** Each army's strength varies by at most this share. */
export const LUCK = 0.08;

export function fight(armies: readonly [number, number], random: Random): BattleOutcome {
  const strength = (soldiers: number) => soldiers * (1 - LUCK + 2 * LUCK * random());
  const strengths = [strength(armies[0]), strength(armies[1])] as const;
  let winner: Seat;
  if (strengths[0] === strengths[1]) winner = random() < 0.5 ? 0 : 1;
  else winner = strengths[0] > strengths[1] ? 0 : 1;
  const loser: Seat = winner === 0 ? 1 : 0;
  const left = Math.round(Math.sqrt(strengths[winner] ** 2 - strengths[loser] ** 2));
  return { winner, survivors: Math.min(armies[winner], Math.max(1, left)) };
}

/** Soldiers still standing at `progress` (0 to 1) of the battle. */
export function soldiersDuring(
  armies: readonly [number, number],
  { winner, survivors }: BattleOutcome,
  progress: number,
): [number, number] {
  const standing = (seat: Seat) => {
    const end = seat === winner ? survivors : 0;
    return Math.ceil(armies[seat] + (end - armies[seat]) * Math.min(1, Math.max(0, progress)));
  };
  return [standing(0), standing(1)];
}
