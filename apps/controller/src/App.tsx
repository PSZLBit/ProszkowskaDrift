import type { ErrorCode, GameRef, Phase } from '@pd/protocol';
import type { ConnectionStatus, ControllerConnection } from '@pd/sdk';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { ControllerRegistry } from './customControllers';
import type { Device } from './device';
import { CustomPad, LayoutPad } from './pads';

export type AppProps = {
  code: string | undefined;
  createConnection: (code: string) => ControllerConnection;
  device: Device;
  registry: ControllerRegistry;
};

type Player = { slot: number; label: string; color: string };

const PHASE_TEXT: Record<Phase, string> = {
  attract: 'Waiting for the host',
  ready: 'Get ready',
  countdown: 'Starting…',
  playing: 'Go!',
  paused: 'Paused',
  results: 'Round over',
  ended: 'Room ended',
};

const STOPPED_TEXT: Partial<Record<ErrorCode | 'room_ended' | 'left', string>> = {
  kicked: 'The host removed you from the room.',
  room_not_found: 'This room does not exist. Check the code.',
  host_gone: 'The host left, so the room has ended.',
  room_ended: 'The room has ended. Thanks for playing!',
  auth_failed: 'This phone could not join the room.',
  protocol_mismatch: 'This page is out of date. Reload it to play.',
  left: 'You left the room.',
};

const RETRY_TEXT: Partial<Record<ErrorCode, string>> = {
  // Another tab, or an old connection the room has not dropped yet.
  token_in_use: 'This phone is still connected. Retrying…',
  room_full: 'The room is full. Waiting for a free slot…',
};

/** The phone controller shell (H4, D-60). */
export function App({ code, createConnection, device, registry }: AppProps) {
  const connection = useMemo(() => (code ? createConnection(code) : undefined), [code]);
  const [started, setStarted] = useState(false);
  const [status, setStatus] = useState<ConnectionStatus | undefined>(undefined);
  const [player, setPlayer] = useState<Player | undefined>(undefined);
  const [game, setGame] = useState<GameRef | undefined>(undefined);
  const [phase, setPhase] = useState<Phase>('attract');
  const [notice, setNotice] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!connection) {
      return;
    }
    const lock = (next: GameRef) => {
      if (next.controller.kind === 'layout') {
        device.lockOrientation(next.controller.layout.orientation);
      } else {
        device.unlockOrientation();
      }
    };
    const offs = [
      connection.on('status', (next) => {
        setStatus(next);
        if (next.kind === 'joined') {
          setNotice(undefined);
        }
      }),
      connection.on('welcome', ({ slot, label, color, phase: current, game: next }) => {
        setPlayer({ slot, label, color });
        setPhase(current);
        setGame(next);
        lock(next);
      }),
      connection.on('game_changed', ({ game: next }) => {
        setGame(next);
        lock(next);
      }),
      connection.on('phase', ({ phase: next }) => setPhase(next)),
      connection.on('error', ({ code: errorCode }) => {
        if (errorCode === 'kicked') {
          device.vibrate([200, 100, 200]);
        }
        const text = RETRY_TEXT[errorCode];
        if (text) {
          setNotice(text);
        }
      }),
    ];
    return () => {
      offs.forEach((off) => off());
      connection.dispose();
    };
  }, [connection]);

  useEffect(() => {
    if (phase === 'playing') {
      device.vibrate([60, 40, 60]);
    }
  }, [phase]);

  if (!code || !connection) {
    return <Screen title="Invalid link">This link has no valid room code. Scan the QR code again.</Screen>;
  }
  if (!started) {
    return (
      <Screen title={`Room ${code}`}>
        <button
          type="button"
          class="join"
          onClick={() => {
            device.enterFullscreen();
            device.keepAwake();
            setStarted(true);
            connection.start();
          }}
        >
          Tap to join
        </button>
      </Screen>
    );
  }
  if (status?.kind === 'stopped') {
    return <Screen title="Disconnected">{STOPPED_TEXT[status.reason] ?? 'The connection was closed.'}</Screen>;
  }
  if (!player || !game) {
    const unreachable = status?.kind === 'connecting' && status.unreachable;
    return (
      <Screen title={`Room ${code}`}>
        {notice ?? (unreachable ? `Cannot reach room ${code}. Check the code; still trying…` : 'Connecting…')}
      </Screen>
    );
  }

  const reconnecting = status?.kind === 'connecting';
  const orientation = game.controller.kind === 'layout' ? game.controller.layout.orientation : undefined;
  return (
    <main class="pad" data-orientation={orientation} style={{ '--player-color': player.color }}>
      <header class="bar">
        <strong class="label">{player.label}</strong>
        <span class="phase">{reconnecting ? (notice ?? 'Reconnecting…') : PHASE_TEXT[phase]}</span>
      </header>
      {game.controller.kind === 'layout' ? (
        <LayoutPad key={`${game.id}@${game.version}`} game={game} phase={phase} connection={connection} device={device} />
      ) : (
        <CustomPad
          key={`${game.id}@${game.version}`}
          game={game}
          phase={phase}
          connection={connection}
          device={device}
          registry={registry}
          player={player}
        />
      )}
      {orientation ? <div class="rotate-hint">Turn your phone to {orientation}</div> : null}
    </main>
  );
}

function Screen({ title, children }: { title: string; children: preact.ComponentChildren }) {
  return (
    <main class="screen">
      <h1>{title}</h1>
      <div class="screen-body">{children}</div>
    </main>
  );
}
