import { useState, type FormEvent } from 'react';
import { MAX_ENTRIES, type AppSettings, type Snippet } from '../../../shared/types';
import { termKey } from '../../../shared/text';
import { useText } from './Ui';

interface Props {
  settings: AppSettings;
  update: (patch: Partial<AppSettings>) => Promise<void>;
}

function SnippetForm({
  snippet,
  snippets,
  save,
  close,
}: {
  snippet: Snippet | null;
  snippets: Snippet[];
  save: (snippet: Snippet) => Promise<void>;
  close: () => void;
}) {
  const t = useText();
  const [trigger, setTrigger] = useState(snippet?.trigger ?? '');
  const [text, setText] = useState(snippet?.text ?? '');
  const taken = snippets.some(
    (other) => other !== snippet && termKey(other.trigger) === termKey(trigger.trim()),
  );
  const ready = /[\p{L}\p{N}]/u.test(trigger) && !!text.trim() && !taken;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    await save({ trigger: trigger.trim(), text: text.trim() });
    close();
  };
  return (
    <form className="card entry-form" onSubmit={submit}>
      <h2>
        {snippet ? t('Kısa metni düzenle', 'Edit snippet') : t('Yeni kısa metin', 'New snippet')}
      </h2>
      <label>
        {t('Bunu söyleyince', 'When I say')}
        <input
          id="snippet-trigger"
          autoFocus
          maxLength={60}
          value={trigger}
          placeholder={t('e-posta imzam', 'my email signature')}
          onChange={(e) => setTrigger(e.target.value)}
        />
      </label>
      <label>
        {t('Bunu yaz', 'Write this')}
        <textarea
          id="snippet-text"
          maxLength={4000}
          value={text}
          placeholder={t('Sevgiler,\nEge', 'Best,\nEge')}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      {taken && (
        <p className="red" role="alert">
          {t('Bu tetikleyici zaten var.', 'This trigger already exists.')}
        </p>
      )}
      <div className="row">
        <button className="btn primary" disabled={!ready}>
          {snippet ? t('Kaydet', 'Save') : t('Kısa metni ekle', 'Add snippet')}
        </button>
        <button type="button" className="btn" onClick={close}>
          {t('Vazgeç', 'Cancel')}
        </button>
      </div>
    </form>
  );
}

export function Snippets({ settings, update }: Props) {
  const t = useText();
  const { snippets } = settings;
  const [editing, setEditing] = useState<Snippet | 'new' | null>(null);
  const editor = (snippet: Snippet | null) => (
    <SnippetForm
      key={snippet?.trigger ?? 'new'}
      snippet={snippet}
      snippets={snippets}
      close={() => setEditing(null)}
      save={(next) =>
        update({
          snippets: snippet
            ? snippets.map((other) => (other === snippet ? next : other))
            : [...snippets, next],
        })
      }
    />
  );
  return (
    <>
      <header>
        <h1>{t('Kısa metinler', 'Snippets')}</h1>
        <button
          className="btn primary"
          disabled={snippets.length >= MAX_ENTRIES || editing === 'new'}
          onClick={() => setEditing('new')}
        >
          {t('Yeni ekle', 'Add new')}
        </button>
      </header>
      {editing === 'new' && editor(null)}
      {!snippets.length && editing !== 'new' && (
        <section className="hero">
          <h2>
            {t('Bir söyleyin,', 'Say it once,')} <em>{t('hepsi yazılsın.', 'get all of it.')}</em>
          </h2>
          <p>
            {t(
              'İmzanızı, adresinizi veya sık kullandığınız istemi kaydedin. Dikte ederken kısa adını söylemeniz yeter. Metin çevrilmez, olduğu gibi yazılır.',
              'Save your signature, your address or a prompt you use a lot. Say its short name while dictating. The text is never translated or edited.',
            )}
          </p>
          <div className="chips">
            <span>{t('“toplantı linkim”', '“my calendar link”')}</span>
            <span>{t('“e-posta imzam”', '“my email signature”')}</span>
            <span>{t('“inceleme istemi”', '“review prompt”')}</span>
          </div>
        </section>
      )}
      {snippets.length > 0 && (
        <section className="words" aria-label={t('Kısa metinler', 'Snippets')}>
          {[...snippets].reverse().map((snippet) =>
            editing === snippet ? (
              <div key={snippet.trigger}>{editor(snippet)}</div>
            ) : (
              <div className="word" key={snippet.trigger}>
                <span>{snippet.trigger}</span>
                <span className="saved">{snippet.text.replace(/\s+/gu, ' ')}</span>
                <div className="actions">
                  <button
                    className="flat"
                    aria-label={t('Düzenle', 'Edit') + ' ' + snippet.trigger}
                    onClick={() => setEditing(snippet)}
                  >
                    {t('Düzenle', 'Edit')}
                  </button>
                  <button
                    className="flat red"
                    aria-label={t('Sil', 'Delete') + ' ' + snippet.trigger}
                    onClick={() =>
                      void update({ snippets: snippets.filter((other) => other !== snippet) })
                    }
                  >
                    {t('Sil', 'Delete')}
                  </button>
                </div>
              </div>
            ),
          )}
        </section>
      )}
    </>
  );
}
