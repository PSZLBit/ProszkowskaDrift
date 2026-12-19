/**
 * Top-down arcade car (D-19). Port of `game/scripts/car.gd`.
 *
 * Model: throttle and brake/reverse, steering that depends on the signed speed
 * (no turn at zero speed), coast friction, and a max speed. No drift in MVP.
 * Movement is integrated per frame and blocked by the static environment with
 * a per-axis slide; a contact halves the speed (game-design.md). No physics
 * library: the car is an oriented rectangle against axis-aligned rectangles.
 */
import { rotate, type Rect, type Vec2 } from '../geometry/geometry';
import { BUMP_KICK_DEG, BUMP_SLOW_SPEED, BUMP_TRIGGER_SPEED, bumpAt, CAR_SIZE } from '../map/mfdMap';
import { carOverlapsAny } from './collision';

export interface CarConfig {
  /** Max forward speed, px/s. */
  maxSpeed: number;
  /** Max reverse speed, px/s. */
  maxReverseSpeed: number;
  /** Throttle acceleration, px/s^2. */
  acceleration: number;
  /** Brake deceleration, px/s^2. */
  brakeAcceleration: number;
  /** Deceleration when neither accelerating nor braking, px/s^2. */
  coastFriction: number;
  /** Turn rate at full forward speed, degrees per second. */
  maxTurnSpeedDeg: number;
}

/** Provisional tuning values from game-design.md; final values follow playtest. */
export const DEFAULT_CAR_CONFIG: CarConfig = {
  maxSpeed: 400,
  maxReverseSpeed: 200,
  acceleration: 500,
  brakeAcceleration: 800,
  coastFriction: 250,
  maxTurnSpeedDeg: 220,
};

export interface CarInput {
  /** -1 (left) to 1 (right). */
  steer: number;
  /** -1 (brake/reverse) to 1 (throttle). */
  throttle: number;
}

export interface StepResult {
  /** True on the first frame of a contact with the environment. */
  collisionStarted: boolean;
  /** True when a fast entry into a bump strip triggered this frame. */
  bumpHit: boolean;
}

const DEG_TO_RAD = Math.PI / 180;

function moveToward(current: number, target: number, maxDelta: number): number {
  if (Math.abs(target - current) <= maxDelta) {
    return target;
  }
  return current + Math.sign(target - current) * maxDelta;
}

export class Car {
  position: Vec2;
  /** Heading in radians. */
  rotation: number;
  /** Signed forward speed, px/s; positive is forward. */
  speed = 0;
  /** Velocity used for detection (post-collision), px/s. */
  velocity: Vec2 = { x: 0, y: 0 };
  steer = 0;
  throttle = 0;

  private wasTouching = false;
  private lastBump = -1;

  constructor(
    position: Vec2,
    rotation: number,
    private readonly config: CarConfig = DEFAULT_CAR_CONFIG,
    /** Random source for the bump kick side. Injected for deterministic tests. */
    private readonly random: () => number = Math.random,
  ) {
    this.position = { ...position };
    this.rotation = rotation;
  }

  /** Advances the car one frame. `obstacles` are the solid rectangles. */
  step(dt: number, input: CarInput, obstacles: readonly Rect[]): StepResult {
    this.steer = input.steer;
    this.throttle = input.throttle;

    this.applyThrottle(dt);
    const previousRotation = this.rotation;
    this.applySteering(dt);
    // Turning in place must not push the car into an obstacle: from an
    // overlapping pose no translation is free, so the car would be stuck.
    if (
      this.rotation !== previousRotation &&
      carOverlapsAny(this.position, this.rotation, CAR_SIZE, obstacles) &&
      !carOverlapsAny(this.position, previousRotation, CAR_SIZE, obstacles)
    ) {
      this.rotation = previousRotation;
    }

    this.velocity = this.forward(this.speed);
    const move = this.moveWithSlide(
      { x: this.velocity.x * dt, y: this.velocity.y * dt },
      obstacles,
    );
    this.position = move.position;

    const bumpHit = this.checkSpeedBump();

    // A contact slows the car. The velocity is halved with the speed so a
    // same-frame reader sees the post-collision value.
    const touching = move.touched;
    if (touching) {
      this.speed *= 0.5;
      this.velocity = { x: this.velocity.x * 0.5, y: this.velocity.y * 0.5 };
    }
    const collisionStarted = touching && !this.wasTouching;
    this.wasTouching = touching;
    return { collisionStarted, bumpHit };
  }

