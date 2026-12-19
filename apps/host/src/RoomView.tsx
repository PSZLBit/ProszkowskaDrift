import type { HostConnection, HostConnectionStatus, StopReason } from '@pd/sdk';
import type { GameModule } from '@pd/sdk';
import { useEffect, useMemo, useReducer, useRef, useState } from 'preact/hooks';
import { loadScreen, type HostGame, type LoadedScreen } from './catalog';
import { createHostSdk } from './hostSdk';
import { QrCode } from './QrCode';
import { availableCommands, reduceRoom, type HostSlot } from './room';
import type { StoredRoom } from './roomStore';

export type RoomViewProps = {
  stored: StoredRoom;
  games: HostGame[];
  origin: string;
  createConnection: (room: StoredRoom) => HostConnection;
  createTestScreen: () => GameModule;
  onClosed: (reason: StopReason) => void;
  /** The room stayed unreachable: the shell checks whether the session is gone. */
  onUnreachable: () => void;
  /** Leave the room on this page without ending it. */
  onLeave: () => void;
};

const PHASE_TEXT: Record<string, string> = {
  attract: 'Waiting to start',
  ready: 'Ready',
  countdown: 'Countdown',
  playing: 'Round running',
  paused: 'Paused',
  results: 'Results',
  ended: 'Ended',
};

function slotStatus(slot: HostSlot): string {
  if (slot.connected) {
    return 'Connected';
  }
  return slot.reserved ? 'Disconnected' : 'Open';
}

/** One hosted room: join QR code, players, round controls, and the game screen (D-61). */
export function RoomView({ stored, games, origin, createConnection, createTestScreen, onClosed, onUnreachable, onLeave }: RoomViewProps) {
  const connection = useMemo(() => createConnection(stored), [stored.code, stored.hostToken]);
  const [room, dispatch] = useReducer(reduceRoom, undefined);
  const [status, setStatus] = useState<HostConnectionStatus>({ kind: 'connecting', attempt: 1, unreachable: false });
  const [notice, setNotice] = useState<string | undefined>(undefined);
  const [confirmEnd, setConfirmEnd] = useState(false);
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
      connection.on('room_state', (state) => dispatch({ type: 'room_state', ...state })),
      connection.on('player_joined', (player) => dispatch({ type: 'player_joined', ...player })),
      connection.on('player_left', (left) => dispatch({ type: 'player_left', ...left })),
      connection.on('host_command', (echo) => {
        setNotice(undefined);
        dispatch({ type: 'host_command', ...echo });
      }),
      connection.on('host_denied', (denied) => setNotice(denied.message)),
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

  return (
    <main class="room">
      <aside class="side">
        <section class="join">
          <QrCode text={joinUrl} />
          <div class="code" aria-label="Room code">
            {stored.code}
          </div>
          <div class="join-url">{joinUrl.replace(/^https?:\/\//, '')}</div>
        </section>

        {status.kind === 'connecting' && (
          <p class="notice" role="status">
            {status.unreachable ? 'The room is not reachable. Retrying…' : 'Connecting to the room…'}
          </p>
        )}
        {status.kind === 'connecting' && status.unreachable && (
          <button type="button" onClick={onLeave}>
            Leave room
          </button>
        )}

        {room && (
          <>
            <section class="round">
              <div class="phase" data-phase={room.phase}>
                {PHASE_TEXT[room.phase]}
                {room.roundId > 0 && ` · round ${room.roundId}`}
              </div>
              <div class="commands">
                <button type="button" class="primary" disabled={!online || !can.start} onClick={() => command('start')}>
                  Start
                </button>
                {can.resume ? (
                  <button type="button" disabled={!online} onClick={() => command('resume')}>
                    Resume
                  </button>
                ) : (
                  <button type="button" disabled={!online || !can.pause} onClick={() => command('pause')}>
                    Pause
                  </button>
                )}
                <button type="button" disabled={!online || !can.reset} onClick={() => command('reset')}>
                  Reset
                </button>
                {confirmEnd ? (
                  <>
                    <button type="button" class="danger" disabled={!online} onClick={() => command('end')}>
                      End for everyone
                    </button>
                    <button type="button" onClick={() => setConfirmEnd(false)}>
                      Cancel
                    </button>
                  </>
                ) : (
                  <button type="button" disabled={!online || !can.end} onClick={() => setConfirmEnd(true)}>
                    End room…
                  </button>
                )}
              </div>
              {notice && (
                <p class="notice" role="status">
                  {notice}
                </p>
              )}
              <label class="game-switch">
                Game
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
            </section>

            <section class="players">
              <h2>Players</h2>
              <ul>
                {room.slots.map((slot) => (
                  <li
                    key={slot.slot}
                    class={`player ${slot.connected ? 'connected' : slot.reserved ? 'away' : 'open'}`}
                    style={{ '--player-color': slot.color }}
                    data-slot={slot.slot}
                  >
                    <span class="chip" />
                    <span class="player-label">{slot.label}</span>
                    <span class="player-status">{slotStatus(slot)}</span>
                    {(slot.reserved || slot.connected) && (
                      <button type="button" class="quiet" disabled={!online} onClick={() => command('kick', slot.slot)}>
                        Kick
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </aside>

      <section class="stage">
        {screen === 'failed' && <p class="notice">The game screen did not load; showing the test screen.</p>}
        {screen === 'missing' && <p class="notice">This page does not know the room's game. Reload the page.</p>}
        <div class="screen" ref={screenRef} />
      </section>
    </main>
  );
}
