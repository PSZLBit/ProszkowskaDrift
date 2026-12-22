# Gamemaster Accounts Runbook

Status: Decided
Last updated: 2026-12-22

How to operate invite-only gamemaster accounts on the hosted platform (D-54,
D-58). Players never have accounts. The code is in `apps/worker`
(`src/auth.ts`, `src/accounts.ts`, `src/github.ts`, `scripts/`).

## How Sign-In Works

1. An administrator issues a single-use invitation link (expires in 7 days by
   default, at most 30).
2. The gamemaster opens `/invite/<token>` and signs in with GitHub (OAuth with
   PKCE, scope `user:email`). The Worker reads only the numeric GitHub user id
   and the primary verified e-mail address, then revokes the GitHub access
   token (best effort; a failed revocation does not block sign-in).
3. The first sign-in with a valid invitation creates the account and uses up
   the invitation. Later sign-ins use `/auth/github/start` and need no
   invitation. A GitHub user without an account gets a "no gamemaster account"
   page. An invitation opened by someone who already has an account is used
   up too, so a forwarded link cannot create a second account.
4. The Worker sets the session cookie `__Host-pd_session` (HttpOnly, Secure,
   SameSite=Lax, 30 days). D1 stores only the SHA-256 hash of the session id.
   Signing in again ends the session the browser had before.
5. Sign-in lands on the host page at `/` (D-61). Signed out, it shows only
   "Sign in with GitHub". Signed in, it shows the e-mail, **Sign out**, and
   **Delete account…**, which asks for confirmation and then deletes the
   account (`DELETE /api/account`) and its sessions. Signing out or deleting
   the account leaves the current room, which then ends after the host grace
   (60 s) or, with nobody connected, the empty-room expiry (5 min).

## Limits and Known Gaps (D-59)

- Requests to `/auth/*`, `/invite/*`, `/api/*`, and `/ws/host/*` are limited to
  60 per minute per client IP (`AUTH_LIMIT` in `wrangler.jsonc`); the answer
  over the limit is `429`. This caps D1 reads and GitHub calls that anonymous
  clients can cause. Players' sockets and static pages are not limited.
- Logout and account deletion do not close a host WebSocket that is already
  open. The session is checked when the socket opens; the room itself is
  protected by its host token. The host page closes its socket when the
  gamemaster signs out or deletes the account.
- Workers observability can log request URLs, which include invitation tokens.
  The tokens are single-use and expire, so treat logs as confidential but no
  extra step is needed.
- Safari does not keep `Secure` cookies on `http://localhost`; use Chrome or
  Firefox for local sign-in.

## OAuth Apps (PSZLBit Organization)

GitHub allows one callback URL per OAuth app, so there are two apps, both owned
by the PSZLBit GitHub organization (Settings → Developer settings → OAuth Apps):

| App | Homepage URL | Authorization callback URL |
|-----|--------------|----------------------------|
| Production | `https://proszkowskadrift.<account>.workers.dev` | `https://proszkowskadrift.<account>.workers.dev/auth/github/callback` |
| Development | `http://localhost:8787` | `http://localhost:8787/auth/github/callback` |

Device flow stays off. If a custom domain is added later, change the production
callback URL to it.

## Secrets

Never commit OAuth secrets. `wrangler.jsonc` holds no secrets.

- Production (from `apps/worker`):
  `npx wrangler secret put GITHUB_CLIENT_ID` and
  `npx wrangler secret put GITHUB_CLIENT_SECRET`.
- Local development: copy `apps/worker/.dev.vars.example` to
  `apps/worker/.dev.vars` (gitignored) and fill in the development app's
  values.

## Database

Apply the migrations once per database, and again whenever a new file appears
in `apps/worker/migrations`:

```powershell
npx -w @pd/worker wrangler d1 migrations apply proszkowskadrift-accounts --remote
```

Use `--local` instead of `--remote` for the `wrangler dev` database.

## Deploy (Workers Builds, D-53, D-64)

Workers Builds builds and deploys `main`; it does not wait for GitHub Actions,
so check that the `Platform` job is green before merging; the ruleset on `main`
does not enforce it yet ([`tooling-plan.md`](tooling-plan.md#ci-quality-gates)). Settings in
the Cloudflare dashboard (Workers → `proszkowskadrift` → Settings → Build):

| Setting | Value |
|---------|-------|
| Production branch | `main` |
| Root directory | `/apps/worker/` |
| Build command | `cd ../.. && npm ci && npm run build` |
| Deploy command | `npx wrangler deploy` |
| Enable Preview Builds | off (version URLs would use the production D1 database and Durable Objects) |

If the first build cannot install the npm workspaces from that root directory,
set the root directory to `/` and the deploy command to
`npx wrangler deploy -c apps/worker/wrangler.jsonc`, and record the change in
the decision log. Before the first deploy: create the production OAuth app,
put both secrets (Secrets), and apply the migrations remotely (Database). After
it, run M-H7-DEPLOY in `testing.md`.

Check a deploy locally without uploading anything:

```powershell
npm run build; npx -w @pd/worker wrangler deploy --dry-run
```

## Issue an Invitation

```powershell
npm run invite -w @pd/worker -- --origin https://proszkowskadrift.<account>.workers.dev
```

Options: `--days <1-30>` (default 7), `--local` for the development database
(with `--origin http://localhost:8787`). The link is printed once; only its
hash is stored. Send it to the gamemaster over a private channel.

## Delete an Account

A signed-in gamemaster can delete their own account (`DELETE /api/account`).
For a deletion request sent another way:

```powershell
npm run account:delete -w @pd/worker -- --email <address>
```

This removes the account row and all its sessions. An invitation it redeemed
keeps its row with no account id. An empty result means no account had that
e-mail.

## Stored Data

D1 holds only `accounts` (GitHub user id, e-mail, creation and last sign-in
time), `invitations` (token hash, dates, redeeming account), and `sessions`
(session id hash, account, dates). No names, photos, room, or score data. The
schema's `provider` column still allows `google`, which is unused (D-58).
