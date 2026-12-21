/**
 * Not part of upstream (D-68). Upstream serves its art from `/assets/...`; here
 * Vite bundles it, so each upstream path is looked up in the built file list
 * and becomes a hashed URL under the host page.
 */
const FILES = import.meta.glob<string>(
  [
    '../../assets/characters/open/*/00/*.webp',
    '../../assets/ui/fighters/*/select/00.png',
    '../../assets/audio/open/{music,sfx}/*.ogg',
    '../../assets/open/items/*.svg',
  ],
  { eager: true, query: '?url', import: 'default' },
);

export function assetUrl(upstreamPath: string): string {
  const url = FILES[`../..${upstreamPath}`];
  if (url === undefined) {
    throw new Error(`Unknown Super Bash Folds asset: ${upstreamPath}`);
  }
  return url;
}
