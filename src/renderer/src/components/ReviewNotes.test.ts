import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ReviewNote, UiLanguage } from '../../../shared/types';
import { ReviewFlag, ReviewNotes } from './ReviewNotes';
import { Language } from './Ui';

const render = (language: UiLanguage, element: ReactElement) =>
  renderToStaticMarkup(createElement(Language.Provider, { value: language }, element));

const notes: ReviewNote[] = [
  { reason: 'number', source: 'Üç örnek ver.', output: 'Give me five examples.' },
  { reason: 'name', source: '', output: '' },
];

describe('ReviewNotes', () => {
  it('lists each label with its sentence pair', () => {
    const html = render('tr', createElement(ReviewNotes, { notes }));
    expect(html).toContain('<h3>Kontrol edilecek yerler</h3>');
    expect(html).toContain(
      '<li><b>Sayı veya saat farklı olabilir</b> · <span lang="tr">Üç örnek ver.</span> → ' +
        '<span lang="en">Give me five examples.</span></li>',
    );
    expect(html).toContain('<li><b>Bir ad veya terim değişmiş olabilir</b></li>');
    expect(render('en', createElement(ReviewNotes, { notes }))).toContain('What to check');
  });
  it('leads the preview with the first reason or the plain review mark', () => {
    expect(render('en', createElement(ReviewFlag, { notes }))).toBe(
      '<mark>A number or time may differ</mark> ',
    );
    expect(render('tr', createElement(ReviewFlag, {}))).toBe('<mark>Kontrol edin</mark> ');
    expect(render('en', createElement(ReviewFlag, { notes: [] }))).toBe('<mark>Review</mark> ');
  });
});
