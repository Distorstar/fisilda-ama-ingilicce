import { describe, expect, it } from 'vitest';
import { rebaseDraft } from './Profiles';
import { profileSettings } from '../../../shared/profiles';
import { DEFAULT_SETTINGS, type AppProfile } from '../../../shared/types';

const stored: AppProfile = {
  ...profileSettings(DEFAULT_SETTINGS),
  id: 'p',
  name: 'P',
  program: '',
  skipHistory: false,
  tone: 'natural',
  translation: 'direct',
};

describe('rebaseDraft', () => {
  it('keeps a change made elsewhere to a field the user did not touch', () => {
    const draft = { base: stored, profile: { ...stored, name: 'P2' } };
    const studio = { ...stored, tone: 'formal' as const, translation: 'source' as const };
    expect(rebaseDraft(draft, studio)).toEqual({
      base: studio,
      profile: { ...studio, name: 'P2' },
    });
  });

  it('lets the user’s own edit win over a change made elsewhere', () => {
    const draft = { base: stored, profile: { ...stored, tone: 'casual' as const } };
    const rebased = rebaseDraft(draft, { ...stored, tone: 'formal' });
    expect(rebased.profile.tone).toBe('casual');
  });

  it('follows the stored value again once the user puts a field back', () => {
    const draft = { base: stored, profile: { ...stored } };
    expect(rebaseDraft(draft, { ...stored, tone: 'formal' }).profile.tone).toBe('formal');
  });

  it('leaves new and deleted profiles alone', () => {
    const fresh = { base: null, profile: stored };
    expect(rebaseDraft(fresh, { ...stored, tone: 'formal' })).toBe(fresh);
    const draft = { base: stored, profile: { ...stored, name: 'P2' } };
    expect(rebaseDraft(draft, undefined)).toBe(draft);
    expect(rebaseDraft(draft, stored)).toBe(draft);
  });
});
