import { describe, expect, it } from 'vitest';
import { loadController } from '../src/customControllers';
import { roomCodeFromPath } from '../src/roomCode';
import { playerToken } from '../src/token';

describe('roomCodeFromPath', () => {
  it('accepts a valid code in any case', () => {
    expect(roomCodeFromPath('/j/K7M2Q')).toBe('K7M2Q');
    expect(roomCodeFromPath('/j/k7m2q/')).toBe('K7M2Q');
  });

  it('rejects anything else', () => {
    for (const path of ['/j/', '/j/K7M2', '/j/K7M2Q1', '/j/K7M2O', '/x/K7M2Q', '/j/K7M2Q/extra']) {
      expect(roomCodeFromPath(path)).toBeUndefined();
    }
  });
});

describe('playerToken', () => {
  it('creates a valid token once and reuses it', () => {
    const store = new Map<string, string>();
    const storage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) };
    const token = playerToken(storage);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(playerToken(storage)).toBe(token);
  });

  it('replaces a malformed stored token and survives blocked storage', () => {
    const store = new Map([['pd.playerToken', 'bad token']]);
    const storage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) };
    expect(playerToken(storage)).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const blocked = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {},
    };
    expect(playerToken(blocked)).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});

describe('loadController', () => {
  const module = { mount() {}, unmount() {} };

  it('loads a default export or a module namespace', async () => {
    expect(await loadController({ 'g/c.ts': async () => ({ default: module }) }, 'g', 'c.ts')).toBe(module);
    expect(await loadController({ 'g/c.ts': async () => module }, 'g', 'c.ts')).toBe(module);
  });

  it('returns undefined for a missing, broken, or invalid entry', async () => {
    expect(await loadController({}, 'g', 'c.ts')).toBeUndefined();
    expect(await loadController({ 'g/c.ts': async () => Promise.reject(new Error('404')) }, 'g', 'c.ts')).toBeUndefined();
    expect(await loadController({ 'g/c.ts': async () => ({ default: { mount() {} } }) }, 'g', 'c.ts')).toBeUndefined();
  });
});
