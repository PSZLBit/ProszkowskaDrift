/** Super Bash Folds' screen module for the host page (D-51, D-68). */
import type { GameModule, HostSdk } from '@pd/sdk';
import engineLicence from './engine/LICENSE?raw';
import { BashSession } from './host/bashSession';
import { matchSeconds } from './host/matchTime';
import { createBashScreen } from './view/bashScreen';
import './screen.css';

/** Read-only view for the end-to-end test (`e2e/`). It exposes no controls. */
export type BashTestView = {
  stage(): string;
  fighterX(slot: number): number | null;
  grounded(slot: number): boolean | null;
};

declare global {
  interface Window {
    __pdBash?: BashTestView;
  }
}

function createScreen(): GameModule {
  let stop: (() => void) | undefined;

  return {
    mount(element: HTMLElement, sdk: HostSdk) {
      const view = createBashScreen(element);
      // The MIT licence asks for its notice in every copy; minifying drops code comments.
      element.append(document.createComment(engineLicence));
      const session = new BashSession({
        sdk,
        view,
        matchSeconds: matchSeconds(window.location.search),
        random: Math.random,
      });
      session.start();
      let last = performance.now();
      let frame = requestAnimationFrame(function loop(now) {
        frame = requestAnimationFrame(loop);
        const elapsed = Math.max(0, now - last);
        last = now;
        session.tick(elapsed);
      });
      window.__pdBash = {
        stage: () => session.stage,
        fighterX: (slot) => session.snapshot()?.fighters[slot - 1]?.position.x ?? null,
        grounded: (slot) => session.snapshot()?.fighters[slot - 1]?.grounded ?? null,
      };
      stop = () => {
        cancelAnimationFrame(frame);
        delete window.__pdBash;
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
