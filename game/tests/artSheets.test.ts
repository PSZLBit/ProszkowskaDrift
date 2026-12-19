import { describe, expect, it } from 'vitest';
import { ART_FRAMES, SHEETS, SHEET_SIZE, carFrame, resolveSheetUrls, type ArtFrame } from '../src/render/artSheets';

const PLACEHOLDERS: Record<string, string> = {
  '../../assets/placeholders/large_parking_lot/b_01.png': '/p/b_01.png',
  '../../assets/placeholders/large_parking_lot/b_02.png': '/p/b_02.png',
  '../../assets/placeholders/large_parking_lot/b_03.png': '/p/b_03.png',
  '../../assets/placeholders/large_parking_lot/b_05.png': '/p/b_05.png',
};

describe('resolveSheetUrls', () => {
  it('uses the placeholders when the purchased folder is missing', () => {
    const result = resolveSheetUrls({}, PLACEHOLDERS);
    expect(result.purchasedCount).toBe(0);
    expect(result.urls['B-01']).toBe('/p/b_01.png');
    expect(result.urls['B-05']).toBe('/p/b_05.png');
  });

  it('prefers each purchased sheet that is installed, file by file', () => {
    const purchased = {
      '../../assets/Large Parking Lot/tile-B-01.png': '/real/b01.png',
      '../../assets/Large Parking Lot/tile-B-05.png': '/real/b05.png',
    };
    const result = resolveSheetUrls(purchased, PLACEHOLDERS);
    expect(result.purchasedCount).toBe(2);
    expect(result.urls['B-01']).toBe('/real/b01.png');
    expect(result.urls['B-03']).toBe('/p/b_03.png');
    expect(result.urls['B-05']).toBe('/real/b05.png');
  });

  it('ignores files that are not sheets', () => {
    const result = resolveSheetUrls({ '../../assets/Large Parking Lot/notes.png': '/x.png' }, PLACEHOLDERS);
    expect(result.purchasedCount).toBe(0);
  });

  it('throws when a placeholder is missing, so a broken checkout fails loudly', () => {
    const { ['../../assets/placeholders/large_parking_lot/b_03.png']: _dropped, ...rest } = PLACEHOLDERS;
    expect(() => resolveSheetUrls({}, rest)).toThrow(/b_03\.png/);
  });
});

describe('ART_FRAMES', () => {
  const frames: [string, ArtFrame][] = Object.entries(ART_FRAMES).flatMap(([name, value]): [string, ArtFrame][] =>
    Array.isArray(value)
      ? (value as readonly ArtFrame[]).map((frame, index): [string, ArtFrame] => [`${name}[${index}]`, frame])
      : [[name, value as ArtFrame]],
  );

  it.each(frames)('%s lies on the 48 px grid inside its sheet', (_name, frame) => {
    expect(SHEETS.map((sheet) => sheet.key)).toContain(frame.sheet);
    for (const value of [frame.x, frame.y, frame.width, frame.height]) {
      expect(value % 48).toBe(0);
    }
    expect(frame.x + frame.width).toBeLessThanOrEqual(SHEET_SIZE.width);
    expect(frame.y + frame.height).toBeLessThanOrEqual(SHEET_SIZE.height);
  });

  it('has a distinct car for each of the four slots', () => {
    const cars = [1, 2, 3, 4].map((slot) => carFrame(slot));
    expect(new Set(cars.map((frame) => `${frame.x},${frame.y}`)).size).toBe(4);
    expect(carFrame(5)).toEqual(carFrame(1));
  });
});
