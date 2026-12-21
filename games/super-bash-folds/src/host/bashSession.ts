/**
 * Connects the room (through `HostSdk`) to the fighting engine (D-68), without
 * the DOM so it is unit-tested. A round is: fighter select, loading, fight,
 * results. The room accepts input only while `playing`, so the select and the
 * loading are part of `playing` too. Room slot 1 and 2 are engine slot 0 and 1.
 */
import { layoutFeedback, type LayoutFeedback, type Phase, type SlotInfo } from '@pd/protocol';
import type { HostSdk } from '@pd/sdk';
import { CpuController } from '../engine/ai';
import type { FighterId, MatchConfig, PlayerSlot } from '../engine/contracts';
import { createGame, FIXED_DT_MS, type CombatGame, type GameEvent, type GameSnapshot } from '../engine/engine';
import { FIGHTER_IDS, getFighterDefinition } from '../engine/roster';
import { DEFAULT_STAGE_ID } from '../engine/stages';
import { FighterSelect } from './fighterSelect';
import { PadInput } from './padInput';

export type BashResults = { winner: PlayerSlot; players: MatchConfig['players']; kos: readonly [number, number] };

/** What the session needs from the screen. */
export interface BashView {
  showIdle(): void;
  showSelect(select: FighterSelect, names: readonly [string, string]): void;
  showLoading(progress: number): void;
  load(config: MatchConfig, onProgress: (progress: number) => void, signal: AbortSignal): Promise<void>;
  beginMatch(config: MatchConfig): void;
  /** Replaces a player's name in the running match and its results. */
  renamePlayer(seat: PlayerSlot, name: string): void;
  /** Draws one display frame; `events` are all simulation events since the last one. */
  drawMatch(snapshot: GameSnapshot, events: readonly GameEvent[], elapsedMs: number): void;
  showResults(results: BashResults): void;
  showError(message: string): void;
  setPaused(paused: boolean): void;
  sound(cue: 'move' | 'confirm' | 'back'): void;
}

export type BashSessionOptions = {
  sdk: HostSdk;
  view: BashView;
  matchSeconds: number;
  /** 0 (inclusive) to 1 (exclusive). */
  random: () => number;
};

export const LIVES = 3;
/** The winner celebrates on the stage before the results appear. */
export const RESULTS_DELAY_MS = 1500;
/** A slow display frame runs at most this many simulation steps. */
const MAX_STEPS = 6;
/** Hits on one player buzz the phone at most this often; every message counts against the room's budget. */
const HIT_BUZZ_INTERVAL_MS = 500;

const SEATS = [0, 1] as const satisfies readonly PlayerSlot[];
const ROUND_PHASES: ReadonlySet<Phase> = new Set(['countdown', 'playing', 'paused', 'results']);

export type BashStage = 'idle' | 'select' | 'loading' | 'fight' | 'results';

export class BashSession {
  stage: BashStage = 'idle';
  private roundId = 0;
  private paused = false;
  private readonly pads = [new PadInput(), new PadInput()] as const;
  /** Seats whose phone takes part in this round. */
  private readonly humans = new Set<PlayerSlot>();
  private readonly cpus = new Map<PlayerSlot, CpuController>();
  private cursors: [number, number] = [0, 1];
  private select: FighterSelect | undefined;
  private config: MatchConfig | undefined;
  private loading: AbortController | undefined;
  private game: CombatGame | undefined;
  private accumulatorMs = 0;
  private finishedMs = 0;
  private clockMs = 0;
  private lastBuzzMs: [number, number] = [-Infinity, -Infinity];
  private offs: Array<() => void> = [];

  constructor(private readonly options: BashSessionOptions) {}

