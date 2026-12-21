/** Where the figures of an army stand, relative to its centre (D-70). No DOM, so it is unit-tested. */
export type Offset = { x: number; y: number };

/** A larger army shows this many figures; its number tells the rest. */
export const MAX_FIGURES = 150;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
/** Time constant of a figure walking to its place. */
const SETTLE_MS = 90;

/** A sunflower pattern: even spacing at any size, and figures keep their place when more join. */
export function crowdLayout(count: number, radiusX: number, radiusY: number): { offsets: Offset[]; size: number } {
  const spacing = Math.min(radiusX * 0.17, radiusX / Math.sqrt(Math.max(1, count)));
  const stretch = Math.min(1.25, radiusY / radiusX);
  const offsets = Array.from({ length: count }, (_, index) => {
    const distance = spacing * Math.sqrt(index);
    const angle = index * GOLDEN_ANGLE;
    return { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance * stretch };
  });
  return { offsets, size: spacing * 3.4 };
}

export class Crowd {
  figures: Offset[] = [];
  size = 0;
  private targets: Offset[] = [];
  private targetSize = 0;
  private soldiers = 0;

  /**
   * Sets the size of the army, drawn with `shown` figures, and returns the
   * figures that fell. Figures that leave only because the scale changed, as at
   * the start of a battle, did not fall.
   */
  resize(soldiers: number, radiusX: number, radiusY: number, shown = soldiers): Offset[] {
    const count = Math.min(MAX_FIGURES, Math.max(0, Math.round(shown)));
    const losing = soldiers < this.soldiers;
    this.soldiers = soldiers;
    const layout = crowdLayout(count, radiusX, radiusY);
    const first = this.figures.length === 0;
    const lost = this.figures.splice(count);
    // New figures come out of the front of the army, where the gate is.
    while (this.figures.length < count) {
      const target = layout.offsets[this.figures.length]!;
      this.figures.push(first ? { ...target } : { x: target.x * 0.5, y: -radiusY * 0.6 });
    }
    this.targets = layout.offsets;
    this.targetSize = layout.size;
    if (first) this.size = layout.size;
    return losing ? lost : [];
  }

  update(elapsedMs: number): void {
    const share = 1 - Math.exp(-elapsedMs / SETTLE_MS);
    this.figures.forEach((figure, index) => {
      const target = this.targets[index]!;
      figure.x += (target.x - figure.x) * share;
      figure.y += (target.y - figure.y) * share;
    });
    this.size += (this.targetSize - this.size) * share;
  }

  clear(): void {
    this.figures = [];
    this.targets = [];
    this.soldiers = 0;
  }
}
