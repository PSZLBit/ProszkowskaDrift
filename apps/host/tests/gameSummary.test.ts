import type { ControllerDefinition, GameManifest } from '@pd/protocol';
import { describe, expect, it } from 'vitest';
import manifest from '../../../games/proszkowska-drift/manifest.json';
import { controllerSummary, phaseText, playerRange } from '../src/gameSummary';

function withController(controller: ControllerDefinition): GameManifest {
  return { id: 'demo', version: '1.0.0', name: 'Demo', minPlayers: 1, maxPlayers: 4, controller };
}

describe('controllerSummary', () => {
  it('describes the Proszkowska Drift pad and its zones', () => {
    expect(controllerSummary(manifest as GameManifest)).toEqual({
      text: 'Phone sideways, four buttons',
      orientation: 'landscape',
      zones: { left: 2, center: 0, right: 2 },
      stacked: ['right'],
    });
  });

  it('names mixed controls in order of first use', () => {
    const summary = controllerSummary(
      withController({
        kind: 'layout',
        layout: {
          orientation: 'portrait',
          controls: [
            { id: 'stick', type: 'joystick', zone: 'left' },
            { id: 'a', type: 'button', zone: 'right' },
            { id: 'b', type: 'button', zone: 'right' },
            { id: 'pad', type: 'dpad', zone: 'center' },
          ],
        },
      }),
    );
    expect(summary.text).toBe('Phone upright, one joystick, two buttons and one direction pad');
    expect(summary.zones).toEqual({ left: 1, center: 1, right: 2 });
    expect(summary.stacked).toEqual([]);
  });

  it('describes a custom controller without a layout', () => {
    const summary = controllerSummary(withController({ kind: 'custom', entry: 'src/pad.ts', inputSchema: { axes: [], buttons: ['go'] } }));
    expect(summary).toEqual({ text: 'Controls made for this game', orientation: undefined, zones: undefined });
  });

  it('says how to hold the phone for a custom controller that asks for it (D-69)', () => {
    const summary = controllerSummary(
      withController({ kind: 'custom', entry: 'src/pad.ts', orientation: 'landscape', inputSchema: { axes: [], buttons: ['go'] } }),
    );
    expect(summary.text).toBe('Phone sideways, controls made for this game');
  });
});

describe('playerRange', () => {
  it('reads a range and a fixed count', () => {
    expect(playerRange({ minPlayers: 1, maxPlayers: 4 })).toBe('1 to 4 players');
    expect(playerRange({ minPlayers: 2, maxPlayers: 2 })).toBe('2 players');
    expect(playerRange({ minPlayers: 1, maxPlayers: 1 })).toBe('1 player');
  });
});

describe('phaseText', () => {
  it('names the round in each phase', () => {
    expect(phaseText('attract', 0)).toBe('Waiting for players');
    expect(phaseText('ready', 0)).toBe('Ready for the next round');
    expect(phaseText('countdown', 2)).toBe('Round 2 is starting');
    expect(phaseText('playing', 1)).toBe('Round 1 running');
    expect(phaseText('paused', 1)).toBe('Round 1 paused');
    expect(phaseText('results', 3)).toBe('Round 3 results');
    expect(phaseText('ended', 0)).toBe('Room ended');
  });

  it('leaves out a round number the room has not given', () => {
    expect(phaseText('playing', 0)).toBe('Round running');
  });
});