  start(): void {
    const { sdk, view } = this.options;
    view.showIdle();
    // The round lived in the old page (D-63).
    if (ROUND_PHASES.has(sdk.phase())) sdk.reportPhase({ phase: 'ready', roundId: 0 });
    this.offs = [
      sdk.on('host_command', ({ command, slot, roundId }) => this.onCommand(command, slot, roundId ?? 0)),
      sdk.on('input', ({ slot, axes, buttons }) => {
        const seat = seatOf(slot);
        if (seat !== undefined && this.humans.has(seat)) this.pads[seat].update({ axes, buttons });
      }),
      sdk.on('player_joined', ({ slot }) => {
        this.release(slot);
        this.sendStatus(slot);
      }),
      sdk.on('player_left', ({ slot }) => this.release(slot)),
      // A pad that loads during a round asks for its status line.
      sdk.on('custom', ({ slot }) => this.sendStatus(slot)),
      sdk.on('room_state', ({ phase, roundId, slots }) => this.onRoomState(phase, roundId, slots)),
    ];
  }

  dispose(): void {
    for (const off of this.offs) off();
    this.offs = [];
    this.clearRound();
  }

  snapshot(): GameSnapshot | undefined {
    return this.game?.getSnapshot();
  }

  isCpu(seat: PlayerSlot): boolean {
    return !this.humans.has(seat);
  }

  /** Advances the round by one display frame. */
  tick(elapsedMs: number): void {
    this.clockMs += elapsedMs;
    if (this.stage === 'select' && !this.paused) this.tickSelect(elapsedMs);
    else if (this.stage === 'fight') this.tickFight(this.paused ? 0 : elapsedMs);
  }

  private onCommand(command: string, slot: number | undefined, roundId: number): void {
    const { sdk } = this.options;
    switch (command) {
      case 'start':
        if (roundId > 0) this.startRound(roundId);
        return;
      case 'pause':
        if (!this.running() || this.paused) return;
        this.setPaused(true);
        this.reportPhase();
        return;
      case 'resume':
        if (!this.running() || !this.paused) return;
        this.setPaused(false);
        this.reportPhase();
        return;
      case 'reset':
        this.toIdle();
        sdk.reportPhase({ phase: 'ready', roundId: 0 });
        sdk.broadcast(layoutFeedback({ status: '' }));
        return;
      case 'end':
        this.toIdle();
        return;
      case 'kick':
        this.onKick(seatOf(slot));
        return;
    }
  }

  private startRound(roundId: number): void {
    this.clearRound();
    this.roundId = roundId;
    for (const { slot, connected } of this.options.sdk.players()) {
      const seat = seatOf(slot);
      if (seat !== undefined && connected) this.humans.add(seat);
    }
    this.select = new FighterSelect({
      roster: FIGHTER_IDS,
      humans: [...this.humans],
      cursors: this.cursors,
      random: this.options.random,
    });
    this.stage = 'select';
    this.reportPhase();
    this.options.view.showSelect(this.select, this.names());
    this.sendStatuses();
  }

  private tickSelect(elapsedMs: number): void {
    const { view } = this.options;
    const select = this.select!;
    for (const seat of this.humans) {
      const { pressed } = this.pads[seat].take();
      const before = select.seat(seat).cursor;
      const dx = Number(pressed.has('right')) - Number(pressed.has('left'));
      const dy = Number(pressed.has('down')) - Number(pressed.has('up'));
      if (dx !== 0 || dy !== 0) select.move(seat, dx, dy);
      if (select.seat(seat).cursor !== before) view.sound('move');
      if (pressed.has('special') && select.seat(seat).ready) {
        select.cancel(seat);
        view.sound('back');
        this.sendStatus(seat + 1);
      } else if (pressed.has('attack') && !select.seat(seat).ready) {
        if (select.confirm(seat)) {
          view.sound('confirm');
          this.sendStatus(seat + 1);
        } else {
          this.toPlayer(seat + 1, { status: 'That fighter is taken' });
        }
      }
    }
    select.tick(elapsedMs);
    for (const seat of SEATS) this.cursors[seat] = select.seat(seat).cursor;
    view.showSelect(select, this.names());
    if (select.done) void this.loadMatch(select.picks());
  }

