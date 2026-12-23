import type { HostCommand, Phase } from '@pd/protocol';
import type { GameModule, HostSdk } from '@pd/sdk';

/** The phase a game would report after each accepted round command. */
const PHASE_AFTER: Partial<Record<HostCommand, Phase>> = {
  start: 'playing',
  pause: 'paused',
  resume: 'playing',
  reset: 'ready',
};

/**
 * The built-in screen for games without a screen module (D-61), also shown
 * when a game's screen chunk fails to load. It shows every slot's latest input and reports the obvious phase for
 * each accepted round command, so controllers follow the round.
 */
export function createTestScreen(): GameModule {
  let offs: Array<() => void> = [];
  let root: HTMLElement | undefined;

  return {
    mount(element: HTMLElement, sdk: HostSdk) {
      const doc = element.ownerDocument;
      root = doc.createElement('section');
      root.className = 'test-screen';
      const title = doc.createElement('h2');
      title.textContent = `Test screen: ${sdk.game.name} has no screen module yet`;
      const list = doc.createElement('ul');
      list.className = 'test-inputs';
      root.append(title, list);
      element.append(root);

      const rows = new Map<number, { item: HTMLLIElement; input: HTMLSpanElement }>();
      const row = (slot: number, label: string, color: string) => {
        let entry = rows.get(slot);
        if (!entry) {
          const item = doc.createElement('li');
          const name = doc.createElement('strong');
          const input = doc.createElement('span');
          item.append(name, input);
          list.append(item);
          entry = { item, input };
          rows.set(slot, entry);
        }
        entry.item.dataset['slot'] = String(slot);
        entry.item.style.setProperty('--player-color', color);
        entry.item.firstElementChild!.textContent = label;
        return entry;
      };
      const presence = (slot: number, connected: boolean) => {
        const entry = rows.get(slot);
        if (entry) {
          entry.item.classList.toggle('offline', !connected);
        }
      };
      for (const slot of sdk.players()) {
        row(slot.slot, slot.label, slot.color).input.textContent = '—';
        presence(slot.slot, slot.connected);
      }

      let roundId = 0;
      offs = [
        sdk.on('input', ({ slot, axes, buttons }) => {
          const entry = rows.get(slot);
          if (entry) {
            const held = Object.entries(buttons).filter(([, down]) => down).map(([id]) => id);
            const moved = Object.entries(axes).filter(([, value]) => value !== 0).map(([id, value]) => `${id} ${value}`);
            entry.input.textContent = [...held, ...moved].join(', ') || '—';
          }
        }),
        sdk.on('player_joined', ({ slot, label, color }) => {
          row(slot, label, color);
          presence(slot, true);
        }),
        sdk.on('player_left', ({ slot }) => presence(slot, false)),
        // Players may have moved to other slots (D-72).
        sdk.on('room_state', ({ slots }) => {
          for (const { slot, label, color, connected } of slots) {
            row(slot, label, color).input.textContent = '—';
            presence(slot, connected);
          }
        }),
        sdk.on('host_command', ({ command, roundId: started }) => {
          if (started !== undefined) {
            roundId = started;
          }
          const phase = PHASE_AFTER[command];
          if (phase) {
            sdk.reportPhase({ phase, roundId: phase === 'ready' ? 0 : roundId });
          }
        }),
      ];
    },
    unmount() {
      for (const off of offs) {
        off();
      }
      offs = [];
      root?.remove();
      root = undefined;
    },
  };
}
