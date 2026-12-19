import type { GameModule, HostConnection, StopReason } from '@pd/sdk';
import { useEffect, useState } from 'preact/hooks';
import { AccountBar } from './AccountBar';
import type { HostApi } from './api';
import type { HostGame } from './catalog';
import type { Fullscreen } from './fullscreen';
import { Lobby } from './Lobby';
import { RoomView } from './RoomView';
import { clearRoom, loadRoom, saveRoom, type StoredRoom } from './roomStore';

export type AppProps = {
  api: HostApi;
  games: HostGame[];
  origin: string;
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  createConnection: (room: StoredRoom) => HostConnection;
  createTestScreen: () => GameModule;
  fullscreen: Fullscreen;
};

type Auth = { kind: 'checking' } | { kind: 'unreachable' } | { kind: 'signedOut' } | { kind: 'signedIn'; email: string };

const CLOSED_TEXT: Partial<Record<StopReason, string>> = {
  room_ended: 'The room has ended.',
  room_not_found: 'That room no longer exists.',
  auth_failed: 'This page can no longer control that room.',
  protocol_mismatch: 'This page is out of date. Reload it.',
};

const CREATE_ERROR_TEXT: Record<string, string> = {
  rate_limited: 'Too many rooms in a short time. Wait a minute and try again.',
  game_not_found: 'The server does not know this game. Reload the page.',
  unreachable: 'The server is not reachable. Check the connection and try again.',
};

/** The gamemaster host page (H5, D-61): sign-in gate, lobby, and the hosted room. */
export function App({ api, games, origin, storage, createConnection, createTestScreen, fullscreen }: AppProps) {
  const [auth, setAuth] = useState<Auth>({ kind: 'checking' });
  const [room, setRoom] = useState<StoredRoom | undefined>(() => loadRoom(storage));
  const [notice, setNotice] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const check = () => {
    setAuth({ kind: 'checking' });
    api.me().then(
      (account) => setAuth(account ? { kind: 'signedIn', email: account.email } : { kind: 'signedOut' }),
      () => setAuth({ kind: 'unreachable' }),
    );
  };
  useEffect(check, []);

  const leaveRoom = (message?: string) => {
    clearRoom(storage);
    setRoom(undefined);
    setNotice(message);
  };

  if (auth.kind === 'checking') {
    return <main class="gate" aria-busy="true" />;
  }
  if (auth.kind === 'unreachable') {
    return (
      <main class="gate">
        <h1>Proszkowska Drift</h1>
        <p>The server is not reachable.</p>
        <button type="button" class="primary" onClick={check}>
          Try again
        </button>
      </main>
    );
  }
  if (auth.kind === 'signedOut') {
    return (
      <main class="gate">
        <h1>Proszkowska Drift</h1>
        <p>Gamemasters sign in to host a room.</p>
        <a class="primary" href="/auth/github/start">
          Sign in with GitHub
        </a>
      </main>
    );
  }

  const create = async (gameId: string) => {
    setBusy(true);
    setNotice(undefined);
    const result = await api.createRoom(gameId);
    setBusy(false);
    if (result.ok) {
      const next = { code: result.code, hostToken: result.hostToken };
      saveRoom(storage, next);
      setRoom(next);
    } else if (result.status === 401) {
      setAuth({ kind: 'signedOut' });
    } else {
      setNotice(CREATE_ERROR_TEXT[result.error] ?? 'The room could not be created. Try again.');
    }
  };

  // A room that stays unreachable may only mean the session is gone (the
  // upgrade gets 401). The room stays stored, so it resumes after sign-in.
  const checkSession = () => {
    api.me().then(
      (account) => {
        if (!account) {
          setAuth({ kind: 'signedOut' });
        }
      },
      () => {},
    );
  };

  const signOut = async () => {
    leaveRoom();
    await api.logout().catch(() => {});
    setAuth({ kind: 'signedOut' });
  };

  const deleteAccount = async () => {
    const deleted = await api.deleteAccount().catch(() => false);
    if (deleted) {
      leaveRoom();
      setAuth({ kind: 'signedOut' });
    } else {
      setNotice('The account could not be deleted. Try again.');
    }
  };

  return (
    <div class="shell">
      <AccountBar email={auth.email} fullscreen={fullscreen} onSignOut={signOut} onDeleteAccount={deleteAccount} />
      {room ? (
        <RoomView
          key={room.code}
          stored={room}
          games={games}
          origin={origin}
          createConnection={createConnection}
          createTestScreen={createTestScreen}
          onClosed={(reason) => leaveRoom(CLOSED_TEXT[reason] ?? 'The connection to the room was closed.')}
          onUnreachable={checkSession}
          onLeave={() => leaveRoom()}
        />
      ) : (
        <Lobby games={games} notice={notice} busy={busy} onCreate={create} />
      )}
    </div>
  );
}
