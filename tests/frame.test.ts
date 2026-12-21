import { it, expect, describe } from 'vitest';
import { ANSWER_IN_TURKISH, framePrompt, withLine } from '../src/shared/frame';
import { readSettings } from '../src/main/validation';
import { profileSettings } from '../src/shared/profiles';
import { DEFAULT_SETTINGS } from '../src/shared/types';

describe('Prompt frame', () => {
  it('adds trimmed text before and after a prompt as separate paragraphs', () => {
    expect(framePrompt('Fix it.', { promptPrefix: '', promptSuffix: '' })).toBe('Fix it.');
    expect(
      framePrompt('Fix it.', {
        promptPrefix: ' You are a reviewer. ',
        promptSuffix: 'Please answer in Turkish.',
      }),
    ).toBe('You are a reviewer.\n\nFix it.\n\nPlease answer in Turkish.');
    expect(framePrompt('Fix it.', { promptPrefix: ' \n\t ', promptSuffix: 'Be brief.' })).toBe(
      'Fix it.\n\nBe brief.',
    );
    expect(framePrompt('Fix it.', { promptPrefix: 'Context:', promptSuffix: '\n ' })).toBe(
      'Context:\n\nFix it.',
    );
  });
  it('appends the Turkish answer line once, on its own line and within the limit', () => {
    expect(withLine('', ANSWER_IN_TURKISH)).toBe('Please answer in Turkish.');
    expect(withLine('Do not change unrelated files.\n', ANSWER_IN_TURKISH)).toBe(
      'Do not change unrelated files.\nPlease answer in Turkish.',
    );
    expect(withLine('Be brief. Please answer in Turkish.', ANSWER_IN_TURKISH)).toBe(
      'Be brief. Please answer in Turkish.',
    );
    expect(withLine('please answer in turkish.', ANSWER_IN_TURKISH)).toBe(
      'please answer in turkish.',
    );
    expect(withLine('Please answer in Turkish', ANSWER_IN_TURKISH)).toBe(
      'Please answer in Turkish',
    );
    expect(withLine('Please answer in Turkish!\nBe brief.', ANSWER_IN_TURKISH)).toBe(
      'Please answer in Turkish!\nBe brief.',
    );
    const full = 'x'.repeat(480);
    expect(withLine(full, ANSWER_IN_TURKISH)).toBe(full);
  });
  it('validates stored and incoming frame text', () => {
    expect(() => readSettings({ promptSuffix: 'x'.repeat(501) })).toThrow();
    expect(() => readSettings({ promptPrefix: 1 })).toThrow();
    expect(() => readSettings({ promptPrefix: 'a\0b' })).toThrow();
    expect(readSettings({ promptSuffix: 'x'.repeat(500) }).promptSuffix).toHaveLength(500);
    expect(readSettings({}).promptSuffix).toBe('');
    expect(readSettings({}).promptPrefix).toBe('');
    const {
      promptPrefix: _prefix,
      promptSuffix: _suffix,
      ...old
    } = profileSettings(DEFAULT_SETTINGS);
    const input = {
      profiles: [{ ...old, id: 'old', program: 'Cursor', skipHistory: false, name: 'Cursor' }],
    };
    const out: { repaired?: boolean } = {};
    expect(readSettings(input, DEFAULT_SETTINGS, false, out).profiles[0]).toMatchObject({
      promptPrefix: '',
      promptSuffix: '',
      program: 'Cursor',
    });
    expect(out.repaired).toBeUndefined();
    expect(() => readSettings(input)).toThrow();
  });
});
