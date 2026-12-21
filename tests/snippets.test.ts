import { describe, expect, it } from 'vitest';
import { holdSnippets, wholeSnippet } from '../src/main/cleanup/snippets';

const snippets = [
  { trigger: 'e-posta imzam', text: 'Sevgiler,\nEge' },
  { trigger: 'imzam', text: 'Ege' },
  { trigger: 'toplantı linkim', text: 'https://cal.example/ege' },
];

describe('snippets', () => {
  it('replaces a take that is only the trigger, whatever the punctuation', () => {
    expect(wholeSnippet('E posta İmzam.', snippets)).toBe('Sevgiler,\nEge');
    expect(wholeSnippet('E-posta imzamı ekle.', snippets)).toBeUndefined();
    expect(wholeSnippet('...', snippets)).toBeUndefined();
  });
  it('carries a trigger inside a sentence through editing and prefers the longest match', () => {
    const { held, release } = holdSnippets(
      'Şunu ekle: toplantı linkim, sonra e-posta imzam.',
      snippets,
    );
    expect(held).not.toContain('linkim');
    expect(release(held)).toBe('Şunu ekle: https://cal.example/ege, sonra Sevgiler,\nEge.');
    expect(release('Add ' + held.match(/SNP\w+/g)![0] + ' here')).toBe(
      'Add https://cal.example/ege here',
    );
  });
  it('accepts an ending that Whisper set off with an apostrophe', () => {
    const { held, release } = holdSnippets("Şunu gönder, toplantı link'im yarın.", snippets);
    expect(release(held)).toBe('Şunu gönder, https://cal.example/ege yarın.');
  });
  it('does not touch a longer word that contains the trigger', () => {
    expect(holdSnippets('İmzamız hazır.', snippets).held).toBe('İmzamız hazır.');
  });
});
