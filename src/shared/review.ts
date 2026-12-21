import { textFor } from './text';
import type { ReviewReason, UiLanguage } from './types';

export function reviewLabel(reason: ReviewReason, language: UiLanguage): string {
  const t = textFor(language);
  return {
    number: t('Sayı veya saat farklı olabilir', 'A number or time may differ'),
    literal: t('Kod, seçenek veya bağlantı eksik', 'Code, a flag or a link is missing'),
    'negation-lost': t('Olumsuzluk kaybolmuş olabilir', 'A negation may have been lost'),
    only: t('“Yalnızca” sınırı eksik olabilir', 'The “only” limit may be missing'),
    'negation-added': t('Çeviriye olumsuzluk eklenmiş olabilir', 'A negation may have been added'),
    reversed: t(
      'Yön veya sınır ters çevrilmiş olabilir',
      'A direction or limit may have been reversed',
    ),
    step: t('Bir adım eksik olabilir', 'A step may be missing'),
    short: t('Çeviri beklenenden kısa', 'The translation is shorter than expected'),
    name: t('Bir ad veya terim değişmiş olabilir', 'A name or term may have changed'),
  }[reason];
}
