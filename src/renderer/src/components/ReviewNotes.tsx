import { useContext } from 'react';
import { reviewLabel } from '../../../shared/review';
import type { ReviewNote } from '../../../shared/types';
import { Language, useText } from './Ui';
import '../styles/review.css';

export function ReviewNotes({ notes }: { notes: ReviewNote[] }) {
  const t = useText();
  const language = useContext(Language);
  return (
    <section className="review">
      <h3>{t('Kontrol edilecek yerler', 'What to check')}</h3>
      <ul className="review-notes">
        {notes.map((note, i) => (
          <li key={i}>
            <b>{reviewLabel(note.reason, language)}</b>
            {note.source && (
              <>
                {' · '}
                <span lang="tr">{note.source}</span>
                {' → '}
                <span lang="en">{note.output}</span>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ReviewFlag({ notes }: { notes?: ReviewNote[] }) {
  const t = useText();
  const language = useContext(Language);
  return (
    <b>
      {notes?.length
        ? reviewLabel(notes[0].reason, language) + ' · '
        : t('Kontrol edin · ', 'Review · ')}
    </b>
  );
}
