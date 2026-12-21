import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type SystemCapabilities, type UiLanguage } from '../../../shared/types';
import { SetupCard } from './SetupCard';
import { Language } from './Ui';

const render = (language: UiLanguage) =>
  renderToStaticMarkup(
    createElement(
      Language.Provider,
      { value: language },
      createElement(SetupCard, {
        issues: ['hotkey'],
        caps: { platform: 'linux', hotkeyBackend: 'unavailable' } as SystemCapabilities,
        settings: DEFAULT_SETTINGS,
        open: () => {},
        refresh: async () => {},
      }),
    ),
  );

describe('Kurulum kartı', () => {
  it('kısayol yokken Stüdyo sekmesini adıyla anar', () => {
    expect(render('tr')).toContain(
      'Genel kısayol kullanılamıyor. Karalamada düğmeyle dikte edebilirsiniz.',
    );
    expect(render('en')).toContain(
      'Global shortcut unavailable. You can still dictate in Scratchpad with the button.',
    );
  });
});
