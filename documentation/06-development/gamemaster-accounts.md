# Gamemaster Accounts Runbook

Status: Decided
Last updated: 2026-12-19

How to operate invite-only gamemaster accounts on the hosted platform (D-54,
D-58). Players never have accounts. The code is in `apps/worker`
(`src/auth.ts`, `src/accounts.ts`, `src/github.ts`, `scripts/`).

## How Sign-In Works

1. An administrator issues a single-use invitation link (expires in 7 days by
   default, at most 30).
2. The gamemaster opens `/invite/<token>` and signs in with GitHub (OAuth with
   PKCE, scope `user:email`). The Worker reads only the numeric GitHub user id
   and the primary verified e-mail address; the GitHub access token is dropped
   at once.
3. The first sign-in with a valid invitation creates the account and uses up
   the invitation. Later sign-ins use `/auth/github/start` and need no
   invitation. A GitHub user without an account gets a "no gamemaster account"
   page.
4. The Worker sets the session cookie `__Host-pd_session` (HttpOnly, Secure,
   SameSite=Lax, 30 days). D1 stores only the SHA-256 hash of the session id.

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
