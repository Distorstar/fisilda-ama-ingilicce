import { useLayoutEffect, useRef } from 'react';
import { ANSWER_IN_TURKISH, withLine } from '../../../shared/frame';
import type { ProfileSettings } from '../../../shared/types';
import { useText } from './Ui';
import '../styles/frame.css';

type Frame = Pick<ProfileSettings, 'promptPrefix' | 'promptSuffix'>;

export function PromptFrame({
  value,
  change,
  disabled,
  profile,
  globalFrame = false,
}: {
  value: Frame;
  change: (p: Partial<Frame>) => void;
  disabled: boolean;
  profile: boolean;
  globalFrame?: boolean;
}) {
  const t = useText();
  const fields = useRef<Partial<Record<keyof Frame, HTMLTextAreaElement | null>>>({});
  const latest = useRef({ value, change });
  useLayoutEffect(() => {
    latest.current = { value, change };
  });
  // A tab shortcut unmounts a focused field without a blur, so unsaved text is committed here.
  useLayoutEffect(
    () => () => {
      if (profile) return;
      const patch: Partial<Frame> = {};
      for (const key of ['promptPrefix', 'promptSuffix'] as const) {
        const text = fields.current[key]?.value;
        if (text !== undefined && text !== latest.current.value[key]) patch[key] = text;
      }
      if (Object.keys(patch).length) latest.current.change(patch);
    },
    [profile],
  );
  const field = (key: keyof Frame, label: string, placeholder: string) => (
    <label className="instructions">
      {label}
      <textarea
        ref={(el) => {
          fields.current[key] = el;
        }}
        maxLength={500}
        disabled={disabled}
        key={profile ? 'profile' : value[key]}
        defaultValue={value[key]}
        placeholder={placeholder}
        onChange={(e) => {
          if (profile) change({ [key]: e.target.value });
        }}
        onBlur={(e) => {
          if (!profile && e.target.value !== value[key]) change({ [key]: e.target.value });
        }}
      />
    </label>
  );
  const canAdd = withLine(value.promptSuffix, ANSWER_IN_TURKISH) !== value.promptSuffix;
  return (
    <>
      <h3>{t('İstem çerçevesi', 'Prompt frame')}</h3>
      {field(
        'promptPrefix',
        t('Her istemin başına ekle', 'Add before every prompt'),
        t(
          'Örn. You are a senior TypeScript reviewer.',
          'e.g. You are a senior TypeScript reviewer.',
        ),
      )}
      {field(
        'promptSuffix',
        t('Her istemin sonuna ekle', 'Add after every prompt'),
        t('Örn. Please answer in Turkish.', 'e.g. Please answer in Turkish.'),
      )}
      {profile && globalFrame && !value.promptPrefix.trim() && !value.promptSuffix.trim() && (
        <p>
          {t(
            'Bu profilin çerçevesi boş olduğu için genel çerçeve kullanılmaz.',
            'This profile has an empty frame, so the global frame is not used.',
          )}
        </p>
      )}
      <div className="row">
        <button
          type="button"
          className="link"
          disabled={disabled}
          aria-disabled={!canAdd}
          onClick={() => {
            const el = fields.current.promptSuffix;
            const current = el?.value ?? value.promptSuffix;
            const next = withLine(current, ANSWER_IN_TURKISH);
            if (next === current) return;
            if (el) el.value = next;
            change({ promptSuffix: next });
          }}
        >
          {t(`“${ANSWER_IN_TURKISH}” satırını ekle`, `Add “${ANSWER_IN_TURKISH}”`)}
        </button>
      </div>
      <p>
        {t(
          'Yalnızca kısayolla başlatılan dikte başka bir uygulamaya yapıştırılırken veya panoya kopyalanırken eklenir. Stüdyo taslağına ve geçmişe eklenmez. Ham dikte kısayolunda kullanılmaz.',
          'Added only when a shortcut dictation is pasted into another app or copied to the clipboard. Not added to the Studio draft or to history. Skipped by the raw dictation shortcut.',
        )}
      </p>
    </>
  );
}
