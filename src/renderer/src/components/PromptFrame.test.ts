import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PromptFrame } from './PromptFrame';

function button(promptSuffix: string, disabled = false) {
  const html = renderToStaticMarkup(
    createElement(PromptFrame, {
      value: { promptPrefix: '', promptSuffix },
      change: () => {},
      disabled,
      profile: false,
    }),
  );
  return html.match(/<button[^>]*>/)?.[0] ?? '';
}

describe('İstem çerçevesi', () => {
  it('satır zaten varken düğme odakta kalabilmesi için devre dışı bırakılmaz', () => {
    const added = button('Do not change unrelated files.\nPlease answer in Turkish.');
    expect(added).not.toMatch(/\sdisabled=/);
    expect(added).toContain('aria-disabled="true"');
    const empty = button('');
    expect(empty).not.toMatch(/\sdisabled=/);
    expect(empty).toContain('aria-disabled="false"');
    expect(button('', true)).toMatch(/\sdisabled=/);
  });
});
