import type { InputValues } from '@pd/protocol';

/** At most 30 input messages per second from changes (D-60). */
const MIN_INTERVAL_MS = 34;
/** The current state is repeated at 4 Hz while playing. */
const KEEPALIVE_MS = 250;

/**
 * Send-on-change for controller input (protocol v2): a change goes out at
 * once unless the last send was under 34 ms ago, then one trailing send
 * follows. While `playing`, the current state is repeated every 250 ms. Outside
 * `playing` nothing is sent, because the room drops it anyway; a control held
 * through a pause is sent again when `playing` resumes.
 */
export class InputScheduler {
  private current: InputValues;
  private key: string;
  private playing = false;
  private lastSentAt = Number.NEGATIVE_INFINITY;
  private trailing: ReturnType<typeof setTimeout> | undefined;
  private keepalive: ReturnType<typeof setTimeout> | undefined;
  private readonly send: (values: InputValues) => void;

  constructor(options: { send: (values: InputValues) => void; neutral: InputValues }) {
    this.send = options.send;
    this.current = options.neutral;
    this.key = JSON.stringify(options.neutral);
  }

  get values(): InputValues {
    return this.current;
  }

  update(values: InputValues): void {
    const key = JSON.stringify(values);
    if (key === this.key) {
      return;
    }
    this.current = values;
    this.key = key;
    if (!this.playing || this.trailing !== undefined) {
      return;
    }
    const wait = this.lastSentAt + MIN_INTERVAL_MS - Date.now();
    if (wait <= 0) {
      this.flush();
    } else {
      this.trailing = setTimeout(() => {
        this.trailing = undefined;
        this.flush();
      }, wait);
    }
  }

  setPlaying(playing: boolean): void {
    if (playing === this.playing) {
      return;
    }
    this.playing = playing;
    this.clearTimers();
    if (playing) {
      this.flush();
    }
  }

  /** New neutral state (pad swap, phase change); nothing pending survives. */
  reset(neutral: InputValues): void {
    this.current = neutral;
    this.key = JSON.stringify(neutral);
    if (this.playing) {
      this.clearTimers();
      this.flush();
    }
  }

  dispose(): void {
    this.playing = false;
    this.clearTimers();
  }

  private flush(): void {
    clearTimeout(this.keepalive);
    this.lastSentAt = Date.now();
    this.send(this.current);
    this.keepalive = setTimeout(() => this.flush(), KEEPALIVE_MS);
  }

  private clearTimers(): void {
    clearTimeout(this.trailing);
    clearTimeout(this.keepalive);
    this.trailing = undefined;
    this.keepalive = undefined;
  }
}
