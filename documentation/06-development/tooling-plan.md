# Tooling and Quality Gate Plan

Status: Draft
Last updated: 2026-12-19

Developer tooling for the project. A tool enters the repository only with a
**trigger**, an **owner**, and — if it changes the stack or the merge gate — a
**decision entry** (D-22, D-27, D-28, D-30).

## Available Now

| Tool | Purpose | Notes |
|------|---------|-------|
| `.editorconfig` | Consistent indentation and line endings across editors | Go tabs, GDScript tabs, Kotlin 4 spaces |
| `.gitattributes` | LF normalization and binary-file handling | Protects Windows/Linux collaboration |
| `.gitignore` | Keep builds, local config, secrets, and generated files out | Update per component after scaffold |
| `.github/CODEOWNERS` | Default review routing | Component placeholders to fill when roles are assigned |
| `scripts/setup.sh` | Local developer setup on Linux/macOS and Windows Git Bash | Small, idempotent; installs hooks; no task runner |
| `scripts/setup.ps1` | Local developer setup on Windows PowerShell | Small, idempotent; installs hooks; no task runner |
| `.githooks/pre-push` | Block direct pushes to `main` | Installed by both setup scripts |

`scripts/setup.sh` and `scripts/setup.ps1` are the local setup entry points for
Linux/macOS/Git Bash and Windows PowerShell. They are owned by the team and
triggered by repository onboarding. `setup.ps1` exists because Windows
PowerShell shells without Git Bash on `PATH` cannot run `setup.sh`; it needs Git
for Windows and Windows PowerShell 5.1, but not Git Bash on `PATH`. The
`pre-push` hook itself is a POSIX shell script and runs through Git's bundled
shell. Keep the scripts small and idempotent; add steps only when they are
needed. They must not install component toolchains implicitly.

Do not add a general task runner (Make, Just, etc.) until repeated commands
justify it; extend these scripts or add a focused script first.

## Documentation Site

The project documentation is built with MkDocs and published to GitHub Pages
from the `main` branch (D-30).

| Item | Purpose | Notes |
|------|---------|-------|
| `mkdocs.yml` | Site configuration | Root config; `docs_dir: documentation`, `site_url` set for the project Pages path |
| `requirements-docs.txt` | Reproducible docs toolchain | Pins `mkdocs==1.6.1`; install with `pip install -r requirements-docs.txt` |
| `.github/workflows/docs.yml` | Build and deploy | `mkdocs build --strict` on docs changes; deploys `main` to Pages |

- Published URL: <https://pszlbit.github.io/ProszkowskaDrift/>.
- `documentation/` remains the source of truth; the published site is a
  read-only copy.
- `site/` is generated output; do not edit or commit it.
- Pages uses **Source: GitHub Actions**.

## Formatting and Linting

Add per component, when the component exists.

| Component | Tool | Trigger | Notes |
|-----------|------|---------|-------|
| Go server | `gofmt`, `go vet`; optionally `golangci-lint` | `server/` scaffold | Start with gofmt + vet; add more linters only if they catch real issues |
| Kotlin controller | Android lint (`lintDebug`); optionally `ktlint`/`detekt` | `controller-android/` scaffold | Android lint runs in `.github/workflows/controller.yml`; `ktlint`/`detekt` are not added because AGP built-in Kotlin and lint cover the scaffold. Do not add AndroidX/Compose tooling |
| GDScript | `gdformat` / `gdlint` (gdtoolkit) | `game/` scaffold | Optional and not added; the scaffold relies on the Godot parser/import and headless tests. Add only if formatting drift becomes a real problem; keep Python tooling out of the shipped game |
| Markdown | `markdownlint` + link checker | When the docs volume grows | Keep it fast; optional and not a merge blocker at first |
| YAML/JSON | Editor/schema validation | With the first config file | Avoid a Node-based toolchain unless it earns its place |

## Git Hooks

- `.githooks/pre-commit`: run formatters/linters on changed files only, once the
  toolchains exist. It must stay fast (a few seconds). Document an emergency
  bypass; do not make a hook required for correctness.
- `.githooks/pre-push`: blocks direct pushes to `main`; the setup scripts
  install it. The hook is a local convenience; GitHub rules remain the
  enforcement.
