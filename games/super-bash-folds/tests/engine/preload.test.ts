import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameRenderer } from '../../src/engine/render';
import { DEFAULT_STAGE_ID } from '../../src/engine/stages';

/** URLs matching this fail to load; everything else loads. */
let broken: RegExp | undefined;
let requests: string[];

class FakeImage extends EventTarget {
  complete = false;
  naturalWidth = 0;
  naturalHeight = 0;
  private url = '';

  get src(): string {
    return this.url;
  }

  set src(url: string) {
    this.url = url;
    this.complete = false;
    requests.push(url);
    const fails = broken?.test(url) ?? false;
    queueMicrotask(() => {
      this.complete = true;
      this.naturalWidth = this.naturalHeight = fails ? 0 : 64;
      this.dispatchEvent(new Event(fails ? 'error' : 'load'));
    });
  }

  removeAttribute(): void {
    this.url = '';
  }

  decode(): Promise<void> {
    return Promise.resolve();
  }
}

const context = { clearRect() {}, drawImage() {}, getImageData() {}, setTransform() {} };
const canvas = () => ({ width: 0, height: 0, clientWidth: 640, clientHeight: 360, getContext: () => context, getBoundingClientRect: () => ({ width: 640, height: 360 }) });

describe('GameRenderer.preloadMatch', () => {
  let renderer: GameRenderer;
  const backdrop = new FakeImage();
  const load = () =>
    renderer.preloadMatch([{ fighter: 'george', skin: '00' }, { fighter: 'cactus', skin: '00' }], DEFAULT_STAGE_ID, { items: true });

  beforeEach(() => {
    broken = undefined;
    requests = [];
    vi.stubGlobal('Image', FakeImage);
    vi.stubGlobal('document', { createElement: canvas });
    vi.stubGlobal('window', { devicePixelRatio: 1, addEventListener() {}, removeEventListener() {} });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) })));
    renderer = new GameRenderer(canvas() as unknown as HTMLCanvasElement, { stageBackdrop: backdrop as unknown as HTMLImageElement });
  });
  afterEach(() => {
    renderer.destroy();
    vi.unstubAllGlobals();
  });

  it('loads the fighters, the stage, and the items', async () => {
    await expect(load()).resolves.toBeUndefined();
  });

  it.each([
    ['the stage', /arena/],
    ['a fighter', /george.*idle/],
  ])('fails when %s does not load, and requests it again in the next round', async (_, pattern) => {
    broken = pattern;
    await expect(load()).rejects.toThrow('did not load');
    broken = undefined;
    requests = [];
    await expect(load()).resolves.toBeUndefined();
    expect(requests.some((url) => pattern.test(url))).toBe(true);
  });

  it('goes on without a missing item icon, and the next round does not hang on it', async () => {
    broken = /svg/;
    await expect(load()).resolves.toBeUndefined();
    await expect(load()).resolves.toBeUndefined();
  });

  it('requests a failed page backdrop again', async () => {
    broken = /backdrop/;
    await expect(load()).rejects.toThrow('did not load');
    broken = undefined;
    await load();
    expect(backdrop.naturalWidth).toBeGreaterThan(0);
  });
});
