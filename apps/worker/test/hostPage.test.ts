import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { hostPageUrl } from '../src/index';
import { ORIGIN, expectShellHeaders } from './helpers';

describe('host page', () => {
  it('maps the site root to the host build', () => {
    expect(hostPageUrl(`${ORIGIN}/`)).toBe(`${ORIGIN}/host/`);
    expect(hostPageUrl(`${ORIGIN}/?from=github`)).toBe(`${ORIGIN}/host/`);
  });

  it('only answers GET and HEAD', async () => {
    expect((await SELF.fetch(`${ORIGIN}/`, { method: 'POST' })).status).toBe(405);
  });

  it('serves the built host page with a revalidated HTML', async (context) => {
    // The bundle exists only after `npm run build`; the route itself is covered above.
    if ((await SELF.fetch(`${ORIGIN}/host/`)).status !== 200) {
      context.skip();
    }
    const response = await SELF.fetch(`${ORIGIN}/`);
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-cache');
    expectShellHeaders(response);
    const html = await response.text();
    expect(html).toContain('<div id="app">');
    expect(html).toMatch(/\/host\/assets\/index-[\w-]+\.js/);
  });
});
