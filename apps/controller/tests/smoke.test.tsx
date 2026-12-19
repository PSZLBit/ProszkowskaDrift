import { render } from 'preact';
import { expect, it } from 'vitest';

it('renders Preact into happy-dom', () => {
  const root = document.createElement('div');
  render(<p>hello</p>, root);
  expect(root.innerHTML).toBe('<p>hello</p>');
});
