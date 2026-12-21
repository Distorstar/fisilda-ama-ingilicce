import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ANSWER_IN_TURKISH } from '../../../shared/frame';
import type { UiLanguage } from '../../../shared/types';
import { PromptFrame } from './PromptFrame';
import { Language } from './Ui';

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

  it('düğme eklediği satırı olduğu gibi gösterir', () => {
    for (const language of ['tr', 'en'] as UiLanguage[]) {
      const html = renderToStaticMarkup(
        createElement(
          Language.Provider,
          { value: language },
          createElement(PromptFrame, {
            value: { promptPrefix: '', promptSuffix: '' },
            change: () => {},
            disabled: false,
            profile: false,
          }),
        ),
      );
      expect(html.match(/<button[^>]*>([^<]*)<\/button>/)?.[1]).toContain(`“${ANSWER_IN_TURKISH}”`);
    }
  });
});
