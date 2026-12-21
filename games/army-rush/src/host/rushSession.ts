/**
 * Connects the room (through `HostSdk`) to an Army Rush match (D-70), without
 * the DOM so it is unit-tested. The room accepts input only while `playing`, so
 * countdowns, battles, and run results are part of `playing` too. Room slots 1
 * and 2 are seats 0 and 1.
 */
import { layoutFeedback, type LayoutFeedback, type Phase, type SlotInfo } from '@pd/protocol';
import type { HostSdk } from '@pd/sdk';
import type { Random, Seat } from '../sim/course';
import { RushMatch, SEATS, type MatchEvent, type MatchSnapshot } from '../sim/match';

export type Names = readonly [string, string];

/** What the session needs from the screen. */
export interface RushView {
  showIdle(): void;
  beginMatch(names: Names): void;
  /** Draws one display frame; `events` are all match events since the last one. */
  draw(snapshot: MatchSnapshot, events: readonly MatchEvent[], elapsedMs: number): void;
  showResults(snapshot: MatchSnapshot): void;
  /** Replaces the names in the running match or its results. */
  setNames(names: Names): void;
  setPaused(paused: boolean): void;
}

export type RushSessionOptions = { sdk: HostSdk; view: RushView; runMs: number; random: Random };

/** A longer gap, such as a hidden tab, continues the match instead of skipping ahead. */
const MAX_FRAME_MS = 100;
const GAIN_BUZZ = [30];
const LOSS_BUZZ = [120];
const WIN_BUZZ = [80, 40, 160];
const ROUND_PHASES: ReadonlySet<Phase> = new Set(['countdown', 'playing', 'paused', 'results']);

export class RushSession {
  private match: RushMatch | undefined;
  private roundId = 0;
  private paused = false;
  /** Seats whose phone takes part in this round. */
  private readonly humans = new Set<Seat>();
  private readonly held: [Set<string>, Set<string>] = [new Set(), new Set()];
  private names: [string, string] = ['P1', 'P2'];
  private offs: Array<() => void> = [];

  constructor(private readonly options: RushSessionOptions) {}

  start(): void {
    const { sdk, view } = this.options;
    view.showIdle();
    // The round lived in the old page (D-63).
    if (ROUND_PHASES.has(sdk.phase())) this.reportReady();
    this.offs = [
      sdk.on('host_command', ({ command, slot, roundId }) => this.onCommand(command, slot, roundId ?? 0)),
      sdk.on('input', ({ slot, buttons }) => this.onInput(seatOf(slot), buttons)),
      sdk.on('player_joined', ({ slot }) => {
        this.release(slot);
        this.sendStatus(slot);
      }),
      sdk.on('player_left', ({ slot }) => this.release(slot)),
      sdk.on('room_state', ({ phase, roundId, slots }) => this.onRoomState(phase, roundId, slots)),
    ];
  }

  dispose(): void {
    for (const off of this.offs) off();
    this.offs = [];
    this.clearRound();
  }

  snapshot(): MatchSnapshot | undefined {
    return this.match?.snapshot();
  }

  /** Advances the round by one display frame. */
  tick(elapsedMs: number): void {
    if (!this.match || this.paused || this.phase() === 'results') return;
    const elapsed = Math.min(elapsedMs, MAX_FRAME_MS);
    const events = this.match.tick(elapsed);
    const snapshot = this.match.snapshot();
    this.options.view.draw(snapshot, events, elapsed);
    for (const event of events) this.onMatchEvent(event, snapshot);
  }

