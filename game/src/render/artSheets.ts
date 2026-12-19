/**
 * Sheets and frames from the "Large Parking Lot" pack used by the Phaser client
 * (D-34, D-39). The purchased sheets stay out of Git. Each sheet falls back to
 * the committed placeholder with the same size and 48 px grid, so frame
 * coordinates are valid for both and fresh clones and CI still render.
 */

export type SheetKey = 'B-01' | 'B-03' | 'B-05';

export interface SheetSource {
  key: SheetKey;
  /** File name in game/assets/placeholders/large_parking_lot/ (committed). */
  placeholder: string;
  /** File name in game/assets/Large Parking Lot/ (purchased, local only). */
  purchased: string;
}

/** Only the sheets the renderer uses; names match parking_lot_tileset_builder.gd. */
export const SHEETS: readonly SheetSource[] = [
  { key: 'B-01', placeholder: 'b_01.png', purchased: 'tile-B-01.png' },
  { key: 'B-03', placeholder: 'b_03.png', purchased: 'tile-B-03.png' },
  { key: 'B-05', placeholder: 'b_05.png', purchased: 'tile-B-05.png' },
];

/** All B sheets are 768x768 (16x16 cells of 48 px). */
export const SHEET_SIZE = { width: 768, height: 768 } as const;

export interface ArtFrame {
  sheet: SheetKey;
  x: number;
  y: number;
  width: number;
  height: number;
}

function cell(sheet: SheetKey, column: number, row: number, columns = 1, rows = 1): ArtFrame {
  return { sheet, x: column * 48, y: row * 48, width: columns * 48, height: rows * 48 };
}

export const ART_FRAMES = {
  /** Plain asphalt variants (B-03), mixed per cell so the lot does not look tiled. */
  asphalt: [cell('B-03', 2, 14), cell('B-03', 3, 14), cell('B-03', 2, 15), cell('B-03', 3, 15)],
  /** Yellow and black rubber speed bump (B-01), 96x48, laid across the road. */
  bump: cell('B-01', 12, 4, 2, 1),
  /** Rubber wheel stop (B-01) at the head of each bay. */
  wheelStop: cell('B-01', 0, 5),
  /** Round top-down bushes (B-03) planted in the planter beds. */
  bushes: [cell('B-03', 14, 8), cell('B-03', 15, 8)],
  /** Oil stains (B-05), one under each bay and a few on the lot. */
  oil: [cell('B-05', 10, 12), cell('B-05', 11, 12), cell('B-05', 10, 13), cell('B-05', 11, 14)],
  /** Asphalt cracks (B-05). */
  cracks: [cell('B-05', 14, 10), cell('B-05', 15, 10), cell('B-05', 14, 11), cell('B-05', 13, 12)],
  /** Tyre skid marks (B-05), 48x96. */
  skids: [cell('B-05', 14, 12, 1, 2), cell('B-05', 15, 12, 1, 2)],
  /** Top-down pickups (B-05), nose up, for slots 1-4: red, blue, green, yellow. */
  cars: [cell('B-05', 0, 0, 1, 2), cell('B-05', 3, 0, 1, 2), cell('B-05', 4, 0, 1, 2), cell('B-05', 1, 6, 1, 2)],
} as const;

/** Frame for a slot's car (slots are 1-based). */
export function carFrame(slot: number): ArtFrame {
  const frames = ART_FRAMES.cars;
  return frames[(((slot - 1) % frames.length) + frames.length) % frames.length] as ArtFrame;
}

export interface ResolvedSheets {
  urls: Record<SheetKey, string>;
  /** How many sheets come from the purchased pack. */
  purchasedCount: number;
}

function byFileName(files: Record<string, string>): Map<string, string> {
  const map = new Map<string, string>();
  for (const [path, url] of Object.entries(files)) {
    map.set(path.slice(path.lastIndexOf('/') + 1), url);
  }
  return map;
}

/**
 * Picks a URL per sheet: the purchased file when installed, else the
 * placeholder. Inputs are `import.meta.glob` results (path -> URL). A missing
 * placeholder is a broken checkout and throws.
 */
export function resolveSheetUrls(purchased: Record<string, string>, placeholders: Record<string, string>): ResolvedSheets {
  const real = byFileName(purchased);
  const fallback = byFileName(placeholders);
  const urls = {} as Record<SheetKey, string>;
  let purchasedCount = 0;
  for (const sheet of SHEETS) {
    const realUrl = real.get(sheet.purchased);
    if (realUrl !== undefined) {
      urls[sheet.key] = realUrl;
      purchasedCount++;
      continue;
    }
    const placeholderUrl = fallback.get(sheet.placeholder);
    if (placeholderUrl === undefined) {
      throw new Error(`Missing placeholder sheet ${sheet.placeholder}`);
    }
    urls[sheet.key] = placeholderUrl;
  }
  return { urls, purchasedCount };
}
