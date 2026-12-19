/**
 * Phaser scene for the MFD map, the four cars, and the round HUD (P5, P6).
 * Draws the map from the pure layout module, steps the car simulation each
 * frame, and feeds the round controller. Input comes from the server connection
 * while a round is playing. Without a server, the F12 debug round drives P1 with
 * the arrow keys.
 *
 * Art comes from the "Large Parking Lot" sheets: the purchased copy when it is
 * installed locally, else the committed placeholders (D-34, D-39; artUrls.ts).
 * Markings are painted on the authoritative spot, bump, and wall rects, so the
 * art lines up with detection exactly.
 */
import Phaser from 'phaser';
import { Car } from '../sim/car';
import type { CarInput } from '../sim/car';
import { rectHasPoint, type Rect } from '../geometry/geometry';
import {
  BOUNDARY_WALL_RECTS,
  ENVIRONMENT_RECTS,
  PLANTER_RECTS,
  SLOT_COLORS,
  SPAWNS,
  SPEED_BUMPS,
  SPOTS,
  spotRect,
} from '../map/mfdMap';
import type { ServerConnection } from '../net/serverConnection';
import { hostKeyCommand, type CarPresence, type RoundController, type BoardRow, type RoundPhase } from '../round/roundController';
import type { CarSample } from '../tasks/taskManager';
import { formatBoardRow, formatRemaining } from '../ui/roundText';
import { ART_FRAMES, SHEETS, carFrame, type ArtFrame } from './artSheets';
import { SHEET_URLS } from './artUrls';
import { MAP_COLS, MAP_ROWS, MAP_OFFSET_Y, TILE } from './mfdLayout';

export const SCREEN_WIDTH = 1920;
export const SCREEN_HEIGHT = 1080;

/** Car opacity by slot presence: absent cars stay visible but faded. */
const PRESENCE_ALPHA: Record<CarPresence, number> = { driving: 1, reserved: 0.5, empty: 0.25 };

/** How long a notice such as "P1 parked!" stays on the state line (hud.gd NOTICE_SEC). */
const NOTICE_MS = 2000;

/** Ring road, two cells wide inside the border cells (mfdLayout RING_WIDTH). */
const RING_OUTER: Rect = { x: TILE, y: MAP_OFFSET_Y + TILE, width: (MAP_COLS - 2) * TILE, height: (MAP_ROWS - 2) * TILE };
const RING_INNER: Rect = {
  x: 3 * TILE,
  y: MAP_OFFSET_Y + 3 * TILE,
  width: (MAP_COLS - 6) * TILE,
  height: (MAP_ROWS - 6) * TILE,
};
const RING_CENTER: Rect = {
  x: 2 * TILE,
  y: MAP_OFFSET_Y + 2 * TILE,
  width: (MAP_COLS - 4) * TILE,
  height: (MAP_ROWS - 4) * TILE,
};

const PAINT_WHITE = 0xf4f4f0;
const PAINT_YELLOW = 0xf2c230;

/** Displayed car length; the sprite is a little longer than the 73.75 px collision box. */
const CAR_SPRITE_LENGTH = 80;

const UI_FONT = '"Segoe UI", "Trebuchet MS", Arial, sans-serif';
const MONO_FONT = 'Consolas, "Courier New", monospace';
const PANEL_COLOR = 0x10141a;
const PANEL_ALPHA = 0.82;

export interface MfdSceneOptions {
  /** Server connection, or null for the local debug round. */
  connection: ServerConnection | null;
  controller: RoundController;
}

interface CarEntry {
  car: Car;
  view: Phaser.GameObjects.Container;
  presence: CarPresence;
  badge: Phaser.GameObjects.Text;
}

interface BoardLine {
  marker: Phaser.GameObjects.Rectangle;
  text: Phaser.GameObjects.Text;
}

