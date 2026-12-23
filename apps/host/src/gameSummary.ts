import { orientationFor, type ControlType, type ControlZone, type GameManifest, type Orientation, type Phase } from '@pd/protocol';

/** How a game's phone controller looks, for the create-room page (D-66). */
export type ControllerSummary = {
  text: string;
  orientation: Orientation | undefined;
  zones: Record<ControlZone, number> | undefined;
  /** Zones whose controls go top to bottom (D-74). */
  stacked?: ControlZone[];
};

const NOUNS: Record<ControlType, [string, string]> = {
  button: ['button', 'buttons'],
  'axis-x': ['slider', 'sliders'],
  slider: ['slider', 'sliders'],
  joystick: ['joystick', 'joysticks'],
  dpad: ['direction pad', 'direction pads'],
};

const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

function count(n: number, [one, many]: [string, string]): string {
  return `${NUMBERS[n] ?? String(n)} ${n === 1 ? one : many}`;
}

function joinList(parts: string[]): string {
  return parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}

export function controllerSummary(manifest: GameManifest): ControllerSummary {
  const controller = manifest.controller;
  const orientation = orientationFor(controller);
  const hold = orientation && (orientation === 'landscape' ? 'Phone sideways' : 'Phone upright');
  if (controller.kind !== 'layout') {
    return { text: hold ? `${hold}, controls made for this game` : 'Controls made for this game', orientation, zones: undefined };
  }
  const { controls, stacked = [] } = controller.layout;
  const zones: Record<ControlZone, number> = { left: 0, center: 0, right: 0 };
  // Sliders and axes share a noun, so they are counted together, in order of first use.
  const counts = new Map<string, { n: number; noun: [string, string] }>();
  for (const control of controls) {
    zones[control.zone] += 1;
    const noun = NOUNS[control.type];
    const entry = counts.get(noun[0]) ?? { n: 0, noun };
    entry.n += 1;
    counts.set(noun[0], entry);
  }
  const parts = [...counts.values()].map(({ n, noun }) => count(n, noun));
  return { text: `${hold}, ${joinList(parts)}`, orientation, zones, stacked };
}

export function playerRange({ minPlayers, maxPlayers }: { minPlayers: number; maxPlayers: number }): string {
  if (minPlayers === maxPlayers) {
    return `${maxPlayers} ${maxPlayers === 1 ? 'player' : 'players'}`;
  }
  return `${minPlayers} to ${maxPlayers} players`;
}

/** The room's phase as the TV shows it. */
export function phaseText(phase: Phase, roundId: number): string {
  const round = roundId > 0 ? `Round ${roundId}` : 'Round';
  switch (phase) {
    case 'attract':
      return 'Waiting for players';
    case 'ready':
      return 'Ready for the next round';
    case 'countdown':
      return `${round} is starting`;
    case 'playing':
      return `${round} running`;
    case 'paused':
      return `${round} paused`;
    case 'results':
      return `${round} results`;
    case 'ended':
      return 'Room ended';
  }
}
