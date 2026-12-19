import { useState } from 'preact/hooks';
import type { HostGame } from './catalog';

export type LobbyProps = {
  games: HostGame[];
  notice: string | undefined;
  busy: boolean;
  onCreate: (gameId: string) => void;
};

function players({ minPlayers, maxPlayers }: HostGame['manifest']): string {
  return minPlayers === maxPlayers ? `${maxPlayers} players` : `${minPlayers}–${maxPlayers} players`;
}

/** Pick a game and create a room (D-61). */
export function Lobby({ games, notice, busy, onCreate }: LobbyProps) {
  const [gameId, setGameId] = useState(games[0]?.manifest.id);
  return (
    <main class="lobby">
      <h1>New room</h1>
      {notice && (
        <p class="notice" role="status">
          {notice}
        </p>
      )}
      <fieldset class="games">
        <legend>Game</legend>
        {games.map(({ manifest }) => (
          <label key={manifest.id} class={manifest.id === gameId ? 'game selected' : 'game'}>
            <input type="radio" name="game" value={manifest.id} checked={manifest.id === gameId} onChange={() => setGameId(manifest.id)} />
            <span class="game-name">{manifest.name}</span>
            <span class="game-players">{players(manifest)}</span>
          </label>
        ))}
      </fieldset>
      <button type="button" class="primary" disabled={busy || !gameId} onClick={() => gameId && onCreate(gameId)}>
        {busy ? 'Creating…' : 'Create room'}
      </button>
    </main>
  );
}
