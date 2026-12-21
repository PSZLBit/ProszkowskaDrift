/** The game's screen on the TV (D-70): lanes, gates, and armies on a canvas under a DOM layer for texts. */
import { slotColor } from '@pd/theme';
import type { Names, RushView } from '../host/rushSession';
import { gateAt, ROWS, type Lane, type Seat } from '../sim/course';
import { gateLabel, isHarmful, type Gate } from '../sim/gates';
import { CHARGE_MS, COUNTDOWN_MS, SEATS, WINS_NEEDED, type MatchEvent, type MatchSnapshot } from '../sim/match';
import { Crowd, MAX_FIGURES, type Offset } from './crowd';
import { RUN_FRAMES, soldierFrames } from './soldier';

const COLORS = [slotColor('red'), slotColor('blue')] as const;
const LANES = [0, 1, 2] as const satisfies readonly Lane[];
const INK = '#0B1440';
const WHITE = '#FFFFFF';
/** Neither is an army colour; the sign tells good from bad without colour. */
const GOOD = { fill: '#18794E', text: WHITE };
const BAD = { fill: '#F5A524', text: INK };

/** Shares of the canvas height. */
const ARMY_Y = 0.76;
const ROW_GAP = 0.36;
const GATE_HEIGHT = 0.115;
const DASH = 0.12;
const FALL_MS = 500;
const BUMP_MS = 220;
const FRAME_MS = 70;

type Fallen = Offset & { seat: Seat; size: number; ageMs: number };

type ArmyView = { crowd: Crowd; x: number; y: number; bumpMs: number };

/** Sets text only when it changed, so the texts cost nothing on most frames. */
function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

