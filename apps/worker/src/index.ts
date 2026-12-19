import { generateRoomCode, isRoomCode } from '@pd/protocol';
import { deleteOwnAccount, githubCallback, invitation, logout, me, startSignIn } from './auth';
import { resolveGame } from './catalog';
import { randomInt, randomToken, sha256Hex } from './crypto';
import { error, isSameOrigin, json } from './http';
import { ROLE_HEADER } from './roomObject';
import { getSession } from './session';

export { RoomObject } from './roomObject';

const SOCKET_PATH = /^\/ws\/(host|play)\/([^/]+)$/;
const INVITE_PATH = /^\/invite\/([^/]+)$/;
/** The QR code target; the controller page reads the code itself (D-60). */
const JOIN_PATH = /^\/j\/[^/]*\/?$/;
/** Routes that read D1 or call GitHub before any account is known; limited per client IP. */
const IP_LIMITED_PATH = /^\/(?:auth|invite|api|ws\/host)\//;
const MAX_CODE_ATTEMPTS = 5;
/** Keep new rooms near the team (ADR-0006). */
const LOCATION_HINT = 'eeur';

/**
 * The front ends live in Static Assets: the controller under `/play/` (D-60),
 * served for every `/j/<code>`, and the host page under `/host/` (D-61),
 * served for `/`. Their HTML is revalidated on every visit so a new deploy
 * reaches browsers at once; the hashed assets stay immutable.
 */
export function controllerPageUrl(requestUrl: string): string {
  return new URL('/play/', requestUrl).href;
}

export function hostPageUrl(requestUrl: string): string {
  return new URL('/host/', requestUrl).href;
}

/**
 * Browser hardening for the shell pages (D-64): no framing (the host page's
 * kick and end buttons), no plugin or base-URL tricks, no MIME sniffing, and
 * no room code or invitation in the referrer of other sites. The same set is
 * in `public/_headers` for the direct `/host/` and `/play/` asset paths.
 */
export const SHELL_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': "frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
};

async function shellPage(request: Request, env: Env, pageUrl: string): Promise<Response> {
  const asset = await env.ASSETS.fetch(new Request(pageUrl, { method: request.method }));
  const response = new Response(asset.body, asset);
  response.headers.set('Cache-Control', 'no-cache');
  for (const [name, value] of Object.entries(SHELL_HEADERS)) {
    response.headers.set(name, value);
  }
  return response;
}

/**
 * `POST /api/rooms` `{gameId}` → `{code, hostToken}`. Gamemasters only (D-54),
 * rate-limited per account. `randomIndex` is injectable for tests.
 */
export async function createRoom(
  request: Request,
  env: Env,
  randomIndex: (max: number) => number = randomInt,
): Promise<Response> {
  if (!isSameOrigin(request)) {
    return error('forbidden', 403);
  }
  const session = await getSession(request, env.DB, Date.now());
  if (!session) {
    return error('auth_required', 401);
  }
  const { success } = await env.ROOM_CREATE_LIMIT.limit({ key: session.accountId });
  if (!success) {
    return error('rate_limited', 429);
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return error('invalid_input', 400);
  }
  const gameId = typeof body === 'object' && body !== null ? (body as Record<string, unknown>)['gameId'] : undefined;
  if (typeof gameId !== 'string') {
    return error('invalid_input', 400);
  }
  const game = resolveGame(gameId);
  if (!game) {
    return error('game_not_found', 404);
  }

  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
    const code = generateRoomCode(randomIndex);
    const stub = env.ROOMS.get(env.ROOMS.idFromName(code), { locationHint: LOCATION_HINT });
    const hostToken = randomToken();
    if (await stub.init({ code, game, hostTokenHash: await sha256Hex(hostToken) })) {
      return json({ code, hostToken }, 201);
    }
  }
  return error('internal_error', 503);
}

/** `/ws/host/<code>` (gamemaster session required) and `/ws/play/<code>`. */
async function forwardSocket(request: Request, env: Env, kind: string, code: string): Promise<Response> {
  if (request.headers.get('Upgrade') !== 'websocket') {
    return error('upgrade_required', 426);
  }
  if (!isRoomCode(code)) {
    return error('room_not_found', 404);
  }
  if (kind === 'host' && !isSameOrigin(request)) {
    return error('forbidden', 403);
  }
  if (kind === 'host' && !(await getSession(request, env.DB, Date.now()))) {
    return error('auth_required', 401);
  }
  const headers = new Headers(request.headers);
  headers.set(ROLE_HEADER, kind === 'host' ? 'host' : 'controller');
  const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
  return stub.fetch(new Request(request.url, { headers }));
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (IP_LIMITED_PATH.test(url.pathname)) {
      // Cloudflare always sets this header at the edge; only local tools may lack it.
      const ip = request.headers.get('CF-Connecting-IP');
      if (ip && !(await env.AUTH_LIMIT.limit({ key: ip })).success) {
        return error('rate_limited', 429);
      }
    }
    const get = request.method === 'GET' || request.method === 'HEAD';
    // Sign-in routes set cookies and talk to GitHub, so they answer GET only, never HEAD.
    const getOnly = request.method === 'GET';
    if (url.pathname === '/auth/github/start') {
      return getOnly ? startSignIn(request, env) : error('method_not_allowed', 405);
    }
    if (url.pathname === '/auth/github/callback') {
      return getOnly ? githubCallback(request, env) : error('method_not_allowed', 405);
    }
    if (url.pathname === '/auth/logout') {
      return request.method === 'POST' ? logout(request, env) : error('method_not_allowed', 405);
    }
    if (url.pathname === '/api/account') {
      return request.method === 'DELETE' ? deleteOwnAccount(request, env) : error('method_not_allowed', 405);
    }
    if (url.pathname === '/api/me') {
      return get ? me(request, env) : error('method_not_allowed', 405);
    }
    const invite = INVITE_PATH.exec(url.pathname);
    if (invite) {
      return getOnly ? invitation(request, env, invite[1] ?? '') : error('method_not_allowed', 405);
    }
    if (url.pathname === '/api/rooms') {
      return request.method === 'POST' ? createRoom(request, env) : error('method_not_allowed', 405);
    }
    if (url.pathname === '/') {
      return get ? shellPage(request, env, hostPageUrl(request.url)) : error('method_not_allowed', 405);
    }
    if (JOIN_PATH.test(url.pathname)) {
      return get ? shellPage(request, env, controllerPageUrl(request.url)) : error('method_not_allowed', 405);
    }
    const socket = SOCKET_PATH.exec(url.pathname);
    if (socket) {
      return forwardSocket(request, env, socket[1] ?? '', socket[2] ?? '');
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
