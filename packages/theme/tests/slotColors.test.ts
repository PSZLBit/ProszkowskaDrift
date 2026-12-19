import { describe, expect, it } from 'vitest';
import { slotColor } from '../src/slotColors';

// Slot colours in slot order (protocol-v2.md, Room Lifecycle).
const PROTOCOL_COLORS = ['red', 'blue', 'green', 'yellow', 'orange', 'purple', 'cyan', 'pink'];

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

describe('slotColor', () => {
  it('gives every protocol colour its own fill', () => {
    const fills = PROTOCOL_COLORS.map((name) => slotColor(name).fill);
    expect(new Set(fills).size).toBe(PROTOCOL_COLORS.length);
  });

  it.each(PROTOCOL_COLORS)('keeps text on %s readable at body size', (name) => {
    const { fill, text } = slotColor(name);
    expect(contrast(fill, text)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(PROTOCOL_COLORS)('keeps the %s fill visible on a white seat', (name) => {
    expect(contrast(slotColor(name).fill, '#FFFFFF')).toBeGreaterThanOrEqual(1.5);
  });

  it('falls back to ink for an unknown colour', () => {
    expect(slotColor('teal')).toEqual({ fill: '#0B1440', text: '#FFFFFF' });
  });
});
