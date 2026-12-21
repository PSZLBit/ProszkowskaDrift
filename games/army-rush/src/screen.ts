/** Army Rush's screen module for the host page (D-51, D-70). */
import type { GameModule, HostSdk } from '@pd/sdk';
import { runLengthMs } from './host/runLength';
import { RushSession } from './host/rushSession';
import { createRushScreen } from './view/rushScreen';
import './screen.css';

/** Read-only view for the end-to-end test (`e2e/`). It exposes no controls. */
export type RushTestView = {
  stage(): string;
  lane(slot: number): number | null;
};

declare global {
  interface Window {
    __pdRush?: RushTestView;
  }
}

function createScreen(): GameModule {
  let stop: (() => void) | undefined;

  return {
    mount(element: HTMLElement, sdk: HostSdk) {
      const view = createRushScreen(element);
      const session = new RushSession({ sdk, view, runMs: runLengthMs(window.location.search), random: Math.random });
      session.start();
      let last = performance.now();
      let frame = requestAnimationFrame(function loop(now) {
        frame = requestAnimationFrame(loop);
        const elapsed = Math.max(0, now - last);
        last = now;
        session.tick(elapsed);
      });
      window.__pdRush = {
        stage: () => session.snapshot()?.stage ?? 'idle',
        lane: (slot) => session.snapshot()?.armies[slot - 1]?.lane ?? null,
      };
      stop = () => {
        cancelAnimationFrame(frame);
        delete window.__pdRush;
        session.dispose();
        view.destroy();
        element.replaceChildren();
      };
    },
    unmount() {
      stop?.();
      stop = undefined;
    },
  };
}

export default createScreen();
