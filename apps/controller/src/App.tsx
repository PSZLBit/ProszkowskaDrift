import { MAX_PLAYER_NAME_LENGTH, normalizePlayerName, orientationFor, parseLayoutFeedback, type ErrorCode, type GameRef, type Phase } from '@pd/protocol';
import type { ConnectionStatus, ControllerConnection } from '@pd/sdk';
import { PLATFORM_NAME, slotColor } from '@pd/theme';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ControllerRegistry } from './customControllers';
import type { Device } from './device';
import { CustomPad, LayoutPad } from './pads';

export type AppProps = {
  code: string | undefined;
  createConnection: (code: string) => ControllerConnection;
  device: Device;
  registry: ControllerRegistry;
};

type Player = { slot: number; label: string; color: string; name: string | undefined };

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
  // Layout feedback (D-63) is kept here, not in the pad, so a status the game
  // sends right after the welcome is not lost before the pad has rendered.
  const [feedbackStatus, setFeedbackStatus] = useState('');
  const gameRef = useRef<GameRef | undefined>(undefined);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!connection) {
      return;
    }
    // A new game clears the status line; a rejoin to the same game keeps it.
    const take = (next: GameRef) => {
      const current = gameRef.current;
      if (!current || current.id !== next.id || current.version !== next.version) {
        setFeedbackStatus('');
      }
      gameRef.current = next;
      setGame(next);
    };
    const lock = (next: GameRef) => {
      const orientation = orientationFor(next.controller);
      if (orientation) {
        device.lockOrientation(orientation);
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
      connection.on('welcome', ({ slot, label, color, name, phase: current, game: next }) => {
        setPlayer({ slot, label, color, name });
        setPhase(current);
        take(next);
        lock(next);
      }),
      connection.on('game_changed', ({ game: next }) => {
        take(next);
        lock(next);
      }),
      connection.on('feedback', ({ payload }) => {
        // Custom controllers get the raw payload from their pad instead.
        if (gameRef.current?.controller.kind !== 'layout') {
          return;
        }
        const feedback = parseLayoutFeedback(payload);
        if (feedback.status !== undefined) {
          setFeedbackStatus(feedback.status);
        }
        if (feedback.vibrate !== undefined) {
          device.vibrate(feedback.vibrate);
        }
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
      <main class="screen join-screen surface-cobalt">
        <span class="wordmark">{PLATFORM_NAME}</span>
        <div class="join-room">
          <h1>You’re joining room</h1>
          <div class="code-tiles" role="img" aria-label={`Room code ${code}`}>
            {[...code].map((char, index) => (
              <span key={index} class="code-tile" aria-hidden="true">
                {char}
              </span>
            ))}
          </div>
          <p>Check that this matches the code on the TV.</p>
        </div>
        <form
          class="join-actions"
          onSubmit={(event) => {
            event.preventDefault();
            // Closes the phone's keyboard before the page goes fullscreen.
            nameRef.current?.blur();
            device.enterFullscreen();
            device.keepAwake();
            setStarted(true);
            connection.start(normalizePlayerName(nameRef.current?.value));
          }}
        >
          <div class="name-field">
            <label for="player-name">Your name (optional)</label>
            <input
              id="player-name"
              ref={nameRef}
              type="text"
              dir="auto"
              maxLength={MAX_PLAYER_NAME_LENGTH}
              autocomplete="off"
              autocapitalize="words"
              spellcheck={false}
              enterkeyhint="go"
              aria-describedby="player-name-hint"
            />
            <p id="player-name-hint" class="name-hint">
              Shown on the TV. Up to {MAX_PLAYER_NAME_LENGTH} characters.
            </p>
          </div>
          <button type="submit" class="btn btn-go join">
            Join room
          </button>
          <p class="fine">Your screen goes fullscreen and stays awake while you play.</p>
        </form>
      </main>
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
  const orientation = orientationFor(game.controller);
  const seat = slotColor(player.color);
  return (
    <main class="pad" data-orientation={orientation} style={{ '--seat-fill': seat.fill, '--seat-text': seat.text }}>
      <header class="bar">
        <strong class="label">{player.label}</strong>
        {player.name ? (
          <span class="player-name" dir="auto">
            {player.name}
          </span>
        ) : null}
        <span class="phase">{reconnecting ? (notice ?? 'Reconnecting…') : PHASE_TEXT[phase]}</span>
      </header>
      {game.controller.kind === 'layout' ? (
        <LayoutPad
          key={`${game.id}@${game.version}`}
          game={game}
          phase={phase}
          connection={connection}
          device={device}
          status={feedbackStatus}
        />
      ) : (
        <CustomPad
          // The pad gets its slot when it mounts, so a moved player (D-72) needs a new one.
          key={`${game.id}@${game.version}#${player.slot}`}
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
      <span class="wordmark">{PLATFORM_NAME}</span>
      <h1>{title}</h1>
      <div class="screen-body">{children}</div>
    </main>
  );
}