function colorHex(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

export class MfdScene extends Phaser.Scene {
  private readonly cars = new Map<number, CarEntry>();
  private cursors: Phaser.Types.Input.Keyboard.CursorKeys | null = null;

  private timerText: Phaser.GameObjects.Text | null = null;
  private stateText: Phaser.GameObjects.Text | null = null;
  private boardPanel: Phaser.GameObjects.Graphics | null = null;
  private readonly boardLines: BoardLine[] = [];
  private resultsPanel: Phaser.GameObjects.Container | null = null;
  private resultsText: Phaser.GameObjects.Text | null = null;
  private statusText: Phaser.GameObjects.Text | null = null;

  private lastPhase: RoundPhase = 'attract';
  private notice: string | null = null;
  private noticeUntilMs = 0;

  constructor(private readonly options: MfdSceneOptions) {
    super('mfd');
  }

  preload(): void {
    for (const sheet of SHEETS) {
      this.load.image(sheet.key, SHEET_URLS.urls[sheet.key]);
    }
  }

  create(): void {
    console.info(`Parking-lot art: ${SHEET_URLS.purchasedCount} of ${SHEETS.length} sheets from the purchased pack.`);
    this.drawMap();
    this.createCars();
    this.createHud();
    this.cursors = this.input.keyboard?.createCursorKeys() ?? null;
    this.bindKeys();
    this.options.connection?.on('hostDenied', ({ command, message, code }) => {
      this.showNotice(`Host ${command} denied: ${message !== '' ? message : code}`);
    });
    this.options.controller.onNotice = (text) => {
      this.notice = text;
      this.noticeUntilMs = this.time.now + NOTICE_MS;
    };
  }

  /** Number of cars drawn on the map (one per slot). Read by the browser smoke test. */
  carCount(): number {
    return this.cars.size;
  }

  override update(_time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs, 100) / 1000;
    const controller = this.options.controller;
    this.options.connection?.tick(dt);
    this.respawnOnRoundChange();

    const drivable = controller.drivable();
    const samples = new Map<number, CarSample>();
    for (const [slot, entry] of this.cars) {
      const presence = controller.carPresence(slot);
      if (presence !== entry.presence) {
        // A kicked or departed slot's car goes back to its spawn.
        if (presence === 'empty') this.respawn(slot, entry);
        entry.view.setAlpha(PRESENCE_ALPHA[presence]);
        entry.badge.setAlpha(PRESENCE_ALPHA[presence]);
        entry.presence = presence;
      }
      if (drivable && presence === 'driving') {
        const result = entry.car.step(dt, this.inputFor(slot), ENVIRONMENT_RECTS);
        controller.handleCarStep(slot, result);
      } else {
        // Paused, results, lobby, or a disconnected slot (D-24): the car holds still.
        entry.car.stop();
      }
      this.placeCar(entry);
      samples.set(slot, {
        position: entry.car.position,
        rotation: entry.car.rotation,
        speed: entry.car.velocityLength(),
      });
    }
    controller.update(dt, samples);
    this.renderHud();
  }

  /**
   * Cars return to their spawn points when a round starts, is reset, ends the
   * session, or is abandoned after a lost connection (not on resume).
   */
  private respawnOnRoundChange(): void {
    const phase = this.options.controller.phase;
    const previous = this.lastPhase;
    this.lastPhase = phase;
    if (phase === previous) return;
    const starting = phase === 'playing' && previous !== 'paused';
    if (!starting && phase !== 'ready' && phase !== 'ended' && phase !== 'attract') return;
    for (const [slot, entry] of this.cars) {
      this.respawn(slot, entry);
    }
  }

  private respawn(slot: number, entry: CarEntry): void {
    const spawn = SPAWNS[slot];
    if (spawn === undefined) return;
    entry.car.reset(spawn.pos, (spawn.facingDeg * Math.PI) / 180);
  }

  private inputFor(slot: number): CarInput {
    const controller = this.options.controller;
    if (!controller.drivable()) {
      return { steer: 0, throttle: 0 };
    }
    if (this.options.connection !== null) {
      const sample = this.options.connection.getInput(slot);
      return { steer: sample.steer, throttle: sample.throttle };
    }
    if (slot !== 1 || this.cursors === null) {
      return { steer: 0, throttle: 0 };
    }
    const steer = (this.cursors.right.isDown ? 1 : 0) - (this.cursors.left.isDown ? 1 : 0);
    const throttle = (this.cursors.up.isDown ? 1 : 0) - (this.cursors.down.isDown ? 1 : 0);
    return { steer, throttle };
  }

  private bindKeys(): void {
    const keyboard = this.input.keyboard;
    if (keyboard === null) return;

    const hostKey = (key: 'Enter' | 'p' | 'r', event?: KeyboardEvent) => {
      // Holding a key repeats keydown; send one request per press.
      if (event?.repeat === true) return;
      const command = hostKeyCommand(this.options.controller.phase, key);
      const connection = this.options.connection;
      // Without a server, Enter only restarts a finished debug round.
      if (connection === null && command === 'start') {
        this.options.controller.restartDebugRound();
        return;
      }
      // Otherwise host keys only reach the server; without a connection they do nothing (Godot parity).
      if (command !== null && connection !== null && connection.isConnected()) {
        connection.sendHostRequest(command);
      }
    };
    keyboard.on('keydown-ENTER', (event: KeyboardEvent) => hostKey('Enter', event));
    keyboard.on('keydown-P', (event: KeyboardEvent) => hostKey('p', event));
    keyboard.on('keydown-R', (event: KeyboardEvent) => hostKey('r', event));
    keyboard.on('keydown-F12', () => {
      if (!this.options.controller.toggleDebugDrive()) {
        this.showNotice('Disconnect from the server to use the debug round');
      }
    });
  }

  private showNotice(text: string): void {
    this.notice = text;
    this.noticeUntilMs = this.time.now + NOTICE_MS;
  }

  /** Registers a sheet region as a named frame once and returns the frame name. */
  private frame(frame: ArtFrame): string {
    const texture = this.textures.get(frame.sheet);
    const name = `${frame.x}_${frame.y}_${frame.width}_${frame.height}`;
    if (!texture.has(name)) {
      texture.add(name, 0, frame.x, frame.y, frame.width, frame.height);
    }
    return name;
  }

  private image(x: number, y: number, frame: ArtFrame): Phaser.GameObjects.Image {
    return this.add.image(x, y, frame.sheet, this.frame(frame));
  }

  private drawMap(): void {
    this.drawGround();
    this.drawDecals();
    const paint = this.add.graphics();
    this.paintRing(paint);
    this.drawBays(paint);
    this.drawBumps();
    this.drawPlanters();
    this.drawWalls();
  }

  /** Asphalt over the whole screen, variants mixed per cell so it does not read as a grid. */
  private drawGround(): void {
    const ground = this.add.renderTexture(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT).setOrigin(0, 0);
    const variants = ART_FRAMES.asphalt;
    for (let row = -1; row <= MAP_ROWS; row++) {
      for (let column = 0; column < MAP_COLS; column++) {
        const hash = Math.abs((column * 73856093) ^ (row * 19349663)) % variants.length;
        const frame = variants[hash] as ArtFrame;
        const edge = Math.min(column, MAP_COLS - 1 - column, row, MAP_ROWS - 1 - row);
        // The ring road and the kerb cells are a shade darker than the parking area.
        const tint = edge <= 2 ? 0xc4c4ca : 0xffffff;
        ground.drawFrame(frame.sheet, this.frame(frame), column * TILE, row * TILE + MAP_OFFSET_Y, 1, tint);
      }
    }
  }

  /** Lane edges of the ring road and a dashed centre line that stops at the bumps. */
  private paintRing(g: Phaser.GameObjects.Graphics): void {
    g.lineStyle(3, PAINT_WHITE, 0.55);
    g.strokeRect(RING_OUTER.x, RING_OUTER.y, RING_OUTER.width, RING_OUTER.height);
    g.lineStyle(4, PAINT_WHITE, 0.8);
    g.strokeRect(RING_INNER.x, RING_INNER.y, RING_INNER.width, RING_INNER.height);

    const { x, y, width, height } = RING_CENTER;
    const corners = [
      { x, y },
      { x: x + width, y },
      { x: x + width, y: y + height },
      { x, y: y + height },
    ];
    g.lineStyle(4, PAINT_YELLOW, 0.85);
    const dash = 26;
    const gap = 22;
    for (let i = 0; i < corners.length; i++) {
      const from = corners[i] as { x: number; y: number };
      const to = corners[(i + 1) % corners.length] as { x: number; y: number };
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      const ux = (to.x - from.x) / length;
      const uy = (to.y - from.y) / length;
      for (let d = gap / 2; d + dash <= length; d += dash + gap) {
        const mid = { x: from.x + ux * (d + dash / 2), y: from.y + uy * (d + dash / 2) };
        if (SPEED_BUMPS.some((bump) => rectHasPoint(grow(bump, gap), mid))) continue;
        g.lineBetween(from.x + ux * d, from.y + uy * d, from.x + ux * (d + dash), from.y + uy * (d + dash));
      }
    }
  }

  /** Bay lines on the spot rects (open at the south entry), a wheel stop, and the label. */
  private drawBays(g: Phaser.GameObjects.Graphics): void {
    for (let index = 0; index < SPOTS.length; index++) {
      const rect = spotRect(index);
      const left = rect.x;
      const right = rect.x + rect.width;
      const top = rect.y;
      const bottom = rect.y + rect.height;

      g.fillStyle(0x000000, 0.12);
      g.fillRect(left, top, rect.width, rect.height);
      g.lineStyle(5, PAINT_WHITE, 0.95);
      g.beginPath();
      g.moveTo(left, bottom);
      g.lineTo(left, top);
      g.lineTo(right, top);
      g.lineTo(right, bottom);
      g.strokePath();

      this.image(left + rect.width / 2, top + 20, ART_FRAMES.wheelStop);
      this.add
        .text(left + rect.width / 2, bottom - 24, SPOTS[index]?.label ?? '', {
          fontFamily: UI_FONT,
          fontSize: '24px',
          fontStyle: 'bold',
          color: '#f4f4f0',
        })
        .setOrigin(0.5)
        .setAlpha(0.8);
    }
  }

  /** Wear on the asphalt: oil under each bay, a few cracks, and skid marks on the ring. */
  private drawDecals(): void {
    const pick = <T>(list: readonly T[], index: number): T => list[index % list.length] as T;
    for (let index = 0; index < SPOTS.length; index++) {
      const rect = spotRect(index);
      this.image(rect.x + rect.width / 2, rect.y + rect.height / 2 + 6, pick(ART_FRAMES.oil, index)).setAlpha(0.45);
    }
    const cracks = [
      { x: 600, y: 300 },
      { x: 1330, y: 290 },
      { x: 960, y: 770 },
      { x: 430, y: 760 },
      { x: 1590, y: 760 },
    ];
    cracks.forEach((at, index) => {
      this.image(at.x, at.y, pick(ART_FRAMES.cracks, index)).setAlpha(0.6).setAngle(index * 70);
    });
    this.image(1180, 380, pick(ART_FRAMES.oil, 1)).setAlpha(0.35);
    this.image(720, 720, pick(ART_FRAMES.oil, 3)).setAlpha(0.35);
    // Skid marks run along the ring road.
    const skids = [
      { x: 96, y: 330, angle: 0 },
      { x: 1824, y: 760, angle: 180 },
      { x: 1180, y: 108, angle: 90 },
      { x: 300, y: 972, angle: -90 },
    ];
    skids.forEach((at, index) => {
      this.image(at.x, at.y, pick(ART_FRAMES.skids, index)).setAlpha(0.4).setAngle(at.angle);
    });
  }

  /** One rubber bump laid across the road in the middle of each bump strip. */
  private drawBumps(): void {
    for (const bump of SPEED_BUMPS) {
      const image = this.image(bump.x + bump.width / 2, bump.y + bump.height / 2, ART_FRAMES.bump);
      if (bump.height >= bump.width) {
        image.setRotation(Math.PI / 2);
      }
    }
  }

  /** Raised concrete beds with bushes on the solid planter rects. */
  private drawPlanters(): void {
    const g = this.add.graphics();
    for (const planter of PLANTER_RECTS) {
      g.fillStyle(0x000000, 0.25);
      g.fillRoundedRect(planter.x + 3, planter.y + 5, planter.width, planter.height, 8);
      g.fillStyle(0xa3a5a8, 1);
      g.fillRoundedRect(planter.x, planter.y, planter.width, planter.height, 8);
      g.fillStyle(0x4a3a2a, 1);
      g.fillRoundedRect(planter.x + 7, planter.y + 7, planter.width - 14, planter.height - 14, 4);
      g.lineStyle(2, 0x6e7074, 1);
      g.strokeRoundedRect(planter.x + 1, planter.y + 1, planter.width - 2, planter.height - 2, 8);
    }
    for (const planter of PLANTER_RECTS) {
      for (let i = 0; i < 4; i++) {
        const x = planter.x + 26 + (i % 2) * 44;
        const y = planter.y + 26 + Math.floor(i / 2) * 44;
        this.image(x, y, ART_FRAMES.bushes[(i + 1) % 2] as ArtFrame).setScale(0.95);
      }
    }
  }

  /** Concrete kerb on the boundary wall rects (the collision boundary). */
  private drawWalls(): void {
    const g = this.add.graphics();
    g.fillStyle(0x9a9ca0, 1);
    for (const wall of BOUNDARY_WALL_RECTS) {
      g.fillRect(wall.x, wall.y, wall.width, wall.height);
    }
    // Inner edge: a light lip and a dark shadow line onto the asphalt.
    const inner = { x: 20, y: 20, width: SCREEN_WIDTH - 40, height: SCREEN_HEIGHT - 40 };
    g.lineStyle(3, 0xc9cbce, 1);
    g.strokeRect(inner.x + 1.5, inner.y + 1.5, inner.width - 3, inner.height - 3);
    g.lineStyle(4, 0x000000, 0.3);
    g.strokeRect(inner.x + 5, inner.y + 5, inner.width - 10, inner.height - 10);
    // Kerb joints every two cells.
    g.lineStyle(2, 0x77797d, 1);
    for (let x = 2 * TILE; x < SCREEN_WIDTH; x += 2 * TILE) {
      g.lineBetween(x, 0, x, 20);
      g.lineBetween(x, SCREEN_HEIGHT - 20, x, SCREEN_HEIGHT);
    }
    for (let y = 2 * TILE + MAP_OFFSET_Y; y < SCREEN_HEIGHT; y += 2 * TILE) {
      g.lineBetween(0, y, 20, y);
      g.lineBetween(SCREEN_WIDTH - 20, y, SCREEN_WIDTH, y);
    }
  }

  private createCars(): void {
    for (const [slotText, spawn] of Object.entries(SPAWNS)) {
      const slot = Number(slotText);
      const car = new Car(spawn.pos, (spawn.facingDeg * Math.PI) / 180);
      const frame = carFrame(slot);
      const scale = CAR_SPRITE_LENGTH / frame.height;

      const shadow = this.add.rectangle(4, 5, CAR_SPRITE_LENGTH - 6, frame.width * scale - 8, 0x000000, 0.32);
      // The sheet cars point up; rotation 0 in the simulation points along +x.
      const body = this.image(0, 0, frame).setScale(scale).setRotation(Math.PI / 2);
      const view = this.add.container(0, 0, [shadow, body]);

      const color = SLOT_COLORS[slot] ?? 0xffffff;
      const badge = this.add
        .text(0, 0, `P${slot}`, {
          fontFamily: UI_FONT,
          fontSize: '17px',
          fontStyle: 'bold',
          color: '#111111',
          backgroundColor: colorHex(color),
          padding: { x: 7, y: 2 },
        })
        .setOrigin(0.5)
        .setDepth(10);

      view.setAlpha(PRESENCE_ALPHA.empty);
      badge.setAlpha(PRESENCE_ALPHA.empty);
      const entry: CarEntry = { car, view, badge, presence: 'empty' };
      this.placeCar(entry);
      this.cars.set(slot, entry);
    }
  }

  private placeCar(entry: CarEntry): void {
    const { x, y } = entry.car.position;
    entry.view.setPosition(x, y).setRotation(entry.car.rotation);
    entry.badge.setPosition(Math.round(x), Math.round(y - CAR_SPRITE_LENGTH / 2 - 14));
  }

  private createHud(): void {
    const depth = 20;
    this.timerText = this.add
      .text(SCREEN_WIDTH - 28, 28, '', {
        fontFamily: MONO_FONT,
        fontSize: '60px',
        fontStyle: 'bold',
        color: '#ffffff',
        backgroundColor: colorHex(PANEL_COLOR),
        padding: { x: 18, y: 6 },
      })
      .setOrigin(1, 0)
      .setAlpha(0.92)
      .setDepth(depth);

    this.stateText = this.add
      .text(SCREEN_WIDTH / 2, 28, '', {
        fontFamily: UI_FONT,
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#ffffff',
        backgroundColor: colorHex(PANEL_COLOR),
        padding: { x: 22, y: 10 },
      })
      .setOrigin(0.5, 0)
      .setAlpha(0.92)
      .setDepth(depth);

    this.boardPanel = this.add.graphics().setDepth(depth);
    for (let i = 0; i < 4; i++) {
      const y = 44 + i * 38;
      const marker = this.add.rectangle(54, y, 12, 26, 0xffffff).setDepth(depth + 1).setVisible(false);
      const text = this.add
        .text(70, y, '', { fontFamily: MONO_FONT, fontSize: '24px', color: '#f4f4f0' })
        .setOrigin(0, 0.5)
        .setDepth(depth + 1);
      this.boardLines.push({ marker, text });
    }

    this.statusText = this.add
      .text(28, SCREEN_HEIGHT - 28, '', {
        fontFamily: UI_FONT,
        fontSize: '18px',
        color: '#d8dade',
        backgroundColor: colorHex(PANEL_COLOR),
        padding: { x: 12, y: 6 },
      })
      .setOrigin(0, 1)
      .setAlpha(0.85)
      .setDepth(depth);

    const resultsBackground = this.add.graphics();
    this.resultsText = this.add
      .text(0, 0, '', {
        fontFamily: MONO_FONT,
        fontSize: '32px',
        color: '#ffffff',
        align: 'center',
        lineSpacing: 10,
      })
      .setOrigin(0.5);
    this.resultsPanel = this.add
      .container(SCREEN_WIDTH / 2, SCREEN_HEIGHT / 2, [resultsBackground, this.resultsText])
      .setDepth(depth + 2)
      .setVisible(false);
  }

  private renderBoard(rows: BoardRow[]): void {
    const panel = this.boardPanel;
    if (panel === null) return;
    panel.clear();
    let width = 0;
    this.boardLines.forEach((line, index) => {
      const row = rows[index];
      line.marker.setVisible(row !== undefined);
      line.text.setText(row === undefined ? '' : formatBoardRow(row));
      if (row !== undefined) {
        line.marker.setFillStyle(SLOT_COLORS[row.slot] ?? 0xffffff);
        width = Math.max(width, line.text.width);
      }
    });
    if (rows.length === 0) return;
    panel.fillStyle(PANEL_COLOR, PANEL_ALPHA);
    panel.fillRoundedRect(28, 22, width + 62, Math.min(rows.length, 4) * 38 + 8, 10);
  }

  private renderResults(lines: string[]): void {
    const panel = this.resultsPanel;
    const text = this.resultsText;
    if (panel === null || text === null) return;
    text.setText(lines.join('\n'));
    const background = panel.getAt(0) as Phaser.GameObjects.Graphics;
    const width = text.width + 96;
    const height = text.height + 72;
    background.clear();
    background.fillStyle(PANEL_COLOR, 0.92);
    background.fillRoundedRect(-width / 2, -height / 2, width, height, 16);
    background.lineStyle(3, PAINT_YELLOW, 0.9);
    background.strokeRoundedRect(-width / 2, -height / 2, width, height, 16);
  }

  private renderHud(): void {
    const controller = this.options.controller;
    const connection = this.options.connection;

    this.timerText?.setText(formatRemaining(controller.remainingMs()));

    const notice = this.notice !== null && this.time.now < this.noticeUntilMs ? this.notice : null;
    const stateLine = notice ?? controller.stateText();
    this.stateText?.setText(stateLine).setVisible(stateLine !== '');

    this.renderBoard(controller.boardRows());

    const showResults = controller.phase === 'results';
    this.resultsPanel?.setVisible(showResults);
    if (showResults) {
      this.renderResults(['Round over',controller.winnerLine(), '', ...controller.resultLines()]);
    }

    if (connection === null) {
      this.statusText?.setText(controller.isDebugDrive() ? 'Debug round: arrows drive P1 · Enter restarts after the results · F12 stops' : 'No server · F12 starts a debug round');
    } else {
      const link = connection.isConnected() ? 'connected' : 'disconnected';
      // The round phase, not the connection's: the connection's phase is not updated when the round ends locally.
      this.statusText?.setText(`Server ${link} · phase ${controller.phase}`);
    }
  }
}

function grow(rect: Rect, by: number): Rect {
  return { x: rect.x - by, y: rect.y - by, width: rect.width + 2 * by, height: rect.height + 2 * by };
}

/** Phaser game configuration for the fullscreen laptop page (1920x1080). */
export function gameConfig(scene: MfdScene, parent: string): Phaser.Types.Core.GameConfig {
  return {
    type: Phaser.AUTO,
    parent,
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT,
    backgroundColor: '#2b2d31',
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    scene,
  };
}
