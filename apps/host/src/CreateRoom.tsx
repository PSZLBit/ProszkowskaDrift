import type { HostGame } from './catalog';
import { controllerSummary, playerRange, type ControllerSummary } from './gameSummary';

export type CreateRoomProps = {
  games: HostGame[];
  notice: string | undefined;
  busy: boolean;
  onCreate: (gameId: string) => void;
};

/** A small drawing of the phone and where its controls sit, from the game's layout. */
function PhoneDiagram({ summary }: { summary: ControllerSummary }) {
  if (!summary.zones || !summary.orientation) {
    return null;
  }
  const landscape = summary.orientation === 'landscape';
  const [width, height] = landscape ? [60, 32] : [32, 60];
  const blocks: Array<{ x: number; y: number; h: number }> = [];
  (['left', 'center', 'right'] as const).forEach((zone, zoneIndex) => {
    const n = Math.min(summary.zones![zone], 3);
    if (landscape && summary.stacked?.includes(zone)) {
      // A centred column, 2 apart and at most 22 high.
      const h = Math.min(10, (24 - 2 * n) / n);
      const top = 17 - (n * (h + 2)) / 2;
      for (let i = 0; i < n; i++) {
        blocks.push({ x: 9 + zoneIndex * 17, y: top + i * (h + 2), h });
      }
      return;
    }
    for (let i = 0; i < n; i++) {
      blocks.push(
        landscape
          ? { x: 6 + zoneIndex * 17 + i * 6, y: 11, h: 10 }
          : { x: 5 + zoneIndex * 8, y: 44 - i * 12, h: 10 },
      );
    }
  });
  return (
    <svg class="phone-diagram" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <rect x="1" y="1" width={width - 2} height={height - 2} rx="6" fill="none" stroke="currentColor" stroke-width="2" />
      {blocks.map(({ x, y, h }, index) => (
        <rect key={index} x={x} y={y} width="5" height={h} rx="1.5" fill="currentColor" />
      ))}
    </svg>
  );
}

/** Pick a game and create a room (D-61), styled as the create-room desk page (D-66). */
export function CreateRoom({ games, notice, busy, onCreate }: CreateRoomProps) {
  return (
    <main class="create">
      <h1>What are we playing?</h1>
      {notice && (
        <p class="notice" role="status">
          {notice}
        </p>
      )}
      <ul class="game-list">
        {games.map(({ manifest }) => {
          const summary = controllerSummary(manifest);
          const headingId = `game-${manifest.id}`;
          return (
            <li key={manifest.id} class="game-row">
              <div class="game-cover" aria-hidden="true">
                {manifest.name}
              </div>
              <div class="game-info">
                <h2 id={headingId}>{manifest.name}</h2>
                <dl class="game-facts">
                  <div>
                    <dt>Players</dt>
                    <dd>{playerRange(manifest)}</dd>
                  </div>
                  <div>
                    <dt>Phone</dt>
                    <dd>
                      <PhoneDiagram summary={summary} />
                      {summary.text}
                    </dd>
                  </div>
                </dl>
              </div>
              <button
                type="button"
                class="btn btn-primary btn-large"
                aria-describedby={headingId}
                disabled={busy}
                onClick={() => onCreate(manifest.id)}
              >
                {busy ? 'Creating…' : 'Create room'}
              </button>
            </li>
          );
        })}
      </ul>
      <p class="more">More games will appear here as they are added.</p>
      <section class="how" aria-labelledby="how-heading">
        <h2 id="how-heading">How a room works</h2>
        <ol>
          <li>Put this browser window on the TV and go fullscreen.</li>
          <li>Players scan the code with their phones.</li>
          <li>Press Start round when everyone has a seat.</li>
        </ol>
      </section>
    </main>
  );
}
