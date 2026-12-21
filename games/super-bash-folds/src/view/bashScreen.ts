/** The game's screen on the TV: the engine's canvas under a DOM layer for select, HUD, and results (D-68). */
import { slotColor } from '@pd/theme';
import { createAudioEngine } from '../engine/audio';
import type { GameSettings, MatchConfig, PlayerSlot } from '../engine/contracts';
import type { GameEvent, GameSnapshot } from '../engine/engine';
import { CHARACTER_PORTRAITS } from '../engine/fighterVisuals';
import { GameRenderer } from '../engine/render';
import { FIGHTER_IDS } from '../engine/roster';
import { fighterName, LIVES, type BashResults, type BashView } from '../host/bashSession';
import type { FighterSelect } from '../host/fighterSelect';
import { playMatchEvents } from './matchAudio';

const SEATS = [0, 1] as const satisfies readonly PlayerSlot[];
const SEAT_COLORS = [slotColor('red'), slotColor('blue')] as const;
const MUSIC_VOLUME = 0.35;
const EFFECTS_VOLUME = 0.7;

/** Sets text only when it changed, so the HUD costs nothing on most frames. */
function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

export function createBashScreen(root: HTMLElement): BashView & { destroy(): void } {
  const doc = root.ownerDocument;
  const add = <K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, className: string, text?: string) => {
    const element = doc.createElement(tag);
    element.className = className;
    if (text !== undefined) element.textContent = text;
    parent.append(element);
    return element;
  };
  const portrait = (parent: HTMLElement, className: string) => {
    const image = add(parent, 'img', className);
    image.alt = '';
    image.draggable = false;
    return image;
  };

  const game = add(root, 'div', 'sbf');
  SEATS.forEach((seat) => {
    game.style.setProperty(`--seat-${seat + 1}`, SEAT_COLORS[seat].fill);
    game.style.setProperty(`--seat-${seat + 1}-text`, SEAT_COLORS[seat].text);
  });
  const backdrop = portrait(game, 'sbf-backdrop');
  const canvas = add(game, 'canvas', 'sbf-canvas');

  // Fighter select
  const select = add(game, 'section', 'sbf-select');
  const selectHead = add(select, 'div', 'sbf-select-head');
  add(selectHead, 'h2', 'sbf-title', 'Pick your fighter');
  const selectTime = add(selectHead, 'p', 'sbf-select-time');
  const grid = add(select, 'ul', 'sbf-grid');
  const cards = FIGHTER_IDS.map((fighter) => {
    const card = add(grid, 'li', 'sbf-card');
    portrait(card, 'sbf-card-art').src = CHARACTER_PORTRAITS[fighter];
    add(card, 'span', 'sbf-card-name', fighterName(fighter));
    const tags = SEATS.map((seat) => {
      const tag = add(card, 'span', `sbf-tag sbf-tag-${seat + 1}`);
      tag.hidden = true;
      return tag;
    });
    return { card, tags };
  });
  const loading = add(select, 'p', 'sbf-loading');

  // HUD
  const hud = add(game, 'section', 'sbf-hud');
  const clock = add(hud, 'p', 'sbf-clock');
  const plates = SEATS.map((seat) => {
    const plate = add(hud, 'div', `sbf-plate sbf-plate-${seat + 1}`);
    const art = portrait(plate, 'sbf-plate-art');
    const text = add(plate, 'div', 'sbf-plate-text');
    return {
      art,
      name: add(text, 'span', 'sbf-plate-name'),
      lives: add(text, 'span', 'sbf-plate-lives'),
      damage: add(plate, 'span', 'sbf-plate-damage'),
    };
  });
  const paused = add(game, 'p', 'sbf-paused', 'Paused');
  paused.hidden = true;

  // Results
  const results = add(game, 'section', 'sbf-results');
  const winnerArt = portrait(results, 'sbf-winner-art');
  const resultsText = add(results, 'div', 'sbf-results-text');
  const winnerTitle = add(resultsText, 'h2', 'sbf-title');
  const winnerDetail = add(resultsText, 'p', 'sbf-results-detail');
  const error = add(game, 'p', 'sbf-error');

  const renderer = new GameRenderer(canvas, { stageBackdrop: backdrop });
  const audio = createAudioEngine({ musicVolume: MUSIC_VOLUME, effectsVolume: EFFECTS_VOLUME });
  const calm = doc.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches ?? false;
  const settings = { shake: calm ? 0 : 0.6, flashes: calm ? 0 : 0.5 } as GameSettings;
  let lastCountdown = 0;

  const show = (view: 'idle' | 'select' | 'fight' | 'results' | 'error') => {
    game.dataset['view'] = view;
  };

  return {
    showIdle() {
      audio.stopMusic();
      show('idle');
    },
    showSelect(state: FighterSelect, names) {
      if (game.dataset['view'] !== 'select') {
        audio.startMenuMusic();
        show('select');
      }
      setText(selectTime, String(Math.ceil(state.remainingMs / 1000)));
      setText(loading, 'Move with the stick. Attack locks in, Special goes back.');
      cards.forEach(({ card, tags }, index) => {
        for (const seat of SEATS) {
          const { cursor, ready, cpu } = state.seat(seat);
          const here = !cpu && cursor === index;
          tags[seat]!.hidden = !here;
          if (here) setText(tags[seat]!, ready ? `${names[seat]} ✓` : names[seat]);
          card.classList.toggle(`at-${seat + 1}`, here);
          card.classList.toggle(`ready-${seat + 1}`, here && ready);
        }
      });
    },
    showLoading(progress) {
      setText(selectTime, '');
      setText(loading, `Loading the fighters… ${Math.round(progress * 100)}%`);
    },
    load(config, onProgress, signal) {
      return renderer.preloadMatch(config.players.map(({ fighter, skin }) => ({ fighter, skin })), config.stage, {
        items: config.items,
        signal,
        onProgress: ({ completed, total }) => onProgress(total > 0 ? completed / total : 0),
      });
    },
    beginMatch(config: MatchConfig) {
      renderer.beginMatch(config.players.map(({ fighter, skin }) => ({ fighter, skin })), config.stage, config.items);
      for (const seat of SEATS) {
        const { fighter, name } = config.players[seat];
        plates[seat]!.art.src = CHARACTER_PORTRAITS[fighter];
        setText(plates[seat]!.name, name);
      }
      lastCountdown = 0;
      audio.startCombatMusic(0.25, config.stage);
      audio.ready();
      show('fight');
    },
    renamePlayer(seat, name) {
      setText(plates[seat]!.name, name);
      if (game.dataset['winner'] === String(seat + 1)) setText(winnerTitle, `${name} wins!`);
    },
    drawMatch(snapshot: GameSnapshot, events: readonly GameEvent[], elapsedMs) {
      playMatchEvents(audio, events, snapshot);
      if (snapshot.phase === 'countdown') {
        const count = Math.ceil(snapshot.countdownFrames / 60);
        if (count <= 3 && count >= 1 && count !== lastCountdown) {
          lastCountdown = count;
          audio.countdown(count);
        }
      }
      renderer.render({ ...snapshot, events }, elapsedMs / 1000, settings);
      for (const seat of SEATS) {
        const { percent, stocks } = snapshot.fighters[seat];
        const plate = plates[seat]!;
        setText(plate.damage, `${Math.round(percent)}%`);
        setText(plate.lives, '●'.repeat(stocks) + '○'.repeat(Math.max(0, LIVES - stocks)));
        const heat = String(Math.min(1, percent / 150).toFixed(1));
        if (plate.damage.dataset['heat'] !== heat) {
          plate.damage.dataset['heat'] = heat;
          plate.damage.style.setProperty('--heat', heat);
        }
      }
      const seconds = Math.ceil((snapshot.remainingTimeMs ?? 0) / 1000);
      setText(clock, snapshot.suddenDeath ? 'Sudden death' : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
    },
    showResults({ winner, players, kos }: BashResults) {
      const { fighter, name } = players[winner];
      winnerArt.src = CHARACTER_PORTRAITS[fighter];
      setText(winnerTitle, `${name} wins!`);
      setText(winnerDetail, `${fighterName(fighter)} · Knockouts ${kos[winner]} to ${kos[winner === 0 ? 1 : 0]}`);
      game.dataset['winner'] = String(winner + 1);
      audio.startMenuMusic();
      show('results');
    },
    showError(message) {
      setText(error, message);
      show('error');
    },
    setPaused(value) {
      paused.hidden = !value;
      if (value) audio.pauseMusic();
      else audio.resumeMusic();
    },
    sound(cue) {
      if (cue === 'move') audio.menuMove();
      else if (cue === 'confirm') audio.menuConfirm();
      else audio.menuBack();
    },
    destroy() {
      renderer.destroy();
      void audio.dispose();
      game.remove();
    },
  };
}
