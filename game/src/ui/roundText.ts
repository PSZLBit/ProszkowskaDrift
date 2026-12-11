/**
 * Text formatting for the round HUD (P6). Port of the text rules in
 * `game/scripts/hud.gd` and the result rows in `server_input.gd`. Pure, so the
 * Phaser scene only places the strings.
 */

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** Remaining time as MM:SS, truncating partial seconds, never negative. */
export function formatRemaining(ms: number): string {
  const totalSeconds = Math.floor(Math.max(0, Math.trunc(ms)) / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${pad2(minutes)}:${pad2(seconds)}`;
}

export interface BoardText {
  slot: number;
  score: number;
  status: string;
  hits: number;
}

/** One scoreboard row: "P1   120   Parked      1 hit". The status is padded to 10 like `%-10s`. */
export function formatBoardRow(row: BoardText): string {
  const hits = row.hits === 1 ? '1 hit' : `${row.hits} hits`;
  return `P${row.slot}   ${Math.trunc(row.score)}   ${row.status.padEnd(10)}   ${hits}`;
}

export interface ResultRow {
  slot: number;
  score: number;
  parked: boolean;
  hits: number;
  /** Completion time from round start, or -1 when not parked. */
  completionMs: number;
}

/** One ranked result row: "1. P2   103   Parked   0 hits   12.4 s". */
export function formatResultLine(rank: number, row: ResultRow): string {
  const state = row.parked ? 'Parked' : 'No park';
  const hits = row.hits === 1 ? '1 hit' : `${row.hits} hits`;
  const time = row.completionMs >= 0 ? `${(row.completionMs / 1000).toFixed(1)} s` : '-';
  return `${rank}. P${row.slot}   ${Math.trunc(row.score)}   ${state}   ${hits}   ${time}`;
}