  private onCommand(command: string, slot: number | undefined, roundId: number): void {
    switch (command) {
      case 'start':
        if (roundId > 0) this.startRound(roundId);
        return;
      case 'pause':
      case 'resume': {
        const paused = command === 'pause';
        if (!this.running() || this.paused === paused) return;
        this.setPaused(paused);
        this.reportPhase();
        return;
      }
      case 'reset':
        this.toIdle();
        this.reportReady();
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
    const { sdk, view, runMs, random } = this.options;
    this.clearRound();
    this.roundId = roundId;
    this.names = ['CPU', 'CPU'];
    for (const { slot, connected, name } of sdk.players()) {
      const seat = seatOf(slot);
      if (seat === undefined || !connected) continue;
      this.humans.add(seat);
      this.names[seat] = name ?? `P${slot}`;
    }
    this.match = new RushMatch({ random, runMs, cpus: SEATS.filter((seat) => !this.humans.has(seat)) });
    this.reportPhase();
    view.beginMatch([...this.names]);
    view.draw(this.match.snapshot(), [], 0);
    this.sendStatuses();
  }

  /** The shell repeats the current input, so only a new press moves the army. */
  private onInput(seat: Seat | undefined, buttons: Readonly<Record<string, boolean>>): void {
    if (seat === undefined || !this.humans.has(seat)) return;
    const held = this.held[seat];
    for (const [id, direction] of [['left', -1], ['right', 1]] as const) {
      if (buttons[id] !== true) held.delete(id);
      else if (!held.has(id)) {
        held.add(id);
        if (!this.paused) this.match?.move(seat, direction);
      }
    }
  }

  private onMatchEvent(event: MatchEvent, snapshot: MatchSnapshot): void {
    switch (event.type) {
      case 'gate':
        if (this.humans.has(event.seat)) {
          this.sendStatus(event.seat + 1, event.after > event.before ? GAIN_BUZZ : LOSS_BUZZ);
        }
        return;
      case 'verdict':
        for (const seat of this.humans) this.sendStatus(seat + 1, seat === event.winner ? WIN_BUZZ : undefined);
        return;
      case 'done':
        this.reportPhase();
        this.options.view.showResults(snapshot);
        this.sendStatuses();
        return;
      default:
        this.sendStatuses();
    }
  }

  private onKick(seat: Seat | undefined): void {
    if (seat === undefined || !this.humans.delete(seat)) return;
    this.held[seat].clear();
    const finished = this.phase() === 'results';
    this.match?.setCpu(seat);
    // The name goes with the slot (D-65). A finished match was still the player's, not the CPU's.
    this.names[seat] = finished ? `P${seat + 1}` : 'CPU';
    this.options.view.setNames([...this.names]);
  }

  /**
   * The host page reconnected: what it sent meanwhile was dropped. Follow a
   * pause or reset the room made, report a phase it missed, and refresh the phones.
   */
  private onRoomState(phase: Phase, roundId: number, slots: readonly SlotInfo[]): void {
    for (const { slot, connected } of slots) if (!connected) this.release(slot);
    if (!this.match) return;
    if (phase === 'ready' || phase === 'attract') {
      // The room was reset, but its command got lost with the connection.
      this.toIdle();
      this.reportReady();
      return;
    }
    if (roundId !== this.roundId) return;
    if (phase === 'paused' && this.running() && !this.paused) this.setPaused(true);
    else if (phase !== this.phase()) this.reportPhase();
    this.sendStatuses();
  }

  private running(): boolean {
    return this.match !== undefined && this.phase() !== 'results';
  }

  private phase(): Phase {
    if (this.match?.snapshot().stage === 'done') return 'results';
    return this.paused ? 'paused' : 'playing';
  }

  private reportPhase(): void {
    this.options.sdk.reportPhase({ phase: this.phase(), roundId: this.roundId });
  }

  private reportReady(): void {
    this.options.sdk.reportPhase({ phase: 'ready', roundId: 0 });
    this.options.sdk.broadcast(layoutFeedback({ status: '' }));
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
    this.match = undefined;
    this.humans.clear();
    for (const held of this.held) held.clear();
    if (this.paused) this.setPaused(false);
    this.roundId = 0;
  }

  /** A phone that is gone holds nothing; its army runs on in its lane. */
  private release(slot: number): void {
    const seat = seatOf(slot);
    if (seat !== undefined) this.held[seat].clear();
  }

  private sendStatuses(): void {
    for (const seat of this.humans) this.sendStatus(seat + 1);
  }

  private sendStatus(slot: number, vibrate?: number[]): void {
    const status = this.statusFor(seatOf(slot));
    if (status !== undefined) this.toPlayer(slot, { status, ...(vibrate ? { vibrate } : {}) });
  }

  private statusFor(seat: Seat | undefined): string | undefined {
    if (seat === undefined || !this.match) return undefined;
    if (!this.humans.has(seat)) return 'You play in the next round';
    const { stage, run, armies, battle, wins, winner } = this.match.snapshot();
    switch (stage) {
      case 'countdown':
        return `Run ${run}: get ready`;
      case 'run': {
        const { soldiers } = armies[seat];
        return `${soldiers} ${soldiers === 1 ? 'soldier' : 'soldiers'}`;
      }
      case 'battle':
        return 'Battle!';
      case 'verdict':
        return battle!.outcome.winner === seat ? `You win run ${run}` : `You lose run ${run}`;
      case 'done': {
        const score = `${wins[seat]}–${wins[seat === 0 ? 1 : 0]}`;
        return winner === seat ? `You win! ${score}` : `You lose ${score}`;
      }
    }
  }

  private toPlayer(slot: number, feedback: LayoutFeedback): void {
    this.options.sdk.toPlayer(slot, layoutFeedback(feedback));
  }
}

function seatOf(slot: number | undefined): Seat | undefined {
  return slot === 1 ? 0 : slot === 2 ? 1 : undefined;
}
