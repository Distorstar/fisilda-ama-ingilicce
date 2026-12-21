import { editorNames, OutputOptions } from './OutputOptions';
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import type {
  AppProfile,
  AppSettings,
  ProfileSettings,
  SystemCapabilities,
  Tone,
} from '../../../shared/types';
import { modeLabel, textFor } from '../../../shared/text';
import {
  profileConflict,
  profileSettings,
  removeProfile,
  validProgram,
} from '../../../shared/profiles';
import { Icon, useText } from './Ui';

type Update = (patch: Partial<AppSettings>) => Promise<void>;

export interface ProfileDraft {
  base: AppProfile | null;
  profile: AppProfile;
}

// Untouched fields follow changes made elsewhere while the draft was open, such as Studio
// or the OPUS-MT download writing to the active profile.
export function rebaseDraft(draft: ProfileDraft, stored?: AppProfile): ProfileDraft {
  const { base, profile } = draft;
  if (!base || !stored || stored === base) return draft;
  const changed = Object.entries(profile).filter(
    ([key, value]) => value !== base[key as keyof AppProfile],
  );
  return {
    base: stored,
    profile: { ...stored, ...Object.fromEntries(changed) },
  };
}

function tones(t: ReturnType<typeof textFor>) {
  return {
    natural: t('Doğal', 'Natural'),
    prompt: t('AI istemi', 'AI prompt'),
    formal: t('Resmî', 'Professional'),
    casual: t('Samimi', 'Casual'),
  };
}

