import { useState, type FormEvent } from 'react';
import { MAX_ENTRIES, type AppSettings, type Term } from '../../../shared/types';
import { termKey } from '../../../shared/text';
import { Icon, Toggle, useText } from './Ui';

interface Props {
  settings: AppSettings;
  update: (patch: Partial<AppSettings>) => Promise<void>;
}

function WordForm({
  term,
  terms,
  save,
  close,
}: {
  term: Term | null;
  terms: Term[];
  save: (term: Term) => Promise<void>;
  close: () => void;
}) {
  const t = useText();
  const [written, setWritten] = useState(term?.written ?? '');
  const [fix, setFix] = useState(!!term && term.heard !== term.written);
  const [heard, setHeard] = useState(fix && term ? term.heard : '');
  const next = { heard: (fix ? heard : written).trim(), written: written.trim() };
  const taken = terms.some(
    (other) => other !== term && termKey(other.heard) === termKey(next.heard),
  );
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!next.heard || !next.written || taken) return;
    await save(next);
    close();
  };
  return (
    <form className="card entry-form" onSubmit={submit}>
      <h2>{term ? t('Sözcüğü düzenle', 'Edit word') : t('Sözlüğe ekle', 'Add to dictionary')}</h2>
      <div className="fields">
        <label>
          {t('Doğru yazım', 'Correct spelling')}
          <input
            id="word-written"
            autoFocus
            maxLength={fix ? 160 : 80}
            value={written}
            placeholder="Koolify"
            onChange={(e) => setWritten(e.target.value)}
          />
        </label>
        {fix && (
          <label>
            {t('Yanlış çıkan yazım', 'Misspelling')}
            <input
              id="word-heard"
              maxLength={80}
              value={heard}
              placeholder="kulifay"
              onChange={(e) => setHeard(e.target.value)}
            />
          </label>
        )}
      </div>
      <Toggle
        label={t('Belirli bir yanlışı düzelt', 'Correct a misspelling')}
        checked={fix}
        change={setFix}
      />
      {taken && next.heard && (
        <p className="red" role="alert">
          {t('Bu sözcük zaten sözlükte.', 'This word is already in your dictionary.')}
        </p>
      )}
      <div className="row">
        <button className="btn primary" disabled={!next.heard || !next.written || taken}>
          {term ? t('Kaydet', 'Save') : t('Sözcüğü ekle', 'Add word')}
        </button>
        <button type="button" className="btn" onClick={close}>
          {t('Vazgeç', 'Cancel')}
        </button>
      </div>
    </form>
  );
}

export function Dictionary({ settings, update }: Props) {
  const t = useText();
  const { terms } = settings;
  const [editing, setEditing] = useState<Term | 'new' | null>(null);
  const editor = (term: Term | null) => (
    <WordForm
      key={term?.heard ?? 'new'}
      term={term}
      terms={terms}
      close={() => setEditing(null)}
      save={(next) =>
        update({
          terms: term ? terms.map((other) => (other === term ? next : other)) : [...terms, next],
        })
      }
    />
  );
  return (
    <>
      <header>
        <h1>{t('Sözlük', 'Dictionary')}</h1>
        <button
          className="btn primary"
          disabled={terms.length >= MAX_ENTRIES || editing === 'new'}
          onClick={() => setEditing('new')}
        >
          {t('Yeni ekle', 'Add new')}
        </button>
      </header>
      {editing === 'new' && editor(null)}
      {!terms.length && editing !== 'new' && (
        <section className="hero">
          <h2>
            {t('Sizin sözcüklerinizi', 'It should know')} <em>{t('bilsin.', 'your words.')}</em>
          </h2>
          <p>
            {t(
              'Proje, müşteri ve ekip adlarını ekleyin. Sözyaz konuşmanızı dinlemeden önce bu listeyi okur ve adları doğru yazar.',
              'Add project, client and team names. Sözyaz reads this list before it listens to you, and spells the names right.',
            )}
          </p>
          <div className="chips">
            {['Koolify', 'Ayşe Nur', 'user_id', 'shadcn/ui', 'Trendyol'].map((word) => (
              <span key={word}>{word}</span>
            ))}
          </div>
        </section>
      )}
      {terms.length > 0 && (
        <section className="words" aria-label={t('Sözcükler', 'Words')}>
          {[...terms].reverse().map((term) =>
            editing === term ? (
              <div key={term.heard}>{editor(term)}</div>
            ) : (
              <div className="word" key={term.heard}>
                {term.heard !== term.written && (
                  <>
                    <span className="from">{term.heard}</span>
                    <Icon name="arrow" />
                  </>
                )}
                <span>{term.written}</span>
                <div className="actions">
                  <button
                    className="flat"
                    aria-label={t('Düzenle', 'Edit') + ' ' + term.written}
                    onClick={() => setEditing(term)}
                  >
                    {t('Düzenle', 'Edit')}
                  </button>
                  <button
                    className="flat red"
                    aria-label={t('Sil', 'Delete') + ' ' + term.written}
                    onClick={() => void update({ terms: terms.filter((other) => other !== term) })}
                  >
                    {t('Sil', 'Delete')}
                  </button>
                </div>
              </div>
            ),
          )}
        </section>
      )}
      <section className="card">
        <div className="setting-lead">
          <Toggle
            label={t('Yazılım terimlerini tanı', 'Recognize developer terms')}
            checked={settings.technical}
            change={(technical) => void update({ technical })}
          />
          <p>
            {t(
              '“brenç”, “diploy et”, “next cey es” gibi okunuşları branch, deploy ve Next.js olarak yazar. 170’ten fazla terim hazır gelir.',
              'Writes branch, deploy and Next.js for the way Turkish speakers say them. More than 170 terms are built in.',
            )}
          </p>
        </div>
      </section>
    </>
  );
}
