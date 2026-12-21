import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Profiles, rebaseDraft } from './Profiles';
import { Language } from './Ui';
import { profileSettings } from '../../../shared/profiles';
import {
  DEFAULT_SETTINGS,
  type AppProfile,
  type AppSettings,
  type SystemCapabilities,
} from '../../../shared/types';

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

function editor(profile: Partial<AppProfile>, global: Partial<AppSettings> = {}) {
  const settings = { ...DEFAULT_SETTINGS, ...global, profiles: [stored] };
  return renderToStaticMarkup(
    createElement(
      Language.Provider,
      { value: settings.uiLanguage },
      createElement(Profiles, {
        settings,
        visible: settings,
        update: async () => {},
        editWriting: async () => {},
        editing: { base: stored, profile: { ...stored, ...profile } },
        setEditing: () => {},
        caps: { platform: 'linux', displayServer: 'x11' } as SystemCapabilities,
        busy: false,
        translatorReady: true,
        llmReady: true,
      }),
    ),
  );
}

describe('Profil düzenleyici', () => {
  it('talimat veya çerçeve doluysa ek seçenekleri açık gösterir', () => {
    const open = /<details class="profile-options" open="">/;
    expect(editor({})).not.toMatch(open);
    expect(editor({ instructions: '  ' })).not.toMatch(open);
    expect(editor({ instructions: 'Keep it short.' })).toMatch(open);
    expect(editor({ promptPrefix: 'You are a reviewer.' })).toMatch(open);
    expect(editor({ promptSuffix: 'Please answer in Turkish.' })).toMatch(open);
  });

  it('boş profil çerçevesinin genel çerçeveyi devre dışı bıraktığını söyler', () => {
    const hint = 'Bu profilin çerçevesi boş olduğu için genel çerçeve kullanılmaz.';
    expect(editor({}, { promptPrefix: 'You are a reviewer.' })).toContain(hint);
    expect(editor({}, { promptSuffix: 'Please answer in Turkish.' })).toContain(hint);
    expect(editor({}, { promptSuffix: 'Please answer in Turkish.', uiLanguage: 'en' })).toContain(
      'This profile has an empty frame, so the global frame is not used.',
    );
    expect(editor({})).not.toContain(hint);
    expect(editor({}, { promptPrefix: '  ' })).not.toContain(hint);
    expect(
      editor({ promptSuffix: 'Answer briefly.' }, { promptSuffix: 'Please answer in Turkish.' }),
    ).not.toContain(hint);
  });
});
