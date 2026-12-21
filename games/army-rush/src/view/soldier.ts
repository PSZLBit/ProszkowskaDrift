/** Code-drawn soldiers, seen from behind (D-70): a few run frames per army colour, drawn once and reused. */
export const RUN_FRAMES = 6;
const SPRITE = 72;
const INK = '#0B1440';

export function soldierFrames(doc: Document, color: string): HTMLCanvasElement[] {
  return Array.from({ length: RUN_FRAMES }, (_, frame) => {
    const canvas = doc.createElement('canvas');
    canvas.width = SPRITE;
    canvas.height = SPRITE;
    const context = canvas.getContext('2d');
    if (context) drawSoldier(context, color, Math.sin((frame / RUN_FRAMES) * Math.PI * 2));
    return canvas;
  });
}

/** `stride` from -1 to 1: which leg and arm are forward. */
function drawSoldier(context: CanvasRenderingContext2D, color: string, stride: number): void {
  const bob = Math.abs(stride) * 2;
  const limb = (x: number, top: number, bottom: number, width: number, stroke: string) => {
    context.strokeStyle = stroke;
    context.lineWidth = width;
    context.beginPath();
    context.moveTo(x, top);
    context.lineTo(x, bottom);
    context.stroke();
  };
  context.lineCap = 'round';
  context.fillStyle = 'rgb(11 20 64 / 22%)';
  context.beginPath();
  context.ellipse(36, 63, 17, 6, 0, 0, Math.PI * 2);
  context.fill();
  limb(30, 46, 58 - stride * 5, 8, INK);
  limb(42, 46, 58 + stride * 5, 8, INK);
  // A white rim keeps figures apart in a dense crowd.
  context.strokeStyle = '#FFFFFF';
  context.lineWidth = 4;
  context.fillStyle = color;
  context.beginPath();
  context.roundRect(23, 25 - bob, 26, 26, 9);
  context.stroke();
  context.fill();
  limb(21, 31 - bob, 40 - bob + stride * 5, 7, color);
  limb(51, 31 - bob, 40 - bob - stride * 5, 7, color);
  context.strokeStyle = '#FFFFFF';
  context.lineWidth = 4;
  context.beginPath();
  context.arc(36, 17 - bob, 11, 0, Math.PI * 2);
  context.stroke();
  context.fill();
  context.fillStyle = 'rgb(255 255 255 / 35%)';
  context.beginPath();
  context.arc(33, 13 - bob, 4, 0, Math.PI * 2);
  context.fill();
}
