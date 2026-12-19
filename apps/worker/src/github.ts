/**
 * GitHub OAuth for gamemaster sign-in (D-54, D-58). Authorization code flow
 * with PKCE. Only the numeric user id and the primary verified e-mail are
 * read; the access token is used for those two requests and then revoked.
 * `fetcher` is injectable so tests use a fake GitHub.
 */
export type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

const AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
const TOKEN_URL = 'https://github.com/login/oauth/access_token';
const API = 'https://api.github.com';
const USER_AGENT = 'proszkowskadrift-worker';

export type Identity = { ok: true; id: string; email: string } | { ok: false; reason: 'email_unverified' | 'provider_error' };

/** S256 code challenge: base64url(SHA-256(verifier)) without padding. */
export async function pkceChallenge(verifier: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  let binary = '';
  for (const byte of digest) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export function authorizeUrl(params: { clientId: string; redirectUri: string; state: string; challenge: string }): string {
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    scope: 'user:email',
    state: params.state,
    code_challenge: params.challenge,
    code_challenge_method: 'S256',
    allow_signup: 'false',
  }).toString();
  return url.href;
}

/** Exchanges the authorization code; returns the access token or undefined. */
export async function exchangeCode(
  params: { clientId: string; clientSecret: string; code: string; redirectUri: string; verifier: string },
  fetcher: Fetcher = fetch,
): Promise<string | undefined> {
  try {
    const response = await fetcher(TOKEN_URL, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': USER_AGENT },
      body: new URLSearchParams({
        client_id: params.clientId,
        client_secret: params.clientSecret,
        code: params.code,
        redirect_uri: params.redirectUri,
        code_verifier: params.verifier,
      }).toString(),
    });
    if (!response.ok) {
      return undefined;
    }
    const body = (await response.json()) as { access_token?: unknown };
    return typeof body.access_token === 'string' && body.access_token !== '' ? body.access_token : undefined;
  } catch {
    return undefined;
  }
}

async function getJson(path: string, token: string, fetcher: Fetcher): Promise<unknown> {
  const response = await fetcher(`${API}${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'User-Agent': USER_AGENT,
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });
  if (!response.ok) {
    throw new Error(`GitHub ${path}: ${response.status}`);
  }
  return response.json();
}

export async function fetchIdentity(token: string, fetcher: Fetcher = fetch): Promise<Identity> {
  try {
    const user = (await getJson('/user', token, fetcher)) as { id?: unknown };
    if (typeof user.id !== 'number' || !Number.isSafeInteger(user.id)) {
      return { ok: false, reason: 'provider_error' };
    }
    const emails = await getJson('/user/emails', token, fetcher);
    const primary = Array.isArray(emails)
      ? (emails as Array<{ email?: unknown; primary?: unknown; verified?: unknown }>).find(
          (entry) => entry.primary === true && entry.verified === true && typeof entry.email === 'string',
        )
      : undefined;
    if (!primary) {
      return { ok: false, reason: 'email_unverified' };
    }
    return { ok: true, id: String(user.id), email: primary.email as string };
  } catch {
    return { ok: false, reason: 'provider_error' };
  }
}

/**
 * Revokes the access token once the identity is read, so no usable token is
 * left behind at GitHub (D-58). Best effort: returns false on any failure.
 */
export async function revokeToken(
  params: { clientId: string; clientSecret: string; token: string },
  fetcher: Fetcher = fetch,
): Promise<boolean> {
  try {
    const response = await fetcher(`${API}/applications/${encodeURIComponent(params.clientId)}/token`, {
      method: 'DELETE',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Basic ${btoa(`${params.clientId}:${params.clientSecret}`)}`,
        'Content-Type': 'application/json',
        'User-Agent': USER_AGENT,
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({ access_token: params.token }),
    });
    return response.status === 204;
  } catch {
    return false;
  }
}
