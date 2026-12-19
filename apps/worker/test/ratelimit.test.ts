import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { ORIGIN } from './helpers';

/** Cloudflare sets CF-Connecting-IP at the edge; tests set it by hand. */
function fromIp(ip: string, path: string): Promise<Response> {
  return SELF.fetch(`${ORIGIN}${path}`, { headers: { 'CF-Connecting-IP': ip }, redirect: 'manual' });
}

describe('per-IP limit on sign-in and session routes', () => {
  it('answers 429 after 60 requests a minute from one address', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 61; i++) {
      statuses.push((await fromIp('203.0.113.1', '/api/me')).status);
    }
    expect(statuses.slice(0, 60).every((status) => status === 401)).toBe(true);
    expect(statuses[60]).toBe(429);
    // The limit is shared by every limited route and is per address.
    expect((await fromIp('203.0.113.1', '/invite/unknown-token-0123456789')).status).toBe(429);
    expect((await fromIp('203.0.113.1', '/auth/github/start')).status).toBe(429);
    expect((await fromIp('203.0.113.2', '/api/me')).status).toBe(401);
  });

  it('does not limit player sockets or static assets', async () => {
    for (let i = 0; i < 61; i++) {
      await fromIp('203.0.113.3', '/api/me');
    }
    // The host page at / is a static asset; it exists only after `npm run build`.
    expect((await fromIp('203.0.113.3', '/')).status).not.toBe(429);
    expect((await fromIp('203.0.113.3', '/ws/play/AAAAA')).status).toBe(426);
  });
});
