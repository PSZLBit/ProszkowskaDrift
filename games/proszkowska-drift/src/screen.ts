/**
 * Proszkowska Drift's screen module for the host page (H6, D-51, D-63): the
 * Phaser scene runs inside the host's screen element, and `DriftSession`
 * connects it to the room through `HostSdk`.
 */
import Phaser from 'phaser';
import type { GameModule, HostSdk } from '@pd/sdk';
import { DriftSession } from './host/driftSession';
import { roundLengthMs } from './host/roundLength';
import { gameConfig, MfdScene } from './render/mfdScene';

/** Read-only view for the end-to-end test (`e2e/`). It exposes no controls. */
export type DriftTestView = {
  phase(): string;
  carCount(): number;
  carPosition(slot: number): { x: number; y: number } | null;
};

declare global {
  interface Window {
    __pdDrift?: DriftTestView;
  }
}

function createScreen(): GameModule {
  let session: DriftSession | undefined;
  let game: Phaser.Game | undefined;
  let view: Window | undefined;

  return {
    mount(element: HTMLElement, sdk: HostSdk) {
      view = element.ownerDocument.defaultView ?? undefined;
      session = new DriftSession({
        sdk,
        roundLengthMs: roundLengthMs(view?.location.search ?? ''),
        now: () => performance.now(),
      });
      session.start();
      const scene = new MfdScene({ inputs: session, controller: session.controller, roomCode: sdk.code });
      game = new Phaser.Game(gameConfig(scene, element));
      const controller = session.controller;
      if (view) {
        view.__pdDrift = {
          phase: () => controller.phase,
          carCount: () => scene.carCount(),
          carPosition: (slot) => scene.carPosition(slot),
        };
      }
    },
    unmount() {
      if (view) delete view.__pdDrift;
      game?.destroy(true);
      session?.dispose();
      game = undefined;
      session = undefined;
      view = undefined;
    },
  };
}

export default createScreen();