  private async loadMatch(picks: [FighterId, FighterId]): Promise<void> {
    const { view, sdk } = this.options;
    const names = this.names();
    const player = (slot: PlayerSlot): MatchConfig['players'][number] => ({
      fighter: picks[slot],
      skin: '00',
      name: names[slot],
      slot,
      cpu: this.isCpu(slot),
      cpuLevel: 2,
    });
    const config: MatchConfig = {
      players: [player(0), player(1)],
      stocks: LIVES,
      timeLimitSeconds: this.options.matchSeconds,
      items: true,
      itemFrequency: 'medium',
      stage: DEFAULT_STAGE_ID,
    };
    const loading = new AbortController();
    this.loading = loading;
    this.config = config;
    this.stage = 'loading';
    view.showLoading(0);
    this.sendStatuses();
    try {
      await view.load(config, (progress) => !loading.signal.aborted && view.showLoading(progress), loading.signal);
    } catch {
      if (loading.signal.aborted) return;
      this.toIdle();
      view.showError('The fighters did not load. Check the connection and start the round again.');
      sdk.reportPhase({ phase: 'ready', roundId: 0 });
      sdk.broadcast(layoutFeedback({ status: '' }));
      return;
    }
    if (loading.signal.aborted) return;
    this.loading = undefined;
    for (const seat of SEATS) {
      this.pads[seat].take();
      if (this.isCpu(seat)) this.addCpu(seat);
    }
    this.game = createGame(config, { seed: Math.floor(this.options.random() * 0xffffffff) });
    this.accumulatorMs = 0;
    this.finishedMs = 0;
    this.stage = 'fight';
    view.beginMatch(config);
    view.setPaused(this.paused);
    this.sendStatuses();
  }

  private tickFight(elapsedMs: number): void {
    const game = this.game!;
    let snapshot = game.getSnapshot();
    const events: GameEvent[] = [];
    this.accumulatorMs = Math.min(this.accumulatorMs + elapsedMs, FIXED_DT_MS * MAX_STEPS);
    // Half a millisecond of slack keeps a 60 Hz display at one step per frame.
    while (this.accumulatorMs + 0.5 >= FIXED_DT_MS && snapshot.phase !== 'finished') {
      snapshot = game.step([this.inputFor(0, snapshot), this.inputFor(1, snapshot)]);
      events.push(...snapshot.events);
      this.accumulatorMs -= FIXED_DT_MS;
    }
    for (const event of events) this.onGameEvent(event);
    this.options.view.drawMatch(snapshot, events, elapsedMs);
    if (snapshot.phase !== 'finished' || !snapshot.result) return;
    this.finishedMs += elapsedMs;
    if (this.finishedMs < RESULTS_DELAY_MS) return;
    this.stage = 'results';
    this.reportPhase();
    this.options.view.showResults({ winner: snapshot.result.winner, players: this.config!.players, kos: snapshot.result.kos });
    this.sendStatuses();
  }

  private inputFor(seat: PlayerSlot, snapshot: GameSnapshot) {
    return this.cpus.get(seat)?.next(snapshot) ?? this.pads[seat].take();
  }

  private onGameEvent(event: GameEvent): void {
    if (event.type === 'ko' && event.slot !== undefined) {
      this.sendStatus(event.slot + 1, [200]);
    } else if (event.type === 'hit' && event.target !== undefined) {
      const seat = event.target;
      if (this.clockMs - this.lastBuzzMs[seat] < HIT_BUZZ_INTERVAL_MS) return;
      this.lastBuzzMs[seat] = this.clockMs;
      if (this.humans.has(seat)) this.toPlayer(seat + 1, { vibrate: [35] });
    }
  }

  private onKick(seat: PlayerSlot | undefined): void {
    if (seat === undefined || !this.humans.delete(seat)) return;
    this.pads[seat].clear();
    this.select?.replaceWithCpu(seat);
    if (this.stage === 'fight') this.addCpu(seat);
    if (!this.config) return;
    // The name goes with the slot (D-65). A finished match was still the player's, not the CPU's.
    const name = this.stage === 'results' ? `P${seat + 1}` : 'CPU';
    this.config.players[seat].name = name;
    this.options.view.renamePlayer(seat, name);
  }

