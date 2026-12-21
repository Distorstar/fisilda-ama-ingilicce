import { useState } from 'react';
import type { AppSettings, ProfileSettings } from '../../../shared/types';
import { InstructionsField } from './InstructionsField';
import { useText } from './Ui';
import { PromptFrame } from './PromptFrame';

export const editorNames = { qwen: 'Qwen', ollama: 'Ollama', lmstudio: 'LM Studio' };

export function OutputOptions({
  value,
  change,
  disabled,
  mac,
  profile = false,
  restore,
  globalFrame = false,
}: {
  value: ProfileSettings;
  change: (p: Partial<ProfileSettings>) => void;
  disabled: boolean;
  mac: boolean;
  profile?: boolean;
  restore: boolean;
  globalFrame?: boolean;
}) {
  const t = useText();
  const label = t('Yapay zekâ için düzenleme talimatları', 'AI editing instructions');
  const placeholder = t(
    'Örn. Teknik terimleri koru. Kısa, doğrudan cümleler kullan.',
    'Keep technical terms intact. Use short, direct sentences.',
  );
  return (
    <div className="output-options">
      <label className="inline">
        <input
          type="checkbox"
          checked={value.structure}
          onChange={(e) => change({ structure: e.target.checked })}
          disabled={disabled}
        />
        {t(
          'İstem üslubunda uzun metinleri bölümlere ayır',
          'Group longer prompts into sections in AI prompt tone',
        )}
      </label>
      <p>
        {t(
          'En az üç cümle varsa amaç, gereksinimler ve kısıtlar ayrı yazılır.',
          'From three sentences, separate the objective, requirements and constraints.',
        )}
      </p>
      <label className="instructions">
        {profile ? (
          <>
            {label}
            <textarea
              maxLength={1000}
              disabled={disabled}
              defaultValue={value.instructions}
              placeholder={placeholder}
              onChange={(e) => change({ instructions: e.target.value })}
            />
          </>
        ) : (
          <InstructionsField
            label={label}
            value={value.instructions}
            disabled={disabled}
            placeholder={placeholder}
            change={(instructions) => change({ instructions })}
          />
        )}
      </label>
      <p>
        {t(
          'Yalnızca yapay zekâ ile temizleme açıkken kullanılır.',
          'Used only when AI cleanup is enabled.',
        )}
      </p>
      <div className="fields">
        <label>
          {t('Yapıştırma tuşları', 'Paste keys')}
          <select
            value={value.pasteMethod}
            disabled={disabled || !value.autoPaste}
            onChange={(e) =>
              change({ pasteMethod: e.target.value as ProfileSettings['pasteMethod'] })
            }
          >
            <option value="default">{mac ? '⌘ V' : 'Ctrl + V'}</option>
            <option value="shift-v">{mac ? '⌘ Shift + V' : 'Ctrl + Shift + V'}</option>
            {!mac && <option value="insert">Shift + Insert</option>}
          </select>
        </label>
        <label>
          {t('Panoyu geri yükleme gecikmesi', 'Clipboard restore delay')}
          <select
            value={value.restoreDelay}
            disabled={disabled || !value.autoPaste || !restore}
            onChange={(e) => change({ restoreDelay: Number(e.target.value) })}
          >
            {[150, 350, 700, 1200, 2000].map((n) => (
              <option value={n} key={n}>
                {n} ms
              </option>
            ))}
          </select>
        </label>
      </div>
      {!restore && (
        <p>
          {t(
            'Gecikmeyi değiştirmek için gizlilik ayarlarında pano geri yüklemeyi açın.',
            'Enable clipboard restoration in Privacy to adjust the delay.',
          )}
        </p>
      )}
      <PromptFrame
        value={value}
        change={change}
        disabled={disabled}
        profile={profile}
        globalFrame={globalFrame}
      />
    </div>
  );
}

export function EditorOptions({
  settings,
  update,
  busy,
}: {
  settings: AppSettings;
  update: (patch: Partial<AppSettings>) => Promise<void>;
  busy: boolean;
}) {
  const t = useText();
  const [model, setModel] = useState(settings.editorModel);
  const [invalid, setInvalid] = useState(false);
  return (
    <section className="card">
      <h2>{t('Yerel yapay zekâ', 'Local AI editor')}</h2>
      <p>
        {t(
          'Komut modunda ve Üslup sayfasında temizlemeyi Orta yaptığınızda kullanılır.',
          'Used by command mode, and when auto cleanup is set to Medium under Style.',
        )}
      </p>
      <div className="fields">
        <label>
          {t('Düzenleyici', 'Editor')}
          <select
            id="editor-provider"
            disabled={busy}
            value={settings.editor}
            onChange={(e) => void update({ editor: e.target.value as AppSettings['editor'] })}
          >
            {Object.entries(editorNames).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {settings.editor !== 'qwen' && (
          <label>
            {t('Yerel model adı', 'Local model ID')}
            <input
              id="local-model"
              disabled={busy}
              maxLength={120}
              value={model}
              onChange={(e) => {
                setModel(e.target.value);
                setInvalid(false);
              }}
            />
          </label>
        )}
      </div>
      {settings.editor !== 'qwen' && (
        <>
          <p className="endpoint">
            {'127.0.0.1:' + (settings.editor === 'ollama' ? '11434' : '1234')} ·{' '}
            {t(
              'Sunucuyu başlatın ve yüklü model adını girin. Yalnızca metin ve talimatlar bu sunucuya gönderilir. Çevrimdışı kullanım için yerel bir model seçin.',
              'Start the server and enter an installed model ID. Only text and instructions go to this server. Choose an offline model to keep them local.',
            )}
          </p>
          {model !== settings.editorModel && (
            <div className="row">
              <button
                className="btn primary"
                disabled={busy || !model.trim()}
                onClick={async () => {
                  try {
                    await update({ editorModel: model.trim() });
                    setModel(model.trim());
                  } catch {
                    setInvalid(true);
                  }
                }}
              >
                {t('Model adını kaydet', 'Save model ID')}
              </button>
              {invalid && (
                <p className="red" role="alert">
                  {t('Geçerli bir yerel model adı girin.', 'Enter a valid local model ID.')}
                </p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
