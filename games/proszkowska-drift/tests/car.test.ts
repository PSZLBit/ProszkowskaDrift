import { describe, expect, it } from 'vitest';
import { Car, DEFAULT_CAR_CONFIG } from '../src/sim/car';
import { BUMP_KICK_DEG, BUMP_SLOW_SPEED, BUMP_TRIGGER_SPEED, CAR_SIZE, ENVIRONMENT_RECTS, SPEED_BUMPS } from '../src/map/mfdMap';

const deg = (d: number) => (d * Math.PI) / 180;
const cfg = DEFAULT_CAR_CONFIG;

function carAt(x: number, y: number, rotation = 0, rng: () => number = () => 0.25): Car {
  return new Car({ x, y }, rotation, cfg, rng);
}

describe('car throttle and coasting', () => {
  it('full throttle reaches the max speed', () => {
    const car = carAt(0, 0);
    car.throttle = 1;
    car.applyThrottle(1);
    expect(car.speed).toBeCloseTo(cfg.maxSpeed, 9);
  });

  it('coasting reduces speed by the friction', () => {
    const car = carAt(0, 0);
    car.speed = cfg.maxSpeed;
    car.throttle = 0;
    car.applyThrottle(1);
    expect(car.speed).toBeCloseTo(cfg.maxSpeed - cfg.coastFriction, 9);
  });

  it('holding the brake reaches the reverse speed', () => {
    const car = carAt(0, 0);
    car.speed = cfg.maxSpeed;
    car.throttle = -1;
    car.applyThrottle(1);
    expect(car.speed).toBeCloseTo(-cfg.maxReverseSpeed, 9);
  });
});

describe('car steering', () => {
  it('does not turn at zero speed', () => {
    const car = carAt(0, 0, 0);
    car.speed = 0;
    car.steer = 1;
    car.applySteering(1);
    expect(car.rotation).toBe(0);
  });

  it('uses the maximum turn rate at full speed', () => {
    const car = carAt(0, 0, 0);
    car.speed = cfg.maxSpeed;
    car.steer = 1;
    car.applySteering(1);
    expect(car.rotation).toBeCloseTo(deg(cfg.maxTurnSpeedDeg), 9);
  });

  it('inverts direction while reversing', () => {
    const car = carAt(0, 0, 0);
    car.speed = -cfg.maxReverseSpeed;
    car.steer = 1;
    car.applySteering(1);
    expect(car.rotation).toBeCloseTo(-deg(cfg.maxTurnSpeedDeg * 0.5), 9);
  });
});

describe('speed bumps (D-41)', () => {
  it('a fast entry triggers the bump, slows the car, and kicks the heading', () => {
    const car = carAt(480, 972, -Math.PI / 2, () => 0.25);
    car.speed = 300;
    expect(car.checkSpeedBump()).toBe(true);
    expect(car.speed).toBeLessThanOrEqual(BUMP_SLOW_SPEED + 0.001);
    expect(Math.abs(car.rotation + Math.PI / 2)).toBeCloseTo(deg(BUMP_KICK_DEG), 9);
    expect(car.velocityLength()).toBeCloseTo(Math.abs(car.speed), 9);
  });

  it('staying on the strip does not retrigger', () => {
    const car = carAt(480, 972, -Math.PI / 2);
    car.speed = 300;
    expect(car.checkSpeedBump()).toBe(true);
    expect(car.checkSpeedBump()).toBe(false);
  });

  it('re-entry after leaving the strip triggers again', () => {
    const car = carAt(480, 972, -Math.PI / 2);
    car.speed = 300;
    car.checkSpeedBump();
    car.position = { x: 600, y: 972 };
    expect(car.checkSpeedBump()).toBe(false);
    car.speed = 300;
    car.position = { x: 480, y: 972 };
    expect(car.checkSpeedBump()).toBe(true);
  });

  it('the trigger speed itself does not trigger', () => {
    const car = carAt(480, 972);
    car.speed = BUMP_TRIGGER_SPEED;
    expect(car.checkSpeedBump()).toBe(false);
    expect(car.speed).toBe(BUMP_TRIGGER_SPEED);
  });

  it('a slow entry keeps its speed', () => {
    const car = carAt(480, 972);
    car.speed = 100;
    expect(car.checkSpeedBump()).toBe(false);
    expect(car.speed).toBe(100);
  });

  it('a fast reverse entry keeps reversing at the crawl speed', () => {
    const car = carAt(960, 108, Math.PI / 2);
    car.speed = -300;
    expect(car.checkSpeedBump()).toBe(true);
    expect(car.speed).toBe(-BUMP_SLOW_SPEED);
  });

  it('the kick side follows the random source', () => {
    const left = carAt(480, 972, 0, () => 0.1);
    left.speed = 300;
    left.checkSpeedBump();
    const right = carAt(480, 972, 0, () => 0.9);
    right.speed = 300;
    right.checkSpeedBump();
    expect(Math.sign(left.rotation)).toBe(1);
    expect(Math.sign(right.rotation)).toBe(-1);
  });

  it('bump strips are the six D-41 strips', () => {
    expect(SPEED_BUMPS).toHaveLength(6);
  });
});

