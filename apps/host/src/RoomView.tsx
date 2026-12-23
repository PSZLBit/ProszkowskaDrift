import type { HostConnection, HostConnectionStatus, StopReason } from '@pd/sdk';
import type { GameModule } from '@pd/sdk';
import { useEffect, useMemo, useReducer, useRef, useState } from 'preact/hooks';
import { loadScreen, type HostGame, type LoadedScreen } from './catalog';
import { createHostSdk } from './hostSdk';
import { slotColor } from '@pd/theme';
import { CodeTiles } from './CodeTiles';
import type { Fullscreen } from './fullscreen';
import { phaseText } from './gameSummary';
import { QrCode } from './QrCode';
import { availableCommands, reduceRoom, type HostSlot } from './room';
import type { StoredRoom } from './roomStore';

export type RoomViewProps = {
  stored: StoredRoom;
  games: HostGame[];
  origin: string;
  createConnection: (room: StoredRoom) => HostConnection;
  createTestScreen: () => GameModule;
  fullscreen: Fullscreen;
  onClosed: (reason: StopReason) => void;
  /** The room stayed unreachable: the shell checks whether the session is gone. */
  onUnreachable: () => void;
  /** Leave the room on this page without ending it. */
  onLeave: () => void;
  onSignOut: () => void;
};

function slotStatus(slot: HostSlot): string {
  if (slot.connected) {
    return 'Connected';
  }
  return slot.reserved ? 'Disconnected' : 'Open';
}

/**
 * One hosted room on the TV (D-61, D-66). Between rounds it is the lobby: the
 * code, the QR code, and the seats fill the screen. During a round the game's
 * screen fills it under a compact bar. The screen element stays mounted in
 * both layouts, so the game is never remounted when the layout changes.
 */
