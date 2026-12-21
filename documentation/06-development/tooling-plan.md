# Tooling and Quality Gate Plan

Status: Implemented
Last updated: 2026-12-21

Developer tooling for the project. A tool enters the repository only with a
**trigger**, an **owner**, and — if it changes the stack or the merge gate — a
**decision entry** (D-22, D-27, D-28, D-30).

## Available Now

| Tool | Purpose | Notes |
|------|---------|-------|
| `.editorconfig` | Consistent indentation and line endings across editors | Two-space indentation, LF |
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

| Component | Tool | Notes |
|-----------|------|-------|
| TypeScript | `tsc --noEmit` in every workspace (`npm run typecheck`) | Strict settings in `tsconfig.base.json`; no separate linter or formatter yet. Add one only when drift becomes a real problem |
| Markdown | `markdownlint` + link checker | When the docs volume grows; optional and not a merge blocker |
| YAML/JSON | Editor/schema validation | `wrangler types` and the manifest validators cover the config files that matter |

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
- Preferred order: a small shell or Node script run by CI, or `commitlint` if the
  team accepts a dev-only Node tool. Prefer the script; do not add Node to the
  product.
- Trigger: first CI workflow (M1). Until then, review the convention manually.
- Validate messages on pull requests. Do not block GitHub-generated merge
  commits or the initial docs commits if they predate the rule.

## CI Quality Gates

Two workflows run on GitHub Actions, free tier only:

1. **Platform** (`.github/workflows/platform.yml`, since H1, D-55): when the
   root workspace files, `packages/**`, `apps/**`, `games/**`, or `e2e/**`
   change, it runs `npm ci`, `npm run typecheck` (`tsc --noEmit` in every
   workspace; `apps/worker` first runs `wrangler types`), `npm run build`, and
   `npm test` (Vitest projects over `packages/*`, `apps/*`, and `games/*`), then
   installs Chromium and runs `npm run test:e2e`, uploading the report on
   failure. Node 24 (LTS).
2. **Docs** (`.github/workflows/docs.yml`): `mkdocs build --strict` when
   documentation, the MkDocs config, or its requirements change; it deploys
   `main` to GitHub Pages.

Pins (root `package.json` and workspace `package.json` files):

- Root: TypeScript 5.9.3, Vitest 5.1.2, Playwright 1.66.0, `@types/node` 24.19.5.
- `apps/worker` (H3, D-57): Wrangler 4.176.0 and `@cloudflare/vitest-plugin`
  1.13.0, which runs the Worker tests inside workerd on the same Vitest 5.1.2
  (the older `@cloudflare/vitest-pool-workers` is deprecated and needed
  Vitest 4). The generated `worker-configuration.d.ts` is not committed. The
  admin scripts in `apps/worker/scripts` (D-58) run on Node 24 type stripping
  and are typechecked with `tsconfig.scripts.json`. Local OAuth secrets live in
  the gitignored `apps/worker/.dev.vars`.
- `apps/controller` (H4, D-60) and `apps/host` (H5, D-61): Preact 11.3.0, Vite
  8.4.4 (the version Vitest already uses), and happy-dom 21.0.4 for their tests.
  JSX uses Vite's built-in transform, so there is no `@preact/preset-vite` or
  Babel. `apps/host` adds `qrcode-generator` 2.0.4 (fixed by ADR-0006).
- `games/proszkowska-drift` (D-63): Phaser 3.90.0, built with the host's Vite.
  The host build emits each game's screen module as its own lazy chunk; the
  warning limit is 1.5 MB for the Phaser chunk.

`npm run build` at the root builds every workspace that has a `build` script:
the controller goes to the gitignored `apps/worker/public/play/` and the host to
`apps/worker/public/host/`. `apps/worker/public/.assetsignore` is tracked so the
assets folder exists before a build (D-62). The Platform job runs the build
before the tests, and Cloudflare Workers Builds uses it as its build command
(D-64).

Required checks for `main` are the Platform and Docs jobs. Branch protection is
a repository-settings task and is not configured yet. Pending overall:
commit-message validation, as a small script run by CI, not a Node tool chain.

No containers, cloud runners, or paid services. If a check cannot run, the PR
must say so (Definition of Done in `workflow.md`).

## Coverage

- No percentage threshold at MVP. Coverage is a diagnostic, not a gate.
- If a threshold is added later, apply it only to pure-logic packages (scoring,
  task assignment, session/slots, validation, protocol) and keep it low enough
  to avoid test theater.
- Prefer covering the decisions and edge cases listed in `testing.md`.

## Dependency and Security Checks

- Dependabot security updates (a repository setting; there is no `dependabot.yml`).
- `npm audit` findings are reviewed when Dependabot reports them.
- Never commit secrets, tokens, personal data, or local configuration; Worker
  secrets are set with `wrangler secret put` and local ones live in `.dev.vars`.

## Release and Packaging

Deployment is by Cloudflare Workers Builds from `main` (D-53, D-64): root
`/apps/worker/`, build `cd ../.. && npm ci && npm run build`, deploy
`npx wrangler deploy`, preview builds off. There is no release artifact to
package. The runbook for secrets, the D1 migration, and invitations is
[`gamemaster-accounts.md`](gamemaster-accounts.md).

## Deliberately Not Planned for MVP

| Item | Reason |
|------|--------|
| Coverage threshold as a merge gate | Would force low-value tests in a small team |
| Docker/containers | No service fleet; Workers Builds and `wrangler dev` cover it |
| Paid cloud services | Free plans are enough; Workers Paid is the documented fallback (D-64) |
| Binary WebSocket protocol | JSON is enough for four players; revisit only if D-23 measurements fail |
| Deploy tokens in GitHub | Workers Builds deploys without a Cloudflare token in GitHub (D-53) |

## Adding a New Tool

Before adding anything to the repository:

1. Name the trigger (component scaffold, failed measurement, repeated manual
   work).
2. Name the owner and where the tool runs (local hook, CI, manual before event).
3. Check the free tier and platform support (current mobile browsers, Linux and
   Windows).
4. If it changes the stack or the merge gate, add a dated decision/ADR first.
5. Update this file and `06-development/testing.md` in the same change.
