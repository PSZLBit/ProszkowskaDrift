/**
 * Entry point for the Phaser client (D-43).
 *
 * Modes:
 *  - `?server=ws://host:port/ws/game&token=...` connects to the Go server and
 *    drives the cars from the server input store (production path).
 *  - No query: the arrow keys drive slot 1 with no server (local debug only;
 *    the F12 debug round and the host keys come in P6).
 */
import Phaser from 'phaser';
import { ServerConnection, type SocketLike } from './net/serverConnection';
import { gameConfig, MfdScene } from './render/mfdScene';

function startGame(): void {
  const params = new URLSearchParams(window.location.search);
  const serverUrl = params.get('server');
  const token = params.get('token') ?? '';

  let connection: ServerConnection | null = null;
  if (serverUrl !== null && serverUrl.length > 0) {
    connection = new ServerConnection({
      serverUrl,
      gameToken: token,
      createSocket: (url) => new WebSocket(url) as unknown as SocketLike,
      now: () => performance.now(),
      log: (message) => console.info(message),
    });
    connection.start();
  }

  const scene = new MfdScene({ connection });
  new Phaser.Game(gameConfig(scene, 'app'));
}

startGame();