describe('car turning next to a wall', () => {
  // Placed in open road, away from the bump strips.
  const wall = { x: 0, y: 840, width: 2000, height: 50 };

  it('does not turn into an obstacle, so the car keeps moving', () => {
    // Flush against the wall's top edge, moving along it.
    const car = carAt(960, 840 - CAR_SIZE.height / 2, 0);
    car.speed = 200;
    car.step(1 / 60, { steer: 1, throttle: 1 }, [wall]);
    expect(car.rotation).toBe(0);
    expect(car.position.x).toBeGreaterThan(960);
    expect(car.speed).toBeGreaterThan(0);
  });

  it('stop halts the car where it is and a later step does not move it', () => {
    const car = carAt(500, 500, 1);
    car.speed = 300;
    car.step(0.1, { steer: 0, throttle: 1 }, []);
    const pose = { ...car.position };
    car.stop();
    expect(car.speed).toBe(0);
    expect(car.velocityLength()).toBe(0);
    car.step(0.1, { steer: 1, throttle: 0 }, []);
    expect(car.position).toEqual(pose);
    expect(car.rotation).toBe(1);
  });

  it('reset puts the car back at rest on the given pose', () => {
    const car = carAt(10, 10, 1);
    car.speed = 300;
    car.reset({ x: 50, y: 60 }, 2);
    expect(car.position).toEqual({ x: 50, y: 60 });
    expect(car.rotation).toBe(2);
    expect(car.speed).toBe(0);
    expect(car.velocityLength()).toBe(0);
  });
});

describe('environment collisions', () => {
  it('a car pushed into the west planter is stopped, slowed, and counted once per episode', () => {
    // West planter spans x 192..288. Heading west (rotation 0 is east, so reverse).
    const car = carAt(288 + CAR_SIZE.width / 2 + 1, 540, 0);
    car.speed = -300;
    const first = car.step(1 / 60, { steer: 0, throttle: 0 }, ENVIRONMENT_RECTS);
    expect(first.collisionStarted).toBe(true);
    expect(car.position.x).toBeGreaterThan(288);
    expect(Math.abs(car.speed)).toBeLessThan(300);
    const second = car.step(1 / 60, { steer: 0, throttle: 0 }, ENVIRONMENT_RECTS);
    expect(second.collisionStarted).toBe(false);
  });

  it('a car in open road is not counted as colliding', () => {
    const car = carAt(960, 800, 0);
    car.speed = 100;
    const result = car.step(1 / 60, { steer: 0, throttle: 0 }, ENVIRONMENT_RECTS);
    expect(result.collisionStarted).toBe(false);
  });

  it('exports the default config values from the design baseline', () => {
    expect(cfg).toEqual({
      maxSpeed: 400,
      maxReverseSpeed: 200,
      acceleration: 500,
      brakeAcceleration: 800,
      coastFriction: 250,
      maxTurnSpeedDeg: 220,
    });
  });
});
