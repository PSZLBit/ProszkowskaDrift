import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { controllerPageUrl } from '../src/index';
import { ORIGIN, expectShellHeaders } from './helpers';

describe('controller page', () => {
  it('maps every join link to the controller build', () => {
    expect(controllerPageUrl(`${ORIGIN}/j/K7M2Q`)).toBe(`${ORIGIN}/play/`);
    expect(controllerPageUrl(`${ORIGIN}/j/k7m2q/?x=1`)).toBe(`${ORIGIN}/play/`);
  });

  it('only answers GET and HEAD', async () => {
    expect((await SELF.fetch(`${ORIGIN}/j/K7M2Q`, { method: 'POST' })).status).toBe(405);
  });

  it('serves the built controller with a revalidated HTML', async (context) => {
    // The bundle exists only after `npm run build`; the route itself is covered above.
    if ((await SELF.fetch(`${ORIGIN}/play/`)).status !== 200) {
      context.skip();
    }
    const response = await SELF.fetch(`${ORIGIN}/j/K7M2Q`);
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-cache');
    expectShellHeaders(response);
    const html = await response.text();
    expect(html).toContain('<div id="app">');
    expect(html).toMatch(/\/play\/assets\/index-[\w-]+\.js/);
  });
});
