import { createContext, useContext, useState } from 'react';
import { textFor } from '../../../shared/text';
import type { UiLanguage } from '../../../shared/types';

export const Language = createContext<UiLanguage>('tr');
export const useText = () => textFor(useContext(Language));

const paths = {
  profiles: 'M3 4h18v16H3zM3 9h18M9 9v11',
  dictate: 'M9 5a3 3 0 016 0v7a3 3 0 01-6 0z M5 10v2a7 7 0 0014 0v-2M12 19v3m-3 0h6',
  stop: 'M6 6h12v12H6z',
  history: 'M3 5v5h5M3 10a9 9 0 119 11 9 9 0 01-8-5M12 7v6l3 2',
  models: 'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5M2 17l10 5 10-5',
  settings:
    'M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 104 0 2 2 0 10-4 0m6 10a2 2 0 104 0 2 2 0 10-4 0',
  copy: 'M8 8h12v13H8zM15 5V3H3v13h2',
  check: 'M4 12l5 5L20 6',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 018 0v3m-4 5v2',
  undo: 'M8 4L3 9l5 5M3 9h11a6 6 0 010 12h-2',
  trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  add: 'M12 4v16M4 12h16',
  close: 'M6 6l12 12M18 6L6 18',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill={name === 'stop' ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export function Copy({
  text,
  primary = false,
  label,
}: {
  text: string;
  primary?: boolean;
  label?: string;
}) {
  const t = useText();
  const [copied, setCopied] = useState<string | null>(null);
  const done = copied === text;
  return (
    <button
      className={primary ? 'btn primary' : 'btn'}
      disabled={!text.trim()}
      onClick={async () => {
        await window.sozyaz.copyToClipboard(text);
        setCopied(text);
        setTimeout(() => setCopied(null), 1700);
      }}
    >
      <Icon name={done ? 'check' : 'copy'} />
      <span aria-live="polite">
        {done ? t('Kopyalandı', 'Copied') : (label ?? t('Kopyala', 'Copy'))}
      </span>
    </button>
  );
}
