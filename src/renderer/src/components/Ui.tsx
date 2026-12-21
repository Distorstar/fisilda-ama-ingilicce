import { createContext, useContext, useState } from 'react';
import { textFor } from '../../../shared/text';
import type { UiLanguage } from '../../../shared/types';

export const Language = createContext<UiLanguage>('tr');
export const useText = () => textFor(useContext(Language));

const paths = {
  history: 'M4 11.2 12 4l8 7.2M6 9.8V20h4.6v-5.4h2.8V20H18V9.800',
  dictionary:
    'M12 6.500C10 5 7 4.600 4 5v13.500c3-.4 6 0 8 1.500 2-1.500 5-1.900 8-1.500V5c-3-.4-6 0-8 1.500zM12 6.500V20',
  snippets:
    'M8.500 8.300 20 17.500M8.500 15.700 20 6.500M6 9.500a2.700 2.700 0 1 0 0-5.400 2.700 2.700 0 0 0 0 5.400zM6 19.900a2.700 2.700 0 1 0 0-5.400 2.700 2.700 0 0 0 0 5.400z',
  profiles:
    'M3.500 18 8.300 6l4.800 12M5 14.300h6.600M19.500 11.500V18M19.500 14.700a2.900 3.300 0 1 1-5.800 0 2.900 3.300 0 0 1 5.800 0z',
  dictate: 'M5 4h14v10.500L13.500 20H5zM13.500 20v-5.500H19M8.500 8.500h7M8.500 12h4',
  models:
    'M12 3.500 4.500 7.700v8.600l7.500 4.200 7.500-4.200V7.700zM4.700 7.800 12 12l7.300-4.200M12 12v8.300',
  settings:
    'M4 7.500h9M17.500 7.500H20M4 16.500h2.500M11 16.500h9M15.200 9.700a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400zM8.700 18.700a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400z',
  mic: 'M12 14.500a3 3 0 0 0 3-3v-5a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3zM6 11.500a6 6 0 0 0 12 0M12 17.500V21',
  close: 'M6 6l12 12M18 6 6 18',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export function Thinking() {
  return (
    <span className="thinking" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}

export function Toggle({
  label,
  checked,
  disabled,
  change,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  change: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      className="toggle"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => change(!checked)}
    >
      {label}
      <span className="switch" />
    </button>
  );
}

/** The wordmark. The dots of the ö light up red while the microphone is recording. */
export function Wordmark({ live }: { live: boolean }) {
  return (
    <div className="brand" role="img" aria-label="Sözyaz">
      S<span className={live ? 'lamp on' : 'lamp'}>o</span>zyaz
    </div>
  );
}

export function Copy({
  text,
  primary = false,
  plain = false,
  label,
}: {
  text: string;
  primary?: boolean;
  plain?: boolean;
  label?: string;
}) {
  const t = useText();
  const [copied, setCopied] = useState<string | null>(null);
  const done = copied === text;
  return (
    <button
      className={plain ? 'flat' : primary ? 'btn primary' : 'btn'}
      disabled={!text.trim()}
      onClick={async () => {
        await window.sozyaz.copyToClipboard(text);
        setCopied(text);
        setTimeout(() => setCopied(null), 1700);
      }}
    >
      <span aria-live="polite">
        {done ? t('Kopyalandı', 'Copied') : (label ?? t('Kopyala', 'Copy'))}
      </span>
    </button>
  );
}
