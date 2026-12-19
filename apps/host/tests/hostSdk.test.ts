import type { GameManifest, Phase } from '@pd/protocol';
import type { HostConnection } from '@pd/sdk';
import { describe, expect, it } from 'vitest';
import { createHostSdk } from '../src/hostSdk';

describe('createHostSdk', () => {
  it('reads the room phase live for the screen module', () => {
    let phase: Phase = 'playing';
    const { sdk } = createHostSdk({
      code: 'K7M2Q',
      game: {} as GameManifest,
      connection: {} as HostConnection,
      players: () => [],
      phase: () => phase,
      phaseReported: () => {},
    });
    expect(sdk.phase()).toBe('playing');
    phase = 'ready';
    expect(sdk.phase()).toBe('ready');
  });
});
