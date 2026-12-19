import { SELF } from 'cloudflare:test';
import { expect, it } from 'vitest';

it('serves the placeholder page', async () => {
  const response = await SELF.fetch('https://example.com/');
  expect(response.status).toBe(200);
  expect(await response.text()).toContain('Proszkowska Drift');
});
