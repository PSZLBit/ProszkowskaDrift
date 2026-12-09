/**
 * Phaser scene for the MFD map and the four cars (P5). Draws the map from the
 * pure layout module and steps the car simulation each frame. Input comes from
 * the server connection, or from the arrow keys for slot 1 when no server is set.
 *
 * Rendering uses primitives, not the purchased art. The tileset swap (D-35) and
 * the round lifecycle (P6) come later.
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
import { bayCells, bumpCells, cellKind, MAP_COLS, MAP_ROWS, MAP_OFFSET_Y, TILE, type CellKind } from './mfdLayout';

export const SCREEN_WIDTH = 1920;
export const SCREEN_HEIGHT = 1080;

const CELL_COLORS: Record<CellKind, number> = {
  grass_a: 0x3f7d3a,
  grass_b: 0x367033,
  kerb: 0xb8b8b8,
  ring: 0x3a3a3a,
  lot_a: 0x5c5c5c,
  lot_b: 0x555555,
};

export interface MfdSceneOptions {
  /** Server connection to read input from, or null for keyboard debug driving. */
  connection: ServerConnection | null;
}

export class MfdScene extends Phaser.Scene {
  private readonly cars = new Map<number, { car: Car; view: Phaser.GameObjects.Container }>();
  private cursors: Phaser.Types.Input.Keyboard.CursorKeys | null = null;
  private status: Phaser.GameObjects.Text | null = null;

  constructor(private readonly options: MfdSceneOptions) {
    super('mfd');
  }

  create(): void {
    this.drawMap();
    this.createCars();
    this.cursors = this.input.keyboard?.createCursorKeys() ?? null;
    this.status = this.add.text(16, 16, '', {
      fontFamily: 'monospace',
      fontSize: '22px',
      color: '#ffffff',
      backgroundColor: '#00000088',
    });
  }

  override update(_time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs, 100) / 1000;
    this.options.connection?.tick(dt);

    for (const [slot, entry] of this.cars) {
      const car = entry.car;
      car.step(dt, this.inputFor(slot), ENVIRONMENT_RECTS);
      entry.view.setPosition(car.position.x, car.position.y);
      entry.view.setRotation(car.rotation);
    }
    this.updateStatus();
  }

  private inputFor(slot: number): CarInput {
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
          fontFamily: 'monospace',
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
        .text(0, 0, `P${slot}`, { fontFamily: 'monospace', fontSize: '18px', color: '#000000' })
        .setOrigin(0.5);
      const view = this.add.container(car.position.x, car.position.y, [body, label]);
      view.setRotation(car.rotation);
      this.cars.set(slot, { car, view });
    }
  }

  private updateStatus(): void {
    if (this.status === null) return;
    const conn = this.options.connection;
    if (conn === null) {
      this.status.setText('Debug: arrow keys drive P1 (no server)');
      return;
    }
    this.status.setText(
      `Server ${conn.isConnected() ? 'connected' : 'disconnected'} · phase ${conn.phase()} · slots ${conn.activeSlots().join(',') || '-'}`,
    );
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
