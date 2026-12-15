/**
 * Entry point for the Phaser client (D-43).
 *
 * Modes:
 *  - `?server=ws://host:port/ws/game&token=...` connects to the Go server. The
 *    server's host commands drive the round through the round controller.
 *  - No query: no server. F12 starts the local debug round (arrow keys drive P1).
 */
import Phaser from 'phaser';
import { ServerConnection, type SocketLike } from './net/serverConnection';
import { RoundController } from './round/roundController';
import { gameConfig, MfdScene } from './render/mfdScene';

function startGame(): void {
  const params = new URLSearchParams(window.location.search);
  const serverUrl = params.get('server');
  const token = params.get('token') ?? '';

  let connection: ServerConnection | null = null;
  const controller = new RoundController({
    now: () => performance.now(),
    send: (type, data) => connection?.send(type, data) ?? false,
    isConnected: () => connection?.isConnected() ?? false,
  });

  if (serverUrl !== null && serverUrl.length > 0) {
    connection = new ServerConnection({
      serverUrl,
      gameToken: token,
      createSocket: (url) => new WebSocket(url) as unknown as SocketLike,
      now: () => performance.now(),
      timeLeftMs: () => controller.remainingMs(),
      isRoundPlaying: () => controller.phase === 'playing',
      log: (message) => console.info(message),
    });
    connection.on('config', (config) => controller.configure(config.roundDurationMs));
    connection.on('slotJoined', ({ slot }) => controller.slotJoined(slot));
    connection.on('slotLeft', ({ slot }) => controller.slotLeft(slot));
    connection.on('hostCommand', ({ command, slot, roundId }) => controller.hostCommand(command, slot, roundId));
    connection.on('connectionState', (connected) => {
      if (!connected) controller.connectionLost();
    });
    connection.start();
  }

  const scene = new MfdScene({ connection, controller });
  new Phaser.Game(gameConfig(scene, 'app'));

  // Read-only view for the browser smoke test (tests/e2e). It exposes no controls.
  window.__pdSmoke = {
    phase: () => controller.phase,
    carCount: () => scene.carCount(),
  };
}

startGame();
