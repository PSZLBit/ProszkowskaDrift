import { createSession, deleteAccount, deleteSession, getAccount, isInvitationValid, signIn, SESSION_TTL_MS } from './accounts';
import { randomToken } from './crypto';
import { authorizeUrl, exchangeCode, fetchIdentity, pkceChallenge, revokeToken, type Fetcher } from './github';
import { error, isSameOrigin, json } from './http';
import { page } from './pages';
import { getSession, readCookie, SESSION_COOKIE } from './session';

/**
 * Gamemaster sign-in routes (D-54, D-58): invitation links, GitHub OAuth start
 * and callback, and `GET /api/me`.
 */
export const OAUTH_COOKIE = '__Host-pd_oauth';
const OAUTH_TTL_S = 600;
const TOKEN = /^[A-Za-z0-9_-]{16,128}$/;
/** Where a signed-in gamemaster lands; the host app (H5) moves this to its page. */
const AFTER_SIGN_IN = '/';

type OAuthState = { state: string; verifier: string; invite: string | undefined };

export function cookie(name: string, value: string, maxAgeSeconds: number): string {
  return `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

export function clearCookie(name: string): string {
  return cookie(name, '', 0);
}

function parseOAuthCookie(request: Request): OAuthState | undefined {
  const [state, verifier, invite, extra] = (readCookie(request, OAUTH_COOKIE) ?? '').split('.');
  if (extra !== undefined || !state || !verifier || !TOKEN.test(state) || !TOKEN.test(verifier)) {
    return undefined;
  }
  if (invite && !TOKEN.test(invite)) {
    return undefined;
  }
  return { state, verifier, invite: invite || undefined };
}

function redirectUri(request: Request): string {
  return `${new URL(request.url).origin}/auth/github/callback`;
}

/** `GET /auth/github/start`: redirect to GitHub with state and PKCE in a short-lived cookie. */
export async function startSignIn(request: Request, env: Env, invite?: string): Promise<Response> {
  const state = randomToken();
  const verifier = randomToken();
  const location = authorizeUrl({
    clientId: env.GITHUB_CLIENT_ID,
    redirectUri: redirectUri(request),
    state,
    challenge: await pkceChallenge(verifier),
  });
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' });
  headers.append('Set-Cookie', cookie(OAUTH_COOKIE, `${state}.${verifier}.${invite ?? ''}`, OAUTH_TTL_S));
  return new Response(null, { status: 302, headers });
}

/** `GET /invite/<token>`: a usable invitation starts sign-in; anything else gets a 410 page. */
export async function invitation(request: Request, env: Env, token: string, now = Date.now()): Promise<Response> {
  if (!TOKEN.test(token) || !(await isInvitationValid(env.DB, token, now))) {
    return page('Invitation not valid', 'This invitation link is invalid, expired, or already used. Ask an administrator for a new one.', 410);
  }
  return startSignIn(request, env, token);
}

/** `GET /auth/github/callback`. `fetcher` is injectable for tests. */
export async function githubCallback(request: Request, env: Env, fetcher: Fetcher = fetch, now = Date.now()): Promise<Response> {
  const clear = { 'Set-Cookie': clearCookie(OAUTH_COOKIE) };
  const url = new URL(request.url);
  const saved = parseOAuthCookie(request);
  const code = url.searchParams.get('code');
  if (!saved || url.searchParams.get('state') !== saved.state || !code) {
    return page('Sign-in failed', 'The sign-in request was not valid or has expired. Please try again.', 400, clear);
  }
  const token = await exchangeCode(
    {
      clientId: env.GITHUB_CLIENT_ID,
      clientSecret: env.GITHUB_CLIENT_SECRET,
      code,
      redirectUri: redirectUri(request),
      verifier: saved.verifier,
    },
    fetcher,
  );
  const identity = token ? await fetchIdentity(token, fetcher) : ({ ok: false, reason: 'provider_error' } as const);
  if (token) {
    // The token is not needed after this; a failed revocation does not block sign-in.
    await revokeToken({ clientId: env.GITHUB_CLIENT_ID, clientSecret: env.GITHUB_CLIENT_SECRET, token }, fetcher);
  }
  if (!identity.ok) {
    return identity.reason === 'email_unverified'
      ? page('Sign-in failed', 'Your GitHub account needs a verified primary e-mail address.', 403, clear)
      : page('Sign-in failed', 'GitHub could not be reached. Please try again.', 502, clear);
  }
  const result = await signIn(env.DB, { providerUserId: identity.id, email: identity.email, inviteToken: saved.invite, now });
  if (!result.ok) {
    return page(
      'No gamemaster account',
      'This GitHub account has no gamemaster account. Ask an administrator for an invitation link.',
      403,
      clear,
    );
  }
  // A new sign-in replaces this browser's session; end the old one so it cannot be reused.
  const previous = readCookie(request, SESSION_COOKIE);
  if (previous && previous.length <= 128) {
    await deleteSession(env.DB, previous);
  }
  const sessionId = await createSession(env.DB, result.accountId, now);
  const headers = new Headers({ Location: AFTER_SIGN_IN, 'Cache-Control': 'no-store' });
  headers.append('Set-Cookie', clearCookie(OAUTH_COOKIE));
  headers.append('Set-Cookie', cookie(SESSION_COOKIE, sessionId, SESSION_TTL_MS / 1000));
  return new Response(null, { status: 302, headers });
}

/** `GET /api/me`: the signed-in gamemaster, for the host page sign-in gate (H5). */
export async function me(request: Request, env: Env): Promise<Response> {
  const session = await getSession(request, env.DB, Date.now());
  const account = session ? await getAccount(env.DB, session.accountId) : undefined;
  return account ? json(account) : error('auth_required', 401);
}

function signedOut(): Response {
  return new Response(null, { status: 204, headers: { 'Set-Cookie': clearCookie(SESSION_COOKIE), 'Cache-Control': 'no-store' } });
}

/** `POST /auth/logout`: ends this session. */
export async function logout(request: Request, env: Env): Promise<Response> {
  if (!isSameOrigin(request)) {
    return error('forbidden', 403);
  }
  const id = readCookie(request, SESSION_COOKIE);
  if (id && id.length <= 128) {
    await deleteSession(env.DB, id);
  }
  return signedOut();
}

/** `DELETE /api/account`: a gamemaster deletes their own account and every session (D-54). */
export async function deleteOwnAccount(request: Request, env: Env): Promise<Response> {
  if (!isSameOrigin(request)) {
    return error('forbidden', 403);
  }
  const session = await getSession(request, env.DB, Date.now());
  if (!session) {
    return error('auth_required', 401);
  }
  await deleteAccount(env.DB, session.accountId);
  return signedOut();
}
