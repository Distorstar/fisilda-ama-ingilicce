import type { ReactNode } from 'react';
import type { AppSettings, AppTabId, SystemCapabilities } from '../../../shared/types';
import { formatAcceleratorForDisplay } from '../../../shared/hotkeys';
import type { SetupIssueId } from '../../../shared/setup';
import type { SettingsPanelId } from './SettingsPanel';
import { useText } from './Ui';

interface Props {
  issues: SetupIssueId[];
  caps: SystemCapabilities;
  settings: AppSettings;
  open: (tab: AppTabId, panel?: SettingsPanelId) => void;
  refresh: () => Promise<void>;
}

export function SetupCard({ issues, caps, settings, open, refresh }: Props) {
  const t = useText();
  const request = async (kind: 'microphone' | 'accessibility') => {
    await window.sozyaz.requestPermissions(kind);
    await refresh();
  };
  const check = (
    <button className="btn" onClick={() => void refresh()}>
      {t('Yeniden denetle', 'Check again')}
    </button>
  );
  const rows: Record<SetupIssueId, () => [string, ReactNode]> = {
    microphone: () =>
      caps.micAccessStatus === 'not-determined'
        ? [
            t('Mikrofon izni henüz verilmedi.', 'Microphone access has not been granted yet.'),
            <button className="btn" onClick={() => void request('microphone')}>
              {t('İzin ver', 'Allow')}
            </button>,
          ]
        : [
            t(
              'Mikrofon izni reddedildi. Sistem Ayarları → Gizlilik ve Güvenlik → Mikrofon bölümünden Sözyaz’a izin verin.',
              'Microphone access was denied. Allow Sözyaz under System Settings → Privacy & Security → Microphone.',
            ),
            check,
          ],
    accessibility: () => [
      t(
        'Genel kısayol ve otomatik yapıştırma için Erişilebilirlik izni gerekir. İzin verdikten sonra kısayol için Sözyaz’ı yeniden başlatın.',
        'The global shortcut and auto-paste need Accessibility permission. After granting it, restart Sözyaz to activate the shortcut.',
      ),
      <button className="btn" onClick={() => void request('accessibility')}>
        {t('İzin ver', 'Allow')}
      </button>,
    ],
    hotkey: () => [
      caps.platform === 'darwin' && caps.accessibilityTrusted && !caps.uiohookActive
        ? t(
            'Erişilebilirlik izni verildi. Genel kısayolun etkinleşmesi için Sözyaz’ı yeniden başlatın.',
            'Accessibility access is granted. Restart Sözyaz to activate the global shortcut.',
          )
        : t(
            'Genel kısayol kullanılamıyor. Karalamada düğmeyle dikte edebilirsiniz.',
            'Global shortcut unavailable. You can still dictate in Scratchpad with the button.',
          ),
      <button className="btn" onClick={() => open('settings', 'shortcuts')}>
        {t('Kısayolu değiştir', 'Change shortcut')}
      </button>,
    ],
    paste: () => [
      t(
        'Yapıştırma aracı bulunamadı. Dikte yalnızca panoya kopyalanır.',
        'No paste tool found. Dictations are only copied to the clipboard.',
      ) +
        (caps.displayServer === 'wayland'
          ? t(' Wayland için wtype veya ydotool kurun.', ' Install wtype or ydotool for Wayland.')
          : t(' X11 için xdotool kurun.', ' Install xdotool for X11.')),
      check,
    ],
    quickKeys: () => [
      t('Bazı kısayollar kullanılamıyor: ', 'Some shortcuts are unavailable: ') +
        (caps.unavailableShortcuts ?? [])
          .map((key) => formatAcceleratorForDisplay(settings[key], caps.platform))
          .join(', '),
      <button className="btn" onClick={() => open('settings', 'shortcuts')}>
        {t('Kısayolları aç', 'Open shortcuts')}
      </button>,
    ],
  };
  return (
    <section className="card setup" aria-labelledby="setup-title">
      <h2 id="setup-title">{t('Kurulum durumu', 'Setup status')}</h2>
      <ul>
        {issues.map((id) => {
          const [text, action] = rows[id]();
          return (
            <li key={id} className="setting" data-issue={id}>
              <p>{text}</p>
              {action}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