  /** Puts the car back at a start pose, standing still. */
  reset(position: Vec2, rotation: number): void {
    this.position = { ...position };
    this.rotation = rotation;
    this.speed = 0;
    this.velocity = { x: 0, y: 0 };
    this.steer = 0;
    this.throttle = 0;
    this.wasTouching = false;
    this.lastBump = -1;
  }

  /** Halts the car on its current pose, for example when the round pauses or ends. */
  stop(): void {
    this.speed = 0;
    this.velocity = { x: 0, y: 0 };
    this.steer = 0;
    this.throttle = 0;
  }

  /** Length of the velocity vector, px/s. */
  velocityLength(): number {
    return Math.hypot(this.velocity.x, this.velocity.y);
  }

  /** Adjusts the signed speed from the throttle value. */
  applyThrottle(dt: number): void {
    const c = this.config;
    if (this.throttle > 0) {
      this.speed = moveToward(this.speed, c.maxSpeed * this.throttle, c.acceleration * dt);
    } else if (this.throttle < 0) {
      this.speed = moveToward(this.speed, -c.maxReverseSpeed * -this.throttle, c.brakeAcceleration * dt);
    } else {
      this.speed = moveToward(this.speed, 0, c.coastFriction * dt);
    }
  }

  /**
   * Turns by the steer value scaled by the signed speed. No turning at zero
   * speed, and turning reverses while backing up.
   */
  applySteering(dt: number): void {
    const speedRatio = this.speed / this.config.maxSpeed;
    this.rotation += this.steer * this.config.maxTurnSpeedDeg * DEG_TO_RAD * speedRatio * dt;
  }

  /**
   * Checks the bump strips for this frame. A fast entry (outside to inside, above
   * the trigger speed) slows the car to the crawl speed, kicks the heading to a
   * random side, and reports a hit. Returns true when the bump triggered.
   */
  checkSpeedBump(): boolean {
    const strip = bumpAt(this.position);
    const entered = strip !== -1 && strip !== this.lastBump;
    this.lastBump = strip;
    if (!entered || Math.abs(this.speed) <= BUMP_TRIGGER_SPEED) {
      return false;
    }
    const travel = Math.sign(this.speed);
    this.speed = travel * BUMP_SLOW_SPEED;
    const side = this.random() < 0.5 ? 1 : -1;
    this.rotation += side * BUMP_KICK_DEG * DEG_TO_RAD;
    this.velocity = this.forward(this.speed);
    return true;
  }

  private forward(speed: number): Vec2 {
    return rotate({ x: speed, y: 0 }, this.rotation);
  }

  /**
   * Moves by `delta` unless the car would overlap an obstacle. When blocked, each
   * axis is tried on its own, so the car slides along a wall. `touched` is true
   * when any part of the move was blocked.
   */
  private moveWithSlide(delta: Vec2, obstacles: readonly Rect[]): { position: Vec2; touched: boolean } {
    const blocked = (p: Vec2) => carOverlapsAny(p, this.rotation, CAR_SIZE, obstacles);
    const target = { x: this.position.x + delta.x, y: this.position.y + delta.y };
    if (!blocked(target)) {
      return { position: target, touched: false };
    }
    let p = { ...this.position };
    let touched = false;
    const afterX = { x: p.x + delta.x, y: p.y };
    if (blocked(afterX)) {
      touched = true;
    } else {
      p = afterX;
    }
    const afterY = { x: p.x, y: p.y + delta.y };
    if (blocked(afterY)) {
      touched = true;
    } else {
      p = afterY;
    }
    return { position: p, touched };
  }
}
