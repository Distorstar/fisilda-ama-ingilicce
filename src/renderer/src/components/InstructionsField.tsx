import { useEffect, useRef, useState } from 'react';
import { useText } from './Ui';

export function InstructionsField({
  label,
  value,
  disabled,
  placeholder,
  change,
}: {
  label: string;
  value: string;
  disabled: boolean;
  placeholder: string;
  change: (text: string) => void;
}) {
  const t = useText();
  const [text, setText] = useState(value);
  const [savedAt, setSavedAt] = useState(0);
  const latest = useRef(value);
  const committed = useRef(value);
  const pending = useRef<string | null>(null);
  const commit = useRef(change);
  commit.current = change;
  // Reads only refs, so the unmount cleanup below can call the copy from the first render.
  const flush = () => {
    if (latest.current === committed.current) return;
    committed.current = pending.current = latest.current;
    commit.current(latest.current);
  };
  // Saves are echoed back in order, so anything that arrives before the echo of the
  // last save was written earlier and will be overwritten by it.
  useEffect(() => {
    if (pending.current !== null) {
      if (value !== pending.current) return;
      pending.current = null;
      setSavedAt(Date.now());
    } else if (value !== committed.current) {
      latest.current = committed.current = value;
      setText(value);
    }
  }, [value]);
  useEffect(() => {
    if (text === committed.current) return;
    const timer = setTimeout(flush, 500);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => flush, []);
  useEffect(() => {
    if (!savedAt) return;
    const timer = setTimeout(() => setSavedAt(0), 1700);
    return () => clearTimeout(timer);
  }, [savedAt]);
  return (
    <>
      <span className="row between">
        {label}
        <small role="status">{savedAt ? t('Kaydedildi', 'Saved') : ''}</small>
      </span>
      <textarea
        maxLength={1000}
        disabled={disabled}
        value={text}
        placeholder={placeholder}
        onChange={(e) => {
          latest.current = e.target.value;
          setText(e.target.value);
        }}
        onBlur={flush}
      />
    </>
  );
}