  /**
   * The host page reconnected: what it sent meanwhile was dropped. Follow a
   * pause or reset the room made, report a phase it missed, and refresh the phones.
   */
  private onRoomState(phase: Phase, roundId: number, slots: readonly SlotInfo[]): void {
    for (const { slot, connected } of slots) if (!connected) this.release(slot);
    if (this.stage === 'idle') return;
    if (phase === 'ready' || phase === 'attract') {
      this.onCommand('reset', undefined, 0);
      return;
    }
    if (roundId !== this.roundId) return;
    if (phase === 'paused' && this.running() && !this.paused) this.setPaused(true);
    else if (phase !== this.phase()) this.reportPhase();
    this.sendStatuses();
  }

  private running(): boolean {
    return this.stage === 'select' || this.stage === 'loading' || this.stage === 'fight';
  }

  private phase(): Phase {
    if (this.stage === 'results') return 'results';
    return this.paused ? 'paused' : 'playing';
  }

  private reportPhase(): void {
    this.options.sdk.reportPhase({ phase: this.phase(), roundId: this.roundId });
  }

  private setPaused(paused: boolean): void {
    this.paused = paused;
    this.options.view.setPaused(paused);
  }

  private toIdle(): void {
    this.clearRound();
    this.options.view.showIdle();
  }

  private clearRound(): void {
    this.loading?.abort();
    this.loading = undefined;
    this.select = undefined;
    this.game = undefined;
    this.config = undefined;
    this.humans.clear();
    this.cpus.clear();
    for (const pad of this.pads) pad.clear();
    if (this.paused) this.setPaused(false);
    this.stage = 'idle';
    this.roundId = 0;
  }

  private addCpu(seat: PlayerSlot): void {
    this.cpus.set(seat, new CpuController(seat, 2, Math.floor(this.options.random() * 0xffffff)));
  }

  /** A phone that is gone holds nothing; its fighter stands still (D-24). */
  private release(slot: number): void {
    const seat = seatOf(slot);
    if (seat !== undefined) this.pads[seat].clear();
  }

  private names(): [string, string] {
    const name = (seat: PlayerSlot): string => {
      if (this.isCpu(seat)) return 'CPU';
      const info = this.options.sdk.players().find(({ slot }) => slot === seat + 1);
      return info?.name ?? `P${seat + 1}`;
    };
    return [name(0), name(1)];
  }

  private sendStatuses(): void {
    for (const seat of SEATS) if (this.humans.has(seat)) this.sendStatus(seat + 1);
  }

  private sendStatus(slot: number, vibrate?: number[]): void {
    const status = this.statusFor(seatOf(slot));
    if (status !== undefined) this.toPlayer(slot, { status, ...(vibrate ? { vibrate } : {}) });
  }

  private statusFor(seat: PlayerSlot | undefined): string | undefined {
    if (seat === undefined || this.stage === 'idle') return undefined;
    if (!this.humans.has(seat)) return 'You play in the next round';
    if (this.stage === 'select') {
      const { ready, cursor } = this.select!.seat(seat);
      return ready ? `Locked in: ${fighterName(FIGHTER_IDS[cursor]!)}` : 'Pick your fighter, then press Attack';
    }
    if (this.stage === 'loading') return 'Loading the fighters…';
    const snapshot = this.game!.getSnapshot();
    if (this.stage === 'results') {
      const winner = snapshot.winner!;
      return winner === seat ? 'You win!' : `${this.isCpu(winner) ? 'CPU' : `P${winner + 1}`} wins`;
    }
    const { fighter, stocks } = snapshot.fighters[seat];
    return `${fighterName(fighter)}: ${stocks} ${stocks === 1 ? 'life' : 'lives'} left`;
  }

  private toPlayer(slot: number, feedback: LayoutFeedback): void {
    this.options.sdk.toPlayer(slot, layoutFeedback(feedback));
  }
}

export function fighterName(fighter: FighterId): string {
  return getFighterDefinition(fighter).displayName;
}

function seatOf(slot: number | undefined): PlayerSlot | undefined {
  return slot === 1 ? 0 : slot === 2 ? 1 : undefined;
}
