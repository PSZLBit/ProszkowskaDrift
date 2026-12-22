# Proszkowska Drift

Last updated: 2026-12-22

Working title for a hosted multi-game party platform and its first game, a
top-down arcade parking time attack. A gamemaster opens a web page that is the
game screen on a TV or monitor and shows a QR code. Players scan it with their
own phones and get a controller made for the game. Each round is a short parking
time attack on a stylized map of the campus area on Proszkowska Street.

The project is built by a student team. Players need no app and no account; the
gamemaster signs in with an invitation. The platform runs on Cloudflare Workers
and Durable Objects and needs internet access.

## Game in One Paragraph

Players drive around a fixed top-down parking lot, receive a target spot, and
score points for parking there quickly, precisely, and without hitting the
environment. Players compete independently on the same map;
cars do not collide with each other. Rounds last three minutes. The whole map,
all players, and the score are visible on the big screen at once.

A sequence of five spots per round is planned for the MVP. Drift and a racing mode
are post-MVP ideas.

## Components

Root npm workspaces, all TypeScript:

- `apps/worker` — Cloudflare Worker and the `Room` Durable Object: rooms, slots,
  input validation, gamemaster sign-in (GitHub), invitations, and the static
  assets of the host page and the phone controller.
- `apps/host` — the gamemaster page: sign-in, lobby, QR code, players, kick,
  round controls, fullscreen, and the game screen.
- `apps/controller` — the phone controller shell: join, layout renderer,
  reconnect, wake lock, vibration.
- `games/proszkowska-drift` — the first game: manifest, Phaser screen module,
  simulation, scoring.
- `games/super-bash-folds` — the second game: a vendored open-source platform
  fighter with its own phone pad (D-68).
- `games/army-rush` — the third game: two armies run through gates and fight
  (D-70).
- `packages/protocol`, `packages/room-core`, `packages/sdk`, `packages/theme` —
  protocol v2, pure room logic, host and controller SDKs, design tokens.
- `e2e/` — Playwright end-to-end test.
- `documentation/` — source of truth: vision, game design, requirements,
  decisions, architecture, protocol, testing, roadmap, event runbook.

## Technology

- TypeScript (strict), Vite, Preact for the shells, Phaser 3 for the game.
- WebSocket + JSON, protocol version 2.
- Cloudflare Workers + Durable Objects on the free plan; Cloudflare D1 for
  gamemaster accounts only. Room state is deleted at room end.
- Target: 60 FPS display, input at most 30 Hz, ≤100 ms input-to-visible response.

These choices are recorded in
[`documentation/05-architecture-decisions/adr-0006-hosted-web-platform.md`](documentation/05-architecture-decisions/adr-0006-hosted-web-platform.md).
The earlier local system (Go server, Godot game, Android tablets) was retired at
the cutover (D-67).

## Project Status

The hosted platform is implemented and deployed: rooms, gamemaster accounts, host
page, phone controller, and three games (Proszkowska Drift, Super Bash Folds, and
Army Rush). Proszkowska Drift has the demo rules, one parking task per round, and
placeholder art. Latency, frame rate, and quota on real devices are not recorded.

What works, what is missing, and what is not verified:
[`documentation/06-development/project-status.md`](documentation/06-development/project-status.md).

Work board: <https://github.com/orgs/PSZLBit/projects/1>. See
[`documentation/06-development/roadmap.md`](documentation/06-development/roadmap.md).

## Getting Started

### Prerequisites

- Git. On Windows, install Git for Windows. Git Bash is optional for setup; the
  `pre-push` hook runs through Git's bundled shell.
- Node.js 24 or newer.
- For the end-to-end test: Chromium (`npx playwright install chromium`).
- For local sign-in: a development GitHub OAuth app, described in
  [`documentation/06-development/gamemaster-accounts.md`](documentation/06-development/gamemaster-accounts.md).

### Clone and set up

```sh
git clone https://github.com/PSZLBit/ProszkowskaDrift.git
cd ProszkowskaDrift
npm ci
```

Then run the small, idempotent setup script for your platform. It sets the
repository-local `core.hooksPath` to `.githooks` and installs the `pre-push` hook
that blocks direct pushes to `main`.

Linux, macOS, or Git Bash:

```sh
./scripts/setup.sh
```

Windows PowerShell (the command uses a one-off execution-policy bypass):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup.ps1
```

Verify the hook path:

```sh
git config --local --get core.hooksPath
# .githooks
```

The local hook catches accidental direct pushes. It is not a security boundary:
GitHub rules for `main` must still require a pull request and review.

### Build, test, and run

```sh
npm run typecheck   # tsc --noEmit in every workspace and e2e/
npm run build       # builds the host page and phone controller into apps/worker/public
npm test            # Vitest: packages, apps, games, and the Worker in workerd
npm run test:e2e    # Playwright on wrangler dev (after a build)
```

Run the platform locally after a build:

```sh
npm run dev -w @pd/worker
```

Local OAuth secrets, migrations, and invitations are described in
[`documentation/06-development/gamemaster-accounts.md`](documentation/06-development/gamemaster-accounts.md).
For a local documentation preview, follow
[`documentation/06-development/testing.md`](documentation/06-development/testing.md#documentation-site-checks).

## Documentation

Published site: <https://pszlbit.github.io/ProszkowskaDrift/>.

Start with [`documentation/README.md`](documentation/README.md), then read:

- [`documentation/06-development/project-status.md`](documentation/06-development/project-status.md)
- [`documentation/01-vision-scope/vision-scope.md`](documentation/01-vision-scope/vision-scope.md)
- [`documentation/02-game-domain/game-design.md`](documentation/02-game-domain/game-design.md)
- [`documentation/04-product/requirements.md`](documentation/04-product/requirements.md)
- [`documentation/05-architecture-decisions/decision-log.md`](documentation/05-architecture-decisions/decision-log.md)
- [`documentation/06-development/architecture.md`](documentation/06-development/architecture.md)
- [`documentation/06-development/protocol.md`](documentation/06-development/protocol.md)
- [`documentation/06-development/workflow.md`](documentation/06-development/workflow.md)
- [`documentation/06-development/festival-operations.md`](documentation/06-development/festival-operations.md)

## Assets

Third-party asset sources, licences, and AI disclosures are recorded in
[`games/proszkowska-drift/assets/CREDITS.md`](games/proszkowska-drift/assets/CREDITS.md).

## Repository History

The repository started as a Flanki tournament-management web app. On
2026-10-16 the team pivoted to a local real-time play system (D-06), and on
2026-12-15 to the hosted platform (D-49). The old concepts are superseded; the
decision history is kept in the decision log.

## License

To be determined.