export function RoomView({ stored, games, origin, createConnection, createTestScreen, fullscreen, onClosed, onUnreachable, onLeave, onSignOut }: RoomViewProps) {
  const connection = useMemo(() => createConnection(stored), [stored.code, stored.hostToken]);
  const [room, dispatch] = useReducer(reduceRoom, undefined);
  const [status, setStatus] = useState<HostConnectionStatus>({ kind: 'connecting', attempt: 1, unreachable: false });
  const [notice, setNotice] = useState<string | undefined>(undefined);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const kickPending = useRef(false);
  const [fullscreenActive, setFullscreenActive] = useState(fullscreen.isActive());
  useEffect(() => fullscreen.onChange(() => setFullscreenActive(fullscreen.isActive())), [fullscreen]);
  const [screen, setScreen] = useState<LoadedScreen['kind'] | 'missing' | undefined>(undefined);
  const screenRef = useRef<HTMLDivElement>(null);
  const roomRef = useRef(room);
  roomRef.current = room;
  const closedRef = useRef(onClosed);
  closedRef.current = onClosed;
  const unreachableRef = useRef(onUnreachable);
  unreachableRef.current = onUnreachable;

  useEffect(() => {
    const offs = [
      connection.on('status', (next) => {
        setStatus(next);
        if (next.kind === 'stopped') {
          closedRef.current(next.reason);
        } else if (next.kind === 'connecting' && next.unreachable) {
          // The Worker refuses the upgrade with 401 when the session is gone; the browser only sees a failed socket.
          unreachableRef.current();
        }
      }),
      connection.on('room_state', (state) => {
        kickPending.current = false;
        setNotice(undefined);
        dispatch({ type: 'room_state', ...state });
      }),
      connection.on('player_joined', (player) => dispatch({ type: 'player_joined', ...player })),
      connection.on('player_left', (left) => dispatch({ type: 'player_left', ...left })),
      connection.on('host_command', (echo) => {
        kickPending.current = false;
        setNotice(undefined);
        dispatch({ type: 'host_command', ...echo });
      }),
      connection.on('host_denied', (denied) => {
        kickPending.current = false;
        setNotice(denied.message);
      }),
    ];
    connection.start();
    return () => {
      for (const off of offs) {
        off();
      }
      connection.dispose();
    };
  }, [connection]);

  const gameId = room?.gameId;
  useEffect(() => {
    if (!gameId) {
      return;
    }
    const game = games.find((candidate) => candidate.manifest.id === gameId);
    if (!game) {
      setScreen('missing');
      return;
    }
    let cancelled = false;
    let mounted: { module: GameModule; dispose: () => void } | undefined;
    void loadScreen(game, createTestScreen()).then(({ module, kind }) => {
      const element = screenRef.current;
      if (cancelled || !element) {
        return;
      }
      const { sdk, dispose } = createHostSdk({
        code: stored.code,
        game: game.manifest,
        connection,
        players: () => roomRef.current?.slots ?? [],
        phase: () => roomRef.current?.phase ?? 'attract',
        phaseReported: ({ phase, roundId }) => dispatch({ type: 'phase_reported', phase, roundId }),
      });
      module.mount(element, sdk);
      mounted = { module, dispose };
      setScreen(kind);
    });
    return () => {
      cancelled = true;
      if (mounted) {
        mounted.module.unmount();
        mounted.dispose();
      }
    };
  }, [gameId, connection]);

  const joinUrl = `${origin}/j/${stored.code}`;
  const online = status.kind === 'connected' && room !== undefined;
  const can = availableCommands(room?.phase ?? 'ended');
  const command = (name: Parameters<HostConnection['command']>[0], slot?: number) => {
    connection.command(name, slot);
  };
  /**
   * The next player moves into the slot of a removed one (D-72), so a double
   * click, or a second click before the room answered, would remove them too.
   */
  const kick = (slot: number, clicks: number) => {
    if (clicks <= 1 && !kickPending.current) {
      kickPending.current = connection.command('kick', slot);
    }
  };
  // The end of a room stays in the lobby layout: the page leaves the room right after.
  const lobby = !room || room.phase === 'attract' || room.phase === 'ready' || room.phase === 'ended';
  const gameName = games.find((candidate) => candidate.manifest.id === room?.gameId)?.manifest.name ?? 'Your room';

  return (
    <main class="room surface-cobalt" data-layout={lobby ? 'lobby' : 'round'}>
      <header class="room-bar">
        <div class="room-title">
          <h1>{gameName}</h1>
          <p class="phase" data-phase={room?.phase} role="status">
            {room ? phaseText(room.phase, room.roundId) : ''}
          </p>
        </div>
        {!lobby && <CodeTiles code={stored.code} class="code-small" />}
        <div class="room-actions">
          {room && (
            <label class="game-switch">
              <span class="visually-hidden">Game</span>
              <select
                value={room.gameId}
                disabled={!online || !can.selectGame}
                onChange={(event) => connection.selectGame((event.currentTarget as HTMLSelectElement).value)}
              >
                {games.map(({ manifest }) => (
                  <option key={manifest.id} value={manifest.id}>
                    {manifest.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {fullscreen.supported && (
            <button type="button" class="btn" onClick={() => fullscreen.toggle()}>
              {fullscreenActive ? 'Exit fullscreen' : 'Fullscreen'}
            </button>
          )}
          {confirmEnd ? (
            <span class="confirm-end" role="group" aria-label="End the room">
              <button type="button" class="btn btn-light" disabled={!online} onClick={() => command('end')}>
                End for everyone
              </button>
              <button type="button" class="btn" onClick={() => setConfirmEnd(false)}>
                Cancel
              </button>
            </span>
          ) : (
            <button type="button" class="btn" disabled={!online || !can.end} onClick={() => setConfirmEnd(true)}>
              End room…
            </button>
          )}
          <button type="button" class="btn btn-text" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      </header>

      {status.kind === 'connecting' && (
        <div class="room-notice" role="status">
          <p>{status.unreachable ? 'The room is not reachable. Retrying…' : 'Connecting to the room…'}</p>
          {status.unreachable && (
            <button type="button" class="btn" onClick={onLeave}>
              Leave room
            </button>
          )}
        </div>
      )}

      {/* Outside the stage, which the lobby covers. */}
      {screen === 'failed' && <p class="notice screen-notice">The game screen did not load, so the test screen is shown.</p>}
      {screen === 'missing' && <p class="notice screen-notice">This page does not know the room’s game. Reload the page.</p>}

      {lobby && (
        <section class="join" aria-labelledby="join-heading">
          <div class="join-text">
            <h2 id="join-heading">
              Scan the code with your phone, or open <span class="join-url">{joinUrl.replace(/^https?:\/\//, '')}</span>
            </h2>
            <CodeTiles code={stored.code} class="code-large" />
          </div>
          <div class="qr-frame">
            <QrCode text={joinUrl} />
          </div>
        </section>
      )}

      {room && (
        <ul class="players" aria-label="Seats">
          {room.slots.map((slot) => {
            const colors = slotColor(slot.color);
            const state = slot.connected ? 'connected' : slot.reserved ? 'away' : 'open';
            return (
              <li
                key={slot.slot}
                class={`player ${state}${state === 'open' ? '' : ' surface-white'}`}
                style={{ '--seat-fill': colors.fill, '--seat-text': colors.text }}
                data-slot={slot.slot}
              >
                <span class="seat-label" aria-hidden="true">
                  {slot.label}
                </span>
                <span class="seat-text">
                  {/* An open or named seat shows its number on the tile only; the label stays for screen readers. */}
                  <strong class={state === 'open' || slot.name ? 'player-label visually-hidden' : 'player-label'}>{slot.label}</strong>
                  {slot.name && (
                    <strong class="player-name" dir="auto">
                      {slot.name}
                    </strong>
                  )}
                  <span class="player-status">{slotStatus(slot)}</span>
                </span>
                {(slot.reserved || slot.connected) && (
                  <button
                    type="button"
                    class="btn btn-text seat-remove"
                    aria-label={slot.name ? `Remove ${slot.label} (${slot.name})` : `Remove ${slot.label}`}
                    disabled={!online}
                    onClick={(event) => kick(slot.slot, event.detail)}
                  >
                    Remove
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {room && (
        <div class="round-controls">
          {(lobby || can.start) && (
            <button type="button" class="btn btn-go start" disabled={!online || !can.start} onClick={() => command('start')}>
              Start round
            </button>
          )}
          {lobby ? (
            <p class="round-hint">The round starts with whoever has joined. Others can join between rounds.</p>
          ) : (
            <>
              {can.resume ? (
                <button type="button" class="btn" disabled={!online} onClick={() => command('resume')}>
                  Resume
                </button>
              ) : (
                <button type="button" class="btn" disabled={!online || !can.pause} onClick={() => command('pause')}>
                  Pause
                </button>
              )}
              <button type="button" class="btn" disabled={!online || !can.reset} onClick={() => command('reset')}>
                Reset
              </button>
            </>
          )}
          {notice && (
            <p class="notice" role="status">
              {notice}
            </p>
          )}
        </div>
      )}

      <section class="stage" aria-label="Game screen" aria-hidden={lobby ? 'true' : undefined}>
        <div class="screen" ref={screenRef} />
      </section>
    </main>
  );
}