export function TonePicker({
  value,
  disabled,
  onChange,
}: {
  value: Tone;
  disabled: boolean;
  onChange: (tone: Tone) => void;
}) {
  const t = useText();
  return (
    <label className="pick">
      {t('Üslup', 'Tone')}
      <select
        id="tone"
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(e.target.value as Tone)}
      >
        {Object.entries(tones(t)).map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ProfilePicker({
  settings,
  update,
  busy,
}: {
  settings: AppSettings;
  update: Update;
  busy: boolean;
}) {
  const t = useText();
  return (
    <label className="pick">
      {t('Profil', 'Profile')}
      <select
        id="profile"
        value={settings.profileId}
        disabled={busy}
        onChange={(e) => void update({ profileId: e.target.value })}
      >
        <option value="auto">{t('Uygulamaya göre', 'By application')}</option>
        <option value="default">{t('Genel ayarlar', 'Global settings')}</option>
        {settings.profiles.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </label>
  );
}

interface Props {
  settings: AppSettings;
  /** The settings in effect, with a pinned profile applied. */
  visible: AppSettings;
  update: Update;
  editWriting: Update;
  editing: ProfileDraft | null;
  setEditing: Dispatch<SetStateAction<ProfileDraft | null>>;
  caps: SystemCapabilities;
  busy: boolean;
  translatorReady: boolean;
  llmReady: boolean;
}

const presets: [string, string, string, Tone][] = [
  ['ChatGPT', 'ChatGPT', 'com.openai.chat', 'prompt'],
  ['Claude', 'Claude', 'com.anthropic.claudefordesktop', 'prompt'],
  ['VS Code', 'Code', 'com.microsoft.VSCode', 'prompt'],
  ['Cursor', 'Cursor', 'com.todesktop.230313mzl4w4u92', 'prompt'],
  ['Outlook', 'OUTLOOK', 'com.microsoft.Outlook', 'formal'],
  ['Slack', 'Slack', 'com.tinyspeck.slackmacgap', 'casual'],
];

function Editor({
  draft,
  change,
  settings,
  update,
  busy,
  translatorReady,
  llmReady,
  caps,
  close,
}: Omit<Props, 'editing' | 'setEditing' | 'visible' | 'editWriting'> & {
  draft: AppProfile;
  change: (patch: Partial<AppProfile>) => void;
  close: () => void;
}) {
  const t = useText();
  const [remaining, setRemaining] = useState(0);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const exists = settings.profiles.some((p) => p.id === draft.id);
  const locked = busy || saving || remaining > 0;
  const conflict = profileConflict(settings.profiles, draft);
  const invalid = !!draft.program.trim() && !validProgram(draft.program.trim());
  const disabled = draft.cleanupTier === 'off';
  const [expanded] = useState(
    () => !!(draft.instructions.trim() || draft.promptPrefix.trim() || draft.promptSuffix.trim()),
  );
  useEffect(() => {
    if (!remaining) return;
    let active = true;
    const timer = setTimeout(async () => {
      if (remaining > 1) {
        setRemaining(remaining - 1);
        return;
      }
      const program = await window.sozyaz.detectProgram().catch(() => null);
      if (!active) return;
      if (program) change({ program });
      setFailed(!program);
      setRemaining(0);
    }, 1000);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [remaining]);
  const save = async (patch: Partial<AppSettings>) => {
    setSaving(true);
    try {
      await update(patch);
      close();
    } finally {
      setSaving(false);
    }
  };
  const output = textFor(
    draft.mode === 'tr-to-en' || draft.sameLanguageSource === 'english'
      ? 'en'
      : draft.sameLanguageSource === 'turkish'
        ? 'tr'
        : settings.uiLanguage,
  );
  const example = {
    prompt: output(
      'API’yi incele ve beş öneri ver.',
      'Review the API and give me five suggestions.',
    ),
    natural: output(
      'API’yi inceleyip beş öneri verir misin?',
      'Could you please review the API and give me five suggestions?',
    ),
    formal: output(
      'Lütfen API’yi inceleyin ve beş öneri verin.',
      'Please review the API and give me five suggestions.',
    ),
    casual: output(
      'API’ye bakıp beş öneri verir misin?',
      'Can you review the API and give me five suggestions?',
    ),
  }[draft.tone];
  return (
    <form
      className="card profile-edit"
      onSubmit={(e) => {
        e.preventDefault();
        if (locked || invalid || conflict || !draft.name.trim()) return;
        const profile = {
          ...draft,
          name: draft.name.trim(),
          program: draft.program.trim(),
        };
        void save({
          profiles: exists
            ? settings.profiles.map((p) => (p.id === profile.id ? profile : p))
            : [...settings.profiles, profile],
        });
      }}
    >
      <div className="row between">
        <h2>{exists ? t('Profili düzenle', 'Edit profile') : t('Yeni profil', 'New profile')}</h2>
        <button
          type="button"
          className="flat"
          aria-label={t('Kapat', 'Close')}
          disabled={saving}
          onClick={close}
        >
          <Icon name="close" />
        </button>
      </div>
      <div className="fields">
        <label>
          {t('Profil adı', 'Profile name')}
          <input
            required
            id="profile-name"
            autoFocus
            value={draft.name}
            maxLength={40}
            onChange={(e) => change({ name: e.target.value })}
          />
        </label>
        <label>
          {t('Uygulama kimliği', 'Application ID')}
          <input
            id="program"
            readOnly={!!remaining}
            value={draft.program}
            placeholder={t('Boşsa elle seçilir', 'Leave blank for manual use')}
            maxLength={128}
            onChange={(e) => change({ program: e.target.value })}
          />
        </label>
      </div>
      {caps.displayServer !== 'wayland' && (
        <div className="row wrap">
          <button
            type="button"
            className="btn"
            disabled={busy || saving}
            onClick={() => {
              setRemaining(remaining ? 0 : 4);
              setFailed(false);
            }}
          >
            {remaining ? t('İptal', 'Cancel') : t('Uygulamayı algıla', 'Detect app')}
          </button>
          <p role="status">
            {remaining
              ? t('Şimdi uygulamaya geçin', 'Switch to your app now') + ' · ' + remaining
              : failed
                ? t(
                    'Algılanamadı. Kimliği elle girebilirsiniz.',
                    'No app detected. Enter its ID manually.',
                  )
                : caps.platform === 'darwin'
                  ? 'com.openai.chat'
                  : caps.platform === 'win32'
                    ? 'ChatGPT.exe, Code.exe, chrome.exe'
                    : 'WM_CLASS · Code, firefox'}
          </p>
        </div>
      )}
      {(invalid || conflict) && (
        <p className="red" role="alert">
          {invalid
            ? t(
                'Dosya yolu yerine uygulama adını yazın.',
                'Enter an application name without a path.',
              )
            : conflict === 'name'
              ? t('Bu profil adı kullanımda.', 'This profile name is taken.')
              : t(
                  'Bu uygulamaya zaten bir profil bağlı.',
                  'This application already has a profile.',
                )}
        </p>
      )}
      <div className="fields">
        <label>
          {t('Dikte modu', 'Dictation mode')}
          <select
            id="profile-mode"
            value={draft.mode === 'tr-to-en' ? draft.mode : draft.sameLanguageSource}
            onChange={(e) =>
              change(
                e.target.value === 'tr-to-en'
                  ? { mode: 'tr-to-en' }
                  : {
                      mode: 'same-language',
                      sameLanguageSource: e.target.value as ProfileSettings['sameLanguageSource'],
                    },
              )
            }
          >
            <option value="tr-to-en">{t('Türkçe → İngilizce', 'Turkish → English')}</option>
            <option value="turkish">{t('Türkçe', 'Turkish')}</option>
            <option value="english">{t('İngilizce', 'English')}</option>
            <option value="auto">{t('Aynı dil · Otomatik', 'Same language · Auto')}</option>
          </select>
        </label>
        <TonePicker value={draft.tone} disabled={disabled} onChange={(tone) => change({ tone })} />
        <label>
          {t('Temizleme', 'Cleanup')}
          <select
            value={draft.cleanupTier}
            onChange={(e) =>
              change({
                cleanupTier: e.target.value as ProfileSettings['cleanupTier'],
              })
            }
          >
            <option value="off">{t('Kapalı', 'Off')}</option>
            <option value="rules-only">{t('Akıllı kurallar', 'Smart rules')}</option>
            <option value="rules-and-llm" disabled={!llmReady}>
              {t('Kurallar + ', 'Rules + ') + editorNames[settings.editor]}
            </option>
          </select>
        </label>
        {draft.mode === 'tr-to-en' && (
          <label>
            {t('Çeviri', 'Translation')}
            <select
              id="translation"
              value={draft.translation}
              onChange={(e) =>
                change({
                  translation: e.target.value as ProfileSettings['translation'],
                })
              }
            >
              <option value="direct">{t('Doğrudan · Whisper', 'Direct · Whisper')}</option>
              <option value="source" disabled={!translatorReady}>
                {t('Önce Türkçe', 'Turkish first')}
              </option>
            </select>
          </label>
        )}
      </div>
      {!disabled && (
        <div className="tone-example">
          <small>{t('Örnek çıktı', 'Sample output')}</small>
          {example}
        </div>
      )}
      <label className="inline">
        <input
          type="checkbox"
          disabled={disabled}
          checked={!disabled && draft.selfCorrections}
          onChange={(e) => change({ selfCorrections: e.target.checked })}
        />
        {t(
          'Düzeltmeleri uygula · “üç değil beş” → “beş”',
          'Resolve corrections · “three, sorry five” → “five”',
        )}
      </label>
      <label className="inline">
        <input
          type="checkbox"
          checked={draft.autoPaste}
          onChange={(e) => change({ autoPaste: e.target.checked })}
        />
        {t(
          'Otomatik yapıştır. Kapalıysa yalnızca kopyala.',
          'Paste automatically. Turn off to copy only.',
        )}
      </label>
      <label className="inline">
        <input
          type="checkbox"
          checked={draft.skipHistory}
          onChange={(e) => change({ skipHistory: e.target.checked })}
        />
        {t('Bu profili geçmişe kaydetme', 'Exclude this profile from history')}
      </label>
      <details className="profile-options" open={expanded}>
        <summary>
          {t(
            'İstem düzeni, talimatlar, çerçeve ve yapıştırma',
            'Prompt structure, instructions, frame and paste keys',
          )}
        </summary>
        <OutputOptions
          value={draft}
          profile
          mac={caps.platform === 'darwin'}
          disabled={locked}
          change={change}
          restore={settings.restoreClipboard}
          globalFrame={!!(settings.promptPrefix.trim() || settings.promptSuffix.trim())}
        />
      </details>
      {draft.mode === 'tr-to-en' && !translatorReady && (
        <p>
          {t(
            'Daha doğru çeviri için Modeller bölümünden Hy-MT3 indirin.',
            'Download Hy-MT3 in Models for more accurate translation.',
          )}
        </p>
      )}
      <div className="row wrap between">
        {exists ? (
          <button
            type="button"
            className="flat red"
            disabled={locked}
            onClick={() =>
              confirm ? void save(removeProfile(settings, draft.id)) : setConfirm(true)
            }
          >
            {confirm ? t('Silmeyi onayla', 'Confirm deletion') : t('Sil', 'Delete')}
          </button>
        ) : (
          <span />
        )}
        <div className="row">
          <button className="flat" type="button" disabled={saving} onClick={close}>
            {t('Vazgeç', 'Cancel')}
          </button>
          <button
            id="save-profile"
            className="btn primary"
            disabled={locked || !!conflict || invalid || !draft.name.trim()}
          >
            {t('Profili kaydet', 'Save profile')}
          </button>
        </div>
      </div>
    </form>
  );
}

function StyleChoices({
  settings,
  update,
  busy,
  llmReady,
}: {
  settings: AppSettings;
  update: Update;
  busy: boolean;
  llmReady: boolean;
}) {
  const t = useText();
  const english = settings.mode === 'tr-to-en' || settings.sameLanguageSource === 'english';
  const say = (tr: string, en: string) => (english ? en : tr);
  const tone: [Tone, string, string, string][] = [
    [
      'natural',
      t('Doğal', 'Natural'),
      t('Söylediğiniz gibi', 'The way you said it'),
      say('Şu formu incele ve hataları düzelt.', 'Could you review this form and fix it?'),
    ],
    [
      'prompt',
      t('AI istemi', 'AI prompt'),
      t('Kısa ve doğrudan', 'Short and direct'),
      say('Şu formu incele ve hataları düzelt.', 'Review this form and fix it.'),
    ],
    [
      'formal',
      t('Resmî', 'Professional'),
      t('E-posta ve iş için', 'For email and work'),
      say('Lütfen şu formu inceleyin ve hataları düzeltin.', 'Please review this form and fix it.'),
    ],
    [
      'casual',
      t('Samimi', 'Casual'),
      t('Mesajlaşırken', 'For messages'),
      say('Şu formu incele ve hataları düzelt.', 'Can you review this form and fix it?'),
    ],
  ];
  const tiers: [AppSettings['cleanupTier'], string, string][] = [
    ['off', t('Yok', 'None'), t('Duyduğunu olduğu gibi yazar.', 'Writes exactly what it hears.')],
    [
      'rules-only',
      t('Hafif', 'Light'),
      t(
        'Dolgu sözlerini atar, son söylediğinizi kullanır, listeleri biçimlendirir.',
        'Drops filler words, keeps your last correction and formats lists.',
      ),
    ],
    [
      'rules-and-llm',
      t('Orta', 'Medium'),
      llmReady
        ? t(
            `Ardından ${editorNames[settings.editor]} cümleleri toparlar.`,
            `Then ${editorNames[settings.editor]} tidies the sentences.`,
          )
        : t(
            'Cümleleri yapay zekâ toparlar. Modeller’den bir düzenleyici indirin.',
            'AI tidies the sentences. Download an editor in Models.',
          ),
    ],
  ];
  return (
    <>
      <h2>{t('Üslup', 'Tone')}</h2>
      <div className="choices" role="radiogroup" aria-label={t('Üslup', 'Tone')}>
        {tone.map(([id, name, when, example]) => (
          <button
            key={id}
            className="choice"
            role="radio"
            aria-checked={settings.tone === id}
            disabled={busy || settings.cleanupTier === 'off'}
            onClick={() => void update({ tone: id })}
          >
            <b>{name}</b>
            <small>{when}</small>
            <span className="bubble">{example}</span>
          </button>
        ))}
      </div>
      <h2>{t('Otomatik temizleme', 'Auto cleanup')}</h2>
      <div className="choices three" role="radiogroup" aria-label={t('Temizleme', 'Cleanup')}>
        {tiers.map(([id, name, what]) => (
          <button
            key={id}
            className="choice"
            role="radio"
            aria-checked={settings.cleanupTier === id}
            disabled={busy || (id === 'rules-and-llm' && !llmReady)}
            onClick={() => void update({ cleanupTier: id })}
          >
            <b>{name}</b>
            <small>{what}</small>
          </button>
        ))}
      </div>
    </>
  );
}

export function Profiles(props: Props) {
  const {
    settings,
    visible,
    editWriting,
    caps,
    translatorReady,
    llmReady,
    busy,
    update,
    editing,
    setEditing,
  } = props;
  const t = useText();
  const wayland = caps.displayServer === 'wayland';
  const create = (name = '', program = '', tone: Tone = 'natural') =>
    setEditing({
      base: null,
      profile: {
        ...profileSettings(settings),
        id: crypto.randomUUID(),
        name,
        program: wayland ? '' : program,
        tone,
        skipHistory: false,
        ...(name
          ? {
              cleanupTier: 'rules-only',
              structure: tone === 'prompt',
              selfCorrections: true,
              mode: 'tr-to-en',
              translation: translatorReady ? 'source' : 'direct',
            }
          : {}),
      },
    });
  const stored = (id: string) => settings.profiles.find((p) => p.id === id);
  const draft = editing && rebaseDraft(editing, stored(editing.profile.id)).profile;
  const change = (patch: Partial<AppProfile>) =>
    setEditing((prev) => {
      if (!prev) return prev;
      const next = rebaseDraft(prev, stored(prev.profile.id));
      return { ...next, profile: { ...next.profile, ...patch } };
    });
  const full = settings.profiles.length >= 40;
  useEffect(() => {
    document.querySelector('main')?.scrollTo(0, 0);
  }, [editing?.profile.id]);
  return (
    <>
      <header>
        <h1>{t('Üslup', 'Style')}</h1>
        {!editing && (
          <button className="btn primary" disabled={busy || full} onClick={() => create()}>
            {t('Yeni profil', 'New profile')}
          </button>
        )}
      </header>
      {wayland && (
        <p className="banner">
          {t('Wayland’da profili elle seçin.', 'On Wayland, choose a profile manually.')}
        </p>
      )}
      {draft ? (
        <Editor {...props} draft={draft} change={change} close={() => setEditing(null)} />
      ) : (
        <>
          <StyleChoices settings={visible} update={editWriting} {...{ busy, llmReady }} />
          <h2>{t('Uygulamaya göre', 'Per app')}</h2>
          <div className="pick-row">
            <ProfilePicker {...{ settings, update, busy }} />
            <span className="meta">
              {settings.profileId === 'auto'
                ? t('Kısayola bastığınızda eşleşir', 'Matched when you press the shortcut')
                : t('Her uygulamada geçerli', 'Applies in every app')}
            </span>
          </div>
          {settings.profiles.length > 0 && (
            <section className="card">
              <h2>{t('Kayıtlı profiller', 'Saved profiles')}</h2>
              {settings.profiles.map((p) => (
                <div key={p.id} className="setting">
                  <div>
                    <b>{p.name}</b>{' '}
                    {p.name !== p.program && (
                      <span className="meta"> · {p.program || t('Elle', 'Manual')}</span>
                    )}
                    <p>
                      {modeLabel({ ...p, uiLanguage: settings.uiLanguage })} ·{' '}
                      {p.cleanupTier === 'off' ? t('Ham', 'Raw') : tones(t)[p.tone]} ·{' '}
                      {p.autoPaste ? t('Yapıştır', 'Paste') : t('Kopyala', 'Copy')}
                    </p>
                  </div>
                  <button
                    className="btn"
                    disabled={busy}
                    onClick={() => setEditing({ base: p, profile: p })}
                  >
                    {t('Düzenle', 'Edit')}
                  </button>
                </div>
              ))}
            </section>
          )}
          <section className="card">
            <h2>{t('Bir şablonla başlayın', 'Start from a template')}</h2>
            <div className="presets">
              {presets.map(([name, program, bundle, tone]) => (
                <button
                  className="preset"
                  key={name}
                  disabled={busy || full || settings.profiles.some((p) => p.name === name)}
                  onClick={() => create(name, caps.platform === 'darwin' ? bundle : program, tone)}
                >
                  <b>{name}</b>
                  <span>{tones(t)[tone]}</span>
                </button>
              ))}
            </div>
            <p>
              {t(
                'Şablonlar masaüstü uygulamaları içindir. Tarayıcıda aynı profil tüm sekmeler için geçerlidir. Tek bir site için profili elle seçin.',
                'Templates target desktop apps. A browser profile covers all tabs. Pick a profile manually for a specific site.',
              )}
            </p>
          </section>
          <p>
            {t(
              'Eşleştirme cihazınızda yapılır. Pencere başlıkları ve adresler okunmaz.',
              'Matching happens locally. Window titles and URLs stay private.',
            )}
          </p>
        </>
      )}
    </>
  );
}
