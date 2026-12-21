import { describe, expect, it } from 'vitest';
import { reviewLabel } from '../src/shared/review';
import { REVIEW_REASONS } from '../src/shared/types';

describe('review reasons', () => {
  it.each(REVIEW_REASONS)('labels %s in both languages', (reason) => {
    const tr = reviewLabel(reason, 'tr');
    const en = reviewLabel(reason, 'en');
    expect(tr.trim()).not.toBe('');
    expect(en.trim()).not.toBe('');
    expect(tr).not.toBe(en);
  });
  it('gives every reason its own label', () => {
    for (const language of ['tr', 'en'] as const) {
      const labels = REVIEW_REASONS.map((reason) => reviewLabel(reason, language));
      expect(new Set(labels).size).toBe(REVIEW_REASONS.length);
    }
  });
});