- Add new hook files with `git add --chmod=+x`; the setup scripts do not
  rewrite the Git index.
- Do not add a hook before its tool is configured. A missing binary must not
  break commits.

## Commit Message Validation

- Goal: make the `<type>(<scope>): <summary>` convention (D-28) automatic.
- Preferred order: a small shell or Go script run by CI, or `commitlint` if the
  team accepts a dev-only Node tool. Prefer the script; do not add Node to the
  product.
- Trigger: first CI workflow (M1). Until then, review the convention manually.
- Validate messages on pull requests. Do not block GitHub-generated merge
  commits or the initial docs commits if they predate the rule.

## CI Quality Gates

The Go server scaffold (S0-04, 2026-10-21), the game scaffold (S0-05,
2026-10-26), the controller scaffold (S0-05, 2026-11-09), and the documentation
site activated the free-tier gates that do not need extra tooling:

1. Go job: `go test -race ./...`, `go vet ./...`, build — active in
   `.github/workflows/server.yml` since the `server/` scaffold.
2. Android job: `testDebugUnitTest`, `assembleDebug`, and `lintDebug` — active
   in `.github/workflows/controller.yml` since the controller client was
   promoted (D-35). It sets up JDK 21 and Android compile SDK 37/build tools 37,
   caches Gradle through `gradle/actions/setup-gradle`, and uploads the debug
   APK.