export function createRushScreen(root: HTMLElement): RushView & { destroy(): void } {
  const doc = root.ownerDocument;
  const page = doc.defaultView!;
  const add = <K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, className: string, text?: string) => {
    const element = doc.createElement(tag);
    element.className = className;
    if (text !== undefined) element.textContent = text;
    parent.append(element);
    return element;
  };

  const game = add(root, 'div', 'rush');
  SEATS.forEach((seat) => {
    game.style.setProperty(`--seat-${seat + 1}`, COLORS[seat].fill);
    game.style.setProperty(`--seat-${seat + 1}-text`, COLORS[seat].text);
  });
  const canvas = add(game, 'canvas', 'rush-canvas');
  const context = canvas.getContext('2d')!;
  const plates = SEATS.map((seat) => {
    const plate = add(game, 'div', `rush-plate rush-plate-${seat + 1}`);
    const name = add(plate, 'span', 'rush-plate-name');
    const wins = add(plate, 'span', 'rush-plate-wins');
    return { name, dots: Array.from({ length: WINS_NEEDED }, () => add(wins, 'i', 'rush-dot')) };
  });
  const banner = add(game, 'div', 'rush-banner');
  const bannerSmall = add(banner, 'p', 'rush-banner-small');
  const bannerBig = add(banner, 'p', 'rush-banner-big');
  const paused = add(game, 'p', 'rush-paused', 'Paused');
  paused.hidden = true;
  const results = add(game, 'section', 'rush-results');
  const resultsTitle = add(results, 'h2', 'rush-results-title');
  const resultsDetail = add(results, 'p', 'rush-results-detail');

  const calm = page.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const displayFont = page.getComputedStyle(game).getPropertyValue('--font-display') || 'sans-serif';
  const sprites = COLORS.map(({ fill }) => soldierFrames(doc, fill));
  const armies: readonly [ArmyView, ArmyView] = [newArmyView(), newArmyView()];
  let fallen: Fallen[] = [];
  let names: Names = ['P1', 'P2'];
  let last: MatchSnapshot | undefined;
  let clockMs = 0;
  let width = 0;
  let height = 0;

  const show = (view: 'idle' | 'match' | 'results') => {
    game.dataset['view'] = view;
  };

  /** Follows the element's size; returns false while it is hidden. */
  function fit(): boolean {
    const ratio = Math.min(2, page.devicePixelRatio || 1);
    const nextWidth = Math.round(canvas.clientWidth * ratio);
    const nextHeight = Math.round(canvas.clientHeight * ratio);
    if (nextWidth === 0 || nextHeight === 0) return false;
    if (nextWidth !== width || nextHeight !== height) {
      width = canvas.width = nextWidth;
      height = canvas.height = nextHeight;
      for (const army of armies) army.x = Number.NaN;
    }
    return true;
  }

  const laneWidth = () => (width / 2) * 0.31;
  const laneX = (seat: Seat, lane: Lane) => width * (seat === 0 ? 0.25 : 0.75) + (lane - 1) * laneWidth();

  function drawGround(snapshot: MatchSnapshot, scroll: number, split: number): void {
    const lane = laneWidth();
    for (const seat of SEATS) {
      const left = seat === 0 ? 0 : width / 2;
      context.globalAlpha = 1;
      context.fillStyle = WHITE;
      context.fillRect(left, 0, width / 2, height);
      context.globalAlpha = 0.3;
      context.fillStyle = COLORS[seat].fill;
      context.fillRect(left, 0, width / 2, height);
      context.fillStyle = WHITE;
      const active = snapshot.armies[seat].lane;
      for (const index of LANES) {
        context.globalAlpha = (index === active ? 0.85 : 0.5) * split;
        context.fillRect(laneX(seat, index) - lane * 0.48, 0, lane * 0.96, height);
      }
      // Dashes between the lanes show the speed.
      context.globalAlpha = 0.55 * split;
      context.fillStyle = COLORS[seat].fill;
      const dash = height * DASH;
      for (const side of [-0.5, 0.5]) {
        const x = laneX(seat, 1) + side * lane;
        for (let y = (scroll % dash) - dash; y < height; y += dash) context.fillRect(x - lane * 0.015, y, lane * 0.03, dash * 0.5);
      }
    }
    context.globalAlpha = split;
    context.fillStyle = '#000000';
    const line = Math.max(4, width * 0.006);
    context.fillRect((width - line) / 2, 0, line, height);
    context.globalAlpha = 1;
  }

  function drawGate(gate: Gate, x: number, y: number, alpha: number): void {
    const { fill, text } = isHarmful(gate) ? BAD : GOOD;
    const w = laneWidth() * 0.92;
    const h = height * GATE_HEIGHT;
    context.globalAlpha = alpha;
    context.fillStyle = fill;
    context.strokeStyle = WHITE;
    context.lineWidth = height * 0.007;
    context.beginPath();
    context.roundRect(x - w / 2, y - h / 2, w, h, h * 0.16);
    context.fill();
    context.stroke();
    context.fillStyle = text;
    context.font = `800 ${h * 0.82}px ${displayFont}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(gateLabel(gate), x, y + h * 0.04, w * 0.92);
    context.globalAlpha = 1;
  }

  function drawGates(snapshot: MatchSnapshot, travelled: number): void {
    for (let row = ROWS - 1; row >= 0; row -= 1) {
      const y = height * (ARMY_Y - (row + 1 - travelled) * ROW_GAP);
      if (y < -height * GATE_HEIGHT || y > height * (1 + GATE_HEIGHT)) continue;
      const passed = row + 1 <= travelled;
      for (const seat of SEATS) {
        for (const lane of LANES) drawGate(gateAt(snapshot.course, seat, row, lane), laneX(seat, lane), y, passed ? 0.35 : 1);
      }
    }
  }

  function placeArmy(seat: Seat, snapshot: MatchSnapshot, elapsedMs: number): void {
    const army = armies[seat];
    const { soldiers, lane } = snapshot.armies[seat];
    const { stage, stageMs, battle } = snapshot;
    const fighting = stage === 'battle' || stage === 'verdict' || stage === 'done';
    const side = seat === 0 ? -1 : 1;
    let x = laneX(seat, lane);
    let y = height * ARMY_Y;
    let shown = soldiers;
    let radiusX = laneWidth() * 0.44;
    let radiusY = height * 0.15;
    if (fighting && battle) {
      const won = battle.outcome.winner === seat;
      x = width / 2 + side * width * (stage === 'battle' ? 0.095 : won ? 0 : 0.095);
      y = height * 0.64;
      radiusX = width * 0.11;
      radiusY = height * 0.24;
      if (!calm && stage === 'battle' && stageMs > CHARGE_MS) x += Math.sin(stageMs / 70 + seat * Math.PI) * width * 0.004;
      // Both armies share one scale, so a large battle visibly shrinks too.
      shown = soldiers / Math.max(1, Math.max(...battle.armies) / MAX_FIGURES);
      if (soldiers > 0) shown = Math.max(1, shown);
    }
    const settle = 1 - Math.exp(-elapsedMs / (fighting ? 260 : 70));
    if (Number.isNaN(army.x)) {
      army.x = x;
      army.y = y;
    } else {
      army.x += (x - army.x) * settle;
      army.y += (y - army.y) * settle;
    }
    for (const { x: dx, y: dy } of army.crowd.resize(soldiers, radiusX, radiusY, shown)) {
      fallen.push({ seat, x: army.x + dx, y: army.y + dy, size: army.crowd.size, ageMs: 0 });
    }
    army.crowd.update(elapsedMs);
  }

  function drawFallen(scrolled: number, elapsedMs: number): void {
    fallen = fallen.filter((figure) => (figure.ageMs += elapsedMs) < FALL_MS);
    for (const figure of fallen) {
      const age = figure.ageMs / FALL_MS;
      figure.y += scrolled;
      context.save();
      context.globalAlpha = 1 - age;
      context.translate(figure.x, figure.y);
      context.rotate((figure.seat === 0 ? -1 : 1) * Math.min(1, age * 3) * (Math.PI / 2));
      context.drawImage(sprites[figure.seat]![0]!, -figure.size / 2, -figure.size / 2, figure.size, figure.size);
      context.restore();
    }
  }

  function drawFigures(snapshot: MatchSnapshot): void {
    const standing = snapshot.stage === 'countdown';
    const figures = SEATS.flatMap((seat) => {
      const { crowd, x, y } = armies[seat];
      return crowd.figures.map((figure, index) => ({ seat, index, x: x + figure.x, y: y + figure.y, size: crowd.size }));
    }).sort((a, b) => a.y - b.y);
    for (const { seat, index, x, y, size } of figures) {
      const frame = standing ? 0 : Math.floor(clockMs / FRAME_MS + index * 1.7) % RUN_FRAMES;
      context.drawImage(sprites[seat]![frame]!, x - size / 2, y - size / 2, size, size);
    }
  }

  function drawCount(seat: Seat, soldiers: number, elapsedMs: number): void {
    const army = armies[seat];
    army.bumpMs = Math.max(0, army.bumpMs - elapsedMs);
    if (soldiers <= 0) return;
    const text = String(soldiers);
    const size = height * 0.075 * (1 + (calm ? 0 : 0.35 * (army.bumpMs / BUMP_MS)));
    const bottom = army.crowd.figures.reduce((lowest, { y }) => Math.max(lowest, y), 0);
    const y = Math.min(height * 0.955, army.y + bottom + army.crowd.size * 0.5 + height * 0.05);
    context.font = `800 ${size}px ${displayFont}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    const w = context.measureText(text).width + size * 0.7;
    context.fillStyle = COLORS[seat].fill;
    context.strokeStyle = WHITE;
    context.lineWidth = height * 0.006;
    context.beginPath();
    context.roundRect(army.x - w / 2, y - size * 0.55, w, size * 1.1, size * 0.3);
    context.fill();
    context.stroke();
    context.fillStyle = COLORS[seat].text;
    context.fillText(text, army.x, y + size * 0.04);
  }

  function drawTexts({ stage, stageMs, run, wins, battle }: MatchSnapshot): void {
    for (const seat of SEATS) {
      setText(plates[seat]!.name, names[seat]);
      plates[seat]!.dots.forEach((dot, index) => dot.classList.toggle('won', index < wins[seat]));
    }
    banner.hidden = stage !== 'countdown' && stage !== 'verdict';
    if (stage === 'countdown') {
      setText(bannerSmall, `Run ${run}`);
      setText(bannerBig, String(Math.max(1, Math.ceil((COUNTDOWN_MS - stageMs) / 1000))));
      delete banner.dataset['winner'];
    } else if (stage === 'verdict' && battle) {
      setText(bannerSmall, `Run ${run}`);
      setText(bannerBig, `${names[battle.outcome.winner]} wins`);
      banner.dataset['winner'] = String(battle.outcome.winner + 1);
    }
  }

  function render(snapshot: MatchSnapshot, elapsedMs: number): void {
    if (!fit()) return;
    // All rows are evenly spaced, so the way travelled is counted in rows.
    const travelled = snapshot.runMs / snapshot.spacingMs;
    const scrolled = snapshot.stage === 'run' ? (elapsedMs / snapshot.spacingMs) * ROW_GAP * height : 0;
    const fighting = snapshot.stage === 'battle' || snapshot.stage === 'verdict' || snapshot.stage === 'done';
    const split = !fighting ? 1 : snapshot.stage === 'battle' ? Math.max(0, 1 - snapshot.stageMs / 500) : 0;
    drawGround(snapshot, travelled * ROW_GAP * height, split);
    if (!fighting) drawGates(snapshot, travelled);
    for (const seat of SEATS) placeArmy(seat, snapshot, elapsedMs);
    drawFallen(scrolled, elapsedMs);
    drawFigures(snapshot);
    for (const seat of SEATS) drawCount(seat, snapshot.armies[seat].soldiers, elapsedMs);
  }

  function resetArmies(): void {
    fallen = [];
    for (const army of armies) {
      army.crowd.clear();
      army.x = Number.NaN;
      army.bumpMs = 0;
    }
  }

  // A paused match is not drawn again by the loop, so follow a new size here.
  const observer = new ResizeObserver(() => {
    if (last) render(last, 0);
  });
  observer.observe(canvas);
  show('idle');

  return {
    showIdle() {
      last = undefined;
      show('idle');
    },
    beginMatch(value) {
      names = value;
      resetArmies();
      show('match');
    },
    draw(snapshot: MatchSnapshot, events: readonly MatchEvent[], elapsedMs) {
      if (last && last.run !== snapshot.run) resetArmies();
      last = snapshot;
      clockMs += elapsedMs;
      for (const event of events) if (event.type === 'gate') armies[event.seat].bumpMs = BUMP_MS;
      drawTexts(snapshot);
      render(snapshot, elapsedMs);
    },
    showResults(snapshot) {
      const winner = snapshot.winner!;
      game.dataset['winner'] = String(winner + 1);
      setText(resultsTitle, `${names[winner]} wins!`);
      setText(resultsDetail, `${snapshot.wins[winner]} runs to ${snapshot.wins[winner === 0 ? 1 : 0]}`);
      show('results');
    },
    setNames(value) {
      names = value;
      if (last) drawTexts(last);
      if (last?.winner !== undefined) setText(resultsTitle, `${names[last.winner]} wins!`);
    },
    setPaused(value) {
      paused.hidden = !value;
    },
    destroy() {
      observer.disconnect();
      game.remove();
    },
  };
}

function newArmyView(): ArmyView {
  return { crowd: new Crowd(), x: Number.NaN, y: Number.NaN, bumpMs: 0 };
}
