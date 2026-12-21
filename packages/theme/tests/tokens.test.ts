import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrast } from './contrast';

const css = readFileSync(new URL('../tokens.css', import.meta.url), 'utf8');

/** The custom properties a rule sets, by its exact selector. */
function rule(selector: string): Record<string, string> {
  const start = css.indexOf(`\n${selector} {`);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value]));
}

function resolve(vars: Record<string, string>, name: string): string {
  const value = vars[name];
  const reference = value && /^var\((--[\w-]+)\)$/.exec(value);
  return reference ? resolve(vars, reference[1]!) : (value ?? '');
}

const SURFACES = [':root, .surface-white', '.surface-cobalt'];
const KINDS = ['', '.btn-primary', '.btn-go', '.btn-light', '.btn-danger', '.btn-text'];

describe.each(SURFACES)('buttons on %s', (surface) => {
  it.each(KINDS)('%s keeps its label readable and changes its fill when hovered and pressed', (kind) => {
    const vars = { ...rule(':root'), ...rule(surface), ...rule('.btn'), ...(kind ? rule(kind) : {}) };
    const fills = ['--btn-bg', '--btn-bg-hover', '--btn-bg-press'].map((name) => resolve(vars, name));
    expect(new Set(fills).size).toBe(3);
    for (const state of ['hover', 'press']) {
      expect(contrast(resolve(vars, `--btn-bg-${state}`), resolve(vars, `--btn-ink-${state}`)), state).toBeGreaterThanOrEqual(4.5);
    }
  });
});
