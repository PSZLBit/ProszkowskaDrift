/** Plays the simulation's events, as upstream's `main.ts` does. */
import type { GameAudio } from '../engine/audio';
import type { GameEvent, GameSnapshot } from '../engine/engine';

export function playMatchEvents(audio: GameAudio, events: readonly GameEvent[], snapshot: GameSnapshot): void {
  for (const event of events) {
    const fighter = event.slot === undefined ? undefined : snapshot.fighters[event.slot].fighter;
    switch (event.type) {
      case 'attack':
        if (fighter) audio.fighterCue(fighter, 'attack');
        audio.cue(event.sound);
        break;
      case 'taunt':
        if (fighter) audio.fighterCue(fighter, 'attack');
        break;
      case 'hit':
        if (event.sound === 'water-push') audio.cue(event.sound);
        else audio.hit(Math.min(1, 0.28 + (event.value ?? 8) / 20));
        break;
      case 'shield-hit':
        if (event.sound === 'projectile-reflect') audio.cue(event.sound);
        else audio.shield(0.6);
        break;
      case 'clank':
      case 'shield-break':
        audio.cue(event.type);
        break;
      case 'jump':
        if (fighter) audio.fighterCue(fighter, 'jump');
        break;
      case 'land':
        audio.cue(event.sound ?? 'land');
        break;
      case 'ko':
        audio.ko();
        break;
      case 'match-start':
        audio.countdown(0);
        break;
      case 'match-end':
        audio.cue('victory');
        break;
      case 'item-use':
        if (event.item) audio.item(event.item);
        break;
      case 'dodge':
      case 'ledge':
      case 'grab':
      case 'throw':
      case 'projectile':
      case 'item-spawn':
      case 'item-pickup':
      case 'respawn':
        audio.cue(event.sound);
        break;
    }
  }
}