3. Godot job (current; removed at the D-43 cutover, see
   `phaser-migration-plan.md`): headless import plus `game/tests/run_tests.gd` — active in
   `.github/workflows/game.yml` since the game scaffold. It pins Godot 4.7.2 and
   downloads it in CI. Export only on tags if CI time becomes a problem.
   Node job (D-43, added 2026-12-11, removed in H6 by D-63 with the local
   Phaser client; the game's checks moved to the Platform job): `npm ci`, `tsc --noEmit`, Vitest, `vite build`, and the Playwright
   browser smoke (`game/tests/e2e`, Chromium installed in CI). Node 24 (LTS),
   pins in `game/package.json`: Vite 7.3.8, Vitest 5.1.2 (bumped from 3.2.7 by
   Dependabot, which removed the `tinypool` advisory), Playwright 1.66.0,
   TypeScript 5.9.3, Phaser 3.90.0.
   Platform job (hosted platform H1, D-55, added 2026-12-19):
   `.github/workflows/platform.yml` runs `npm ci`, `npm run typecheck` (`tsc
   --noEmit` in every workspace; `apps/worker` first runs `wrangler types`),
   and `npm test` (Vitest projects over `packages/*` and `apps/*`) at the
   repository root when the root workspace files, `packages/**`, `apps/**`, or
   `games/**` change. Node 24 (LTS); pins in the root `package.json`:
   TypeScript 5.9.3 and Vitest 5.1.2, the same versions as `game/`. The shared
   compiler settings are in `tsconfig.base.json` (strict,
   `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, no DOM types so
   packages also run in Workers). Workspaces: `packages/*`, `apps/*`, and
   `games/*` (since H6, D-63: `games/proszkowska-drift` pins Phaser 3.90.0
   and builds with the host's Vite 8.4.4; `game/package.json` and its
   lockfile are removed). `apps/worker` (H3, D-57) pins Wrangler
   4.176.0 and `@cloudflare/vitest-plugin` 1.13.0, which runs the worker tests
   inside workerd on the same Vitest 5.1.2 (the older
   `@cloudflare/vitest-pool-workers` is deprecated and needed Vitest 4). The
   generated `worker-configuration.d.ts` is not committed. The admin scripts in
   `apps/worker/scripts` (D-58) run on Node 24 type stripping and are
   typechecked with `tsconfig.scripts.json` and `@types/node` 24.19.5. Local
   OAuth secrets live in the gitignored `apps/worker/.dev.vars`.
   `apps/controller` (H4, D-60) pins Preact 11.3.0, Vite 8.4.4 (the version
   Vitest already uses; the 7.3.8 of the old `game/` lockfile is gone since H6), and
   happy-dom 21.0.4 for its tests; JSX uses Vite's built-in transform, so there
   is no `@preact/preset-vite` or Babel. `npm run build` at the root builds
   every workspace that has a `build` script; the controller goes to the
   gitignored `apps/worker/public/play/`. The Platform job runs it before the
   tests, and Cloudflare Workers Builds needs it as its build command.
   `apps/host` (H5, D-61) uses the same Preact, Vite, and happy-dom pins and
   adds `qrcode-generator` 2.0.4 (fixed by ADR-0006); it builds into the
   gitignored `apps/worker/public/host/`. `apps/worker/public/.assetsignore` is
   tracked so the assets folder exists before a build (D-62). The host build
   emits each game's screen module as its own lazy chunk; the warning limit is
   1.5 MB for the Phaser chunk (D-63). The end-to-end test uses Playwright
   1.66.0 (the pin the old `game/` used) and `@types/node` 24.19.5 as root
   devDependencies, with its config in `e2e/`; the Platform job installs
   Chromium and runs `npm run test:e2e` after the unit tests and uploads the
   report on failure. `npm run typecheck` also checks `e2e/`.
4. Docs job: `mkdocs build --strict` when documentation, the MkDocs config, or
   its requirements change — active in `.github/workflows/docs.yml`.
5. Sample environment smoke jobs: build the Go server and (for the controller
   sample) `fakecontroller`, start the server, check `/healthz`, and run a
   two-client, five-second controller sample — active in
   `.github/workflows/sample-environments.yml` since 2026-11-10 (issue #80).
6. Cache Go modules, Gradle, and Godot downloads where possible; the Go job
   caches modules through `actions/setup-go`, and the controller job uses the
   Gradle action cache.
7. Required checks for `main`: Go tests/vet, Godot headless tests, and the
   Android unit test/build/lint job. Branch protection is a repository-settings
   task and is not configured yet.

Pending in the Go job: `govulncheck ./...` (trigger met with the server
scaffold; wire it pinned to a version). Pending overall: commit-message
validation — its trigger ("first CI workflow") is now met; add a small script
run by CI, not a Node tool chain.

No containers, cloud runners, or paid services. If a check cannot run, the PR
must say so (Definition of Done in `workflow.md`).

## Coverage

- No percentage threshold at MVP. Coverage is a diagnostic, not a gate.
- If a threshold is added later, apply it only to pure-logic packages (scoring,
  task assignment, session/slots, validation, protocol) and keep it low enough
  to avoid test theater.
- Prefer covering the decisions and edge cases listed in `testing.md`.

## Dependency and Security Checks

- Dependabot for Go modules, Gradle, and GitHub Actions (free for the repo).
- `go vuln check ./...` in the Go CI job once `server/` exists.
- Review every Android dependency against API 19 before adding it (ADR-0002).
- Never commit secrets, tokens, personal data, or local configuration.

## Release and Packaging

Planned for M3 (festival-ready):

- Version stamping for the Go server and the Godot export.
- A build script that produces one festival folder: server binary, game export,
  config example, launcher, and a logs directory.
- Checksums for the exported artifacts.
- A launcher smoke test: start, health check, stop, restart.
- An APK build and install checklist for the four tablets.

## Deliberately Not Planned for MVP

| Item | Reason |
|------|--------|
| Coverage threshold as a merge gate | Would force low-value tests in a small team |
| Docker/containers | No service fleet; the laptop runs two local processes |
| Paid cloud services | Free-tier GitHub Actions and Pages are enough; no paid cloud dependency (D-22) |
| Code-signing infrastructure | Manual APK install on four team-owned tablets |
| MDM / full kiosk provisioning | API 19 has no screen pinning; the supervised stand is accepted (ADR-0002) |
| Binary WebSocket protocol | JSON is enough for four players; revisit only if D-23 measurements fail |
| Auto-deploy of game or server releases | Manual festival packaging with a checklist is safer |

## Adding a New Tool

Before adding anything to the repository:

1. Name the trigger (component scaffold, failed measurement, repeated manual
   work).
2. Name the owner and where the tool runs (local hook, CI, manual before event).
3. Check the free tier and platform support (API 19, Linux/Windows).
4. If it changes the stack or the merge gate, add a dated decision/ADR first.
5. Update this file and `06-development/testing.md` in the same change.
