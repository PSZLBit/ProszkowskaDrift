/**
 * Phaser scene for the MFD map, the four cars, and the round HUD (P5, P6).
 * Draws the map from the pure layout module, steps the car simulation each
 * frame, and feeds the round controller. Input comes from the server connection
 * while a round is playing. Without a server, the F12 debug round drives P1 with
 * the arrow keys.
 *
 * Rendering uses primitives, not the purchased art (D-35 swap comes later).
 */
import Phaser from 'phaser';
import { Car } from '../sim/car';
import type { CarInput } from '../sim/car';
import {
  BOUNDARY_WALL_RECTS,
  CAR_SIZE,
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
import { bayCells, bumpCells, cellKind, MAP_COLS, MAP_ROWS, MAP_OFFSET_Y, TILE, type CellKind } from './mfdLayout';

export const SCREEN_WIDTH = 1920;
export const SCREEN_HEIGHT = 1080;

/** Car opacity by slot presence: absent cars stay visible but faded. */
const PRESENCE_ALPHA: Record<CarPresence, number> = { driving: 1, reserved: 0.5, empty: 0.25 };

/** How long a notice such as "P1 parked!" stays on the state line (hud.gd NOTICE_SEC). */
const NOTICE_MS = 2000;

const CELL_COLORS: Record<CellKind, number> = {
  grass_a: 0x3f7d3a,
  grass_b: 0x367033,
  kerb: 0xb8b8b8,
  ring: 0x3a3a3a,
  lot_a: 0x5c5c5c,
  lot_b: 0x555555,
};

const HUD_FONT = 'monospace';

export interface MfdSceneOptions {
  /** Server connection, or null for the local debug round. */
  connection: ServerConnection | null;
  controller: RoundController;
}

interface CarEntry {
  car: Car;
  view: Phaser.GameObjects.Container;
  presence: CarPresence;
}

export class MfdScene extends Phaser.Scene {
  private readonly cars = new Map<number, CarEntry>();
  private cursors: Phaser.Types.Input.Keyboard.CursorKeys | null = null;

  private timerText: Phaser.GameObjects.Text | null = null;
  private stateText: Phaser.GameObjects.Text | null = null;
  private boardText: Phaser.GameObjects.Text | null = null;
  private resultsText: Phaser.GameObjects.Text | null = null;
  private statusText: Phaser.GameObjects.Text | null = null;

  private lastPhase: RoundPhase = 'attract';
  private notice: string | null = null;
  private noticeUntilMs = 0;

  constructor(private readonly options: MfdSceneOptions) {
    super('mfd');
  }

  create(): void {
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
        entry.presence = presence;
      }
      if (drivable && presence === 'driving') {
        const result = entry.car.step(dt, this.inputFor(slot), ENVIRONMENT_RECTS);
        if (result.collisionStarted) {
          controller.handleCollision(slot);
        }
      } else {
        // Paused, results, lobby, or a disconnected slot (D-24): the car holds still.
        entry.car.stop();
      }
      entry.view.setPosition(entry.car.position.x, entry.car.position.y);
      entry.view.setRotation(entry.car.rotation);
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

  private drawMap(): void {
    const g = this.add.graphics();
    for (let y = 0; y < MAP_ROWS; y++) {
      for (let x = 0; x < MAP_COLS; x++) {
        g.fillStyle(CELL_COLORS[cellKind(x, y)], 1);
        g.fillRect(x * TILE, y * TILE + MAP_OFFSET_Y, TILE, TILE);
      }
    }

    for (const spot of SPOTS.keys()) {
      const rect = spotRect(spot);
      g.lineStyle(4, 0xf2f2f2, 0.9);
      g.strokeRect(rect.x, rect.y, rect.width, rect.height);
      // The bay art is the 2x3 cell block; drawn as a faint band so the rect stays readable.
      const bay = bayCells(spot);
      g.fillStyle(0x6e6e6e, 0.6);
      for (const cell of bay.cells) {
        g.fillRect(cell.x * TILE, cell.y * TILE + MAP_OFFSET_Y, TILE, TILE);
      }
      this.add
        .text(rect.x + rect.width / 2, rect.y + rect.height / 2, SPOTS[spot]?.label ?? '', {
          fontFamily: HUD_FONT,
          fontSize: '28px',
          color: '#ffffff',
        })
        .setOrigin(0.5);
    }

    for (const bump of SPEED_BUMPS) {
      for (const cell of bumpCells(bump)) {
        g.fillStyle(0xf2c200, 1);
        g.fillRect(cell.x * TILE, cell.y * TILE + MAP_OFFSET_Y, TILE, TILE);
        g.lineStyle(6, 0x111111, 1);
        g.lineBetween(cell.x * TILE, cell.y * TILE + MAP_OFFSET_Y, cell.x * TILE + TILE, cell.y * TILE + MAP_OFFSET_Y + TILE);
      }
    }

    g.fillStyle(0x6b4f2a, 1);
    for (const planter of PLANTER_RECTS) {
      g.fillRect(planter.x, planter.y, planter.width, planter.height);
    }
    g.fillStyle(0x8a8a8a, 1);
    for (const wall of BOUNDARY_WALL_RECTS) {
      g.fillRect(wall.x, wall.y, wall.width, wall.height);
    }
  }

  private createCars(): void {
    for (const [slotText, spawn] of Object.entries(SPAWNS)) {
      const slot = Number(slotText);
      const car = new Car(spawn.pos, (spawn.facingDeg * Math.PI) / 180);
      const body = this.add.rectangle(0, 0, CAR_SIZE.width, CAR_SIZE.height, SLOT_COLORS[slot] ?? 0xffffff);
      body.setStrokeStyle(3, 0x000000, 0.6);
      const label = this.add
        .text(0, 0, `P${slot}`, { fontFamily: HUD_FONT, fontSize: '18px', color: '#000000' })
        .setOrigin(0.5);
      const view = this.add.container(car.position.x, car.position.y, [body, label]);
      view.setRotation(car.rotation);
      view.setAlpha(PRESENCE_ALPHA.empty);
      this.cars.set(slot, { car, view, presence: 'empty' });
    }
  }

  private createHud(): void {
    const style = { fontFamily: HUD_FONT, color: '#ffffff', backgroundColor: '#00000099' };
    this.timerText = this.add.text(SCREEN_WIDTH - 24, 16, '', { ...style, fontSize: '64px' }).setOrigin(1, 0);
    this.stateText = this.add.text(SCREEN_WIDTH / 2, 16, '', { ...style, fontSize: '32px' }).setOrigin(0.5, 0);
    this.boardText = this.add.text(24, 16, '', { ...style, fontSize: '26px' });
    this.statusText = this.add.text(24, SCREEN_HEIGHT - 40, '', { ...style, fontSize: '20px' });
    this.resultsText = this.add
      .text(SCREEN_WIDTH / 2, SCREEN_HEIGHT / 2, '', { ...style, fontSize: '34px', align: 'center' })
      .setOrigin(0.5)
      .setVisible(false);
  }

  private renderHud(): void {
    const controller = this.options.controller;
    const connection = this.options.connection;

    this.timerText?.setText(formatRemaining(controller.remainingMs()));

    const notice = this.notice !== null && this.time.now < this.noticeUntilMs ? this.notice : null;
    this.stateText?.setText(notice ?? controller.stateText());

    this.boardText?.setText(controller.boardRows().map((row: BoardRow) => formatBoardRow(row)).join('\n'));

    const showResults = controller.phase === 'results';
    this.resultsText?.setVisible(showResults);
    if (showResults) {
      const lines = [`Round over`, controller.winnerLine(), '', ...controller.resultLines()];
      this.resultsText?.setText(lines.join('\n'));
    }

    if (connection === null) {
      this.statusText?.setText(controller.isDebugDrive() ? 'Debug round: arrows drive P1 · Enter restarts after the results · F12 stops' : 'No server · F12 starts a debug round');
    } else {
      const link = connection.isConnected() ? 'connected' : 'disconnected';
      this.statusText?.setText(`Server ${link} · phase ${connection.phase()}`);
    }
  }
}

/** Phaser game configuration for the fullscreen laptop page (1920x1080). */
export function gameConfig(scene: MfdScene, parent: string): Phaser.Types.Core.GameConfig {
  return {
    type: Phaser.AUTO,
    parent,
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT,
    backgroundColor: '#1d1d1d',
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    scene,
  };
}
