/**
 * Build-time lookup of the parking-lot sheets (D-34, D-35). `import.meta.glob`
 * matches nothing when the purchased folder is absent, so the build never fails
 * on a fresh clone or in CI; the placeholders are used instead. A local build
 * with the purchased folder copies those sheets into `dist/`: do not publish or
 * share that output (the licence forbids redistribution, CREDITS.md).
 */
import { resolveSheetUrls, type ResolvedSheets } from './artSheets';

const purchased = import.meta.glob<string>('../../assets/Large Parking Lot/tile-B-0[135].png', {
  eager: true,
  query: '?url',
  import: 'default',
});

const placeholders = import.meta.glob<string>('../../assets/placeholders/large_parking_lot/b_0[135].png', {
  eager: true,
  query: '?url',
  import: 'default',
});

export const SHEET_URLS: ResolvedSheets = resolveSheetUrls(purchased, placeholders);
