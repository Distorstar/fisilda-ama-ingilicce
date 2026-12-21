import { textFor } from '../shared/text';
import zlib from 'node:zlib';
import {
  Menu,
  Tray,
  nativeImage,
  type MenuItemConstructorOptions,
  type NativeImage,
} from 'electron';
import { formatAcceleratorForDisplay } from '../shared/hotkeys';
import type {
  AppSettings,
  AppTabId,
  CleanupTier,
  DictationMode,
  SpokenLanguage,
  TriggerMode,
  UiLanguage,
} from '../shared/types';

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

/**
 * Generates a crisp 32x32 PNG waveform capsule icon in pure TypeScript without external binary assets.
 */
export function createAppIconImage(activeRecording = false): NativeImage {
  const size = 32;
  const raw = Buffer.alloc((size * 4 + 1) * size);

  const bgR = activeRecording ? 200 : 22;
  const bgG = activeRecording ? 65 : 26;
  const bgB = activeRecording ? 82 : 32;

  const fgR = activeRecording ? 255 : 130;
  const fgG = activeRecording ? 255 : 234;
  const fgB = activeRecording ? 255 : 208;

  const bars = [
    { x0: 7, x1: 9, y0: 13, y1: 19 },
    { x0: 11, x1: 13, y0: 9, y1: 23 },
    { x0: 15, x1: 17, y0: 6, y1: 26 },
    { x0: 19, x1: 21, y0: 10, y1: 22 },
    { x0: 23, x1: 25, y0: 13, y1: 19 },
  ];

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter byte
    for (let x = 0; x < size; x++) {
      const dx = x - 15.5;
      const dy = y - 15.5;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const idx = rowStart + 1 + x * 4;

      if (dist > 14.5) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
        continue;
      }

      const inBar = bars.some((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1);
      if (inBar) {
        raw[idx] = fgR;
        raw[idx + 1] = fgG;
        raw[idx + 2] = fgB;
        raw[idx + 3] = 255;
      } else {
        raw[idx] = bgR;
        raw[idx + 1] = bgG;
        raw[idx + 2] = bgB;
        raw[idx + 3] = 255;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);

  return nativeImage.createFromBuffer(png);
}

export interface TrayCallbacks {
  onShowStudio: (tab?: AppTabId) => void;
  onSelectModeAndLanguage: (mode: DictationMode, sameLanguageSource?: SpokenLanguage) => void;
  onUpdatePatch: (patch: Partial<AppSettings>) => void;
  onToggleDictation: () => void;
  onCancelDictation: () => void;
  onCopyLastDictation: () => void;
  onQuit: () => void;
}

export interface TrayStateSnapshot {
  settings: AppSettings;
  phase: 'idle' | 'listening' | 'processing';
  lastDictationText?: string;
}

function formatModeShort(settings: AppSettings): string {
  const t = textFor(settings.uiLanguage);
  if (settings.mode === 'tr-to-en') return 'TR → EN';
  if (settings.sameLanguageSource === 'turkish') return t('Türkçe', 'Turkish');
  if (settings.sameLanguageSource === 'english') return t('İngilizce', 'English');
  return t('Otomatik', 'Automatic');
}

export function configureNativeApplicationMenu(
  callbacks: TrayCallbacks,
  language: UiLanguage,
): void {
  const t = textFor(language);
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
    return;
  }

  const template: MenuItemConstructorOptions[] = [
    {
      label: 'Sözyaz',
      submenu: [
        { role: 'about', label: t('Sözyaz Hakkında', 'About Sözyaz') },
        { type: 'separator' },
        {
          label: t('Ayarlar…', 'Settings…'),
          accelerator: 'CmdOrCtrl+,',
          click: () => callbacks.onShowStudio('settings'),
        },
        { type: 'separator' },
        { role: 'hide', label: t('Sözyaz’ı Gizle', 'Hide Sözyaz') },
        { role: 'hideOthers', label: t('Diğerlerini Gizle', 'Hide Others') },
        { role: 'unhide', label: t('Tümünü Göster', 'Show All') },
        { type: 'separator' },
        {
          label: t('Sözyaz’dan Çık', 'Quit Sözyaz'),
          accelerator: 'CmdOrCtrl+Q',
          click: () => callbacks.onQuit(),
        },
      ],
    },
    {
      label: t('Dikte', 'Dictation'),
      submenu: [
        {
          label: t('Dikteyi Başlat / Bitir', 'Start or Finish Dictation'),
          click: () => callbacks.onToggleDictation(),
        },
        {
          label: t('Aktif Dikteyi İptal Et', 'Cancel Dictation'),
          click: () => callbacks.onCancelDictation(),
        },
        {
          label: t('Son Dikteyi Kopyala', 'Copy Last Dictation'),
          click: () => callbacks.onCopyLastDictation(),
        },
        { type: 'separator' },
        {
          label: t(
            'Türkçe Konuş → İngilizce Yaz (TR → EN)',
            'Speak Turkish → Write English (TR → EN)',
          ),
          click: () => callbacks.onSelectModeAndLanguage('tr-to-en'),
        },
        {
          label: t('Aynı Dil — Türkçe', 'Same Language — Turkish'),
          click: () => callbacks.onSelectModeAndLanguage('same-language', 'turkish'),
        },
        {
          label: t('Aynı Dil — İngilizce', 'Same Language — English'),
          click: () => callbacks.onSelectModeAndLanguage('same-language', 'english'),
        },
      ],
    },
    {
      label: t('Düzen', 'Edit'),
      submenu: [
        { role: 'undo', label: t('Geri Al', 'Undo') },
        { role: 'redo', label: t('Yinele', 'Redo') },
        { type: 'separator' },
        { role: 'cut', label: t('Kes', 'Cut') },
        { role: 'copy', label: t('Kopyala', 'Copy') },
        { role: 'paste', label: t('Yapıştır', 'Paste') },
        { role: 'selectAll', label: t('Tümünü Seç', 'Select All') },
      ],
    },
    {
      label: t('Görünüm', 'View'),
      submenu: [
        {
          label: t('Dikte Stüdyosu', 'Dictation Studio'),
          accelerator: 'CmdOrCtrl+1',
          click: () => callbacks.onShowStudio('dictate'),
        },
        {
          label: t('Geçmiş', 'History'),
          accelerator: 'CmdOrCtrl+2',
          click: () => callbacks.onShowStudio('history'),
        },
        {
          label: t('Yerel Modeller', 'Local Models'),
          accelerator: 'CmdOrCtrl+3',
          click: () => callbacks.onShowStudio('models'),
        },
        {
          label: t('Kısayollar ve Sistem', 'Shortcuts and System'),
          accelerator: 'CmdOrCtrl+4',
          click: () => callbacks.onShowStudio('settings'),
        },
        {
          label: t('Profiller', 'Profiles'),
          accelerator: 'CmdOrCtrl+5',
          click: () => callbacks.onShowStudio('profiles'),
        },
      ],
    },
    {
      label: t('Pencere', 'Window'),
      submenu: [
        { role: 'minimize', label: t('Simge Durumuna Küçült', 'Minimize') },
        { role: 'zoom', label: t('Yakınlaştır', 'Zoom') },
        { role: 'close', label: t('Pencereyi Kapat', 'Close Window') },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

export class AppTray {
  private tray: Tray | null = null;
  private readonly callbacks: TrayCallbacks;

  constructor(callbacks: TrayCallbacks) {
    this.callbacks = callbacks;
  }

  get available() {
    return Boolean(this.tray);
  }

  public init(snapshot: TrayStateSnapshot): void {
    try {
      const icon = createAppIconImage(false).resize({ width: 18, height: 18 });
      this.tray = new Tray(icon);
      this.tray.on('click', () => this.callbacks.onShowStudio());
      this.refresh(snapshot);
    } catch {
      this.tray = null;
    }
  }

  public refresh(snapshot: TrayStateSnapshot): void {
    if (!this.tray) return;

    const { settings, phase, lastDictationText } = snapshot;
    const t = textFor(settings.uiLanguage);
    const isListening = phase === 'listening';
    const isProcessing = phase === 'processing';
    const hotkeyDisplay = formatAcceleratorForDisplay(
      settings.hotkey,
      process.platform,
      settings.uiLanguage,
    );
    const modeSwitchDisplay = formatAcceleratorForDisplay(
      settings.modeSwitchHotkey,
      process.platform,
      settings.uiLanguage,
    );

    try {
      const icon = createAppIconImage(isListening).resize({ width: 18, height: 18 });
      this.tray.setImage(icon);
      this.tray.setToolTip(
        isListening
          ? `Sözyaz · ${t('Dinleniyor', 'Listening')} (${formatModeShort(settings)})`
          : isProcessing
            ? t('Sözyaz · Çevrimdışı çözümleniyor…', 'Sözyaz · Processing offline…')
            : `Sözyaz · ${t('Hazır', 'Ready')} (${formatModeShort(settings)} · ${hotkeyDisplay})`,
      );
    } catch {
      // ignore icon update error
    }

    const statusLabel = isListening
      ? `● ${t('Dinleniyor', 'Listening')} (${formatModeShort(settings)})…`
      : isProcessing
        ? t('● Çevrimdışı Çözümleniyor…', '● Processing offline…')
        : `● ${t('Hazır', 'Ready')} · ${formatModeShort(settings)} (${hotkeyDisplay})`;

    const triggerItems: Array<[TriggerMode, string]> = [
      ['hybrid', t('Hibrit (Basılı Tut veya Kısa Bas)', 'Hybrid (Hold or Tap)')],
      ['hold', t('Bas-Konuş (Basılı Tut)', 'Push to Talk (Hold)')],
      ['toggle', t('Aç / Kapat (Tek Tuşla Başlat / Bitir)', 'Toggle (Tap to Start or Finish)')],
    ];

    const cleanupItems: Array<[CleanupTier, string]> = [
      ['rules-only', t('Akıllı kurallar', 'Smart rules')],
      ['rules-and-llm', t('Akıllı Kurallar + Yerel Qwen LLM', 'Smart Rules + Local Qwen')],
      ['off', t('Kapalı (Ham Whisper Çıktısı)', 'Off (Raw Whisper Output)')],
    ];

    const template: MenuItemConstructorOptions[] = [
      {
        label: statusLabel,
        enabled: false,
      },
      { type: 'separator' },
      {
        label: isListening
          ? `${t('Bitir ve Yazdır', 'Finish')} (${hotkeyDisplay})`
          : isProcessing
            ? t('Çevrimdışı Çözümleniyor…', 'Processing offline…')
            : `${t('Dikteyi Başlat', 'Start Dictation')} (${hotkeyDisplay})`,
        enabled: !isProcessing,
        click: () => this.callbacks.onToggleDictation(),
      },
      ...(isListening || isProcessing
        ? ([
            {
              label: t('Dikteyi İptal Et (Esc)', 'Cancel Dictation (Esc)'),
              click: () => this.callbacks.onCancelDictation(),
            },
          ] satisfies MenuItemConstructorOptions[])
        : []),
      {
        label: lastDictationText
          ? t('Son Dikteyi Kopyala', 'Copy Last Dictation')
          : t('Son Dikteyi Kopyala (henüz kayıt yok)', 'Copy Last Dictation (no entries)'),
        enabled: Boolean(lastDictationText),
        click: () => this.callbacks.onCopyLastDictation(),
      },
      { type: 'separator' },
      {
        label: t('Profil', 'Profile'),
        enabled: !isListening && !isProcessing,
        submenu: [
          ...[
            { id: 'auto', name: t('Uygulamaya göre', 'By application') },
            { id: 'default', name: t('Genel ayarlar', 'Global settings') },
            ...settings.profiles,
          ].map((p) => ({
            type: 'radio' as const,
            label: p.name.replaceAll('&', '&&'),
            checked: p.id === settings.profileId,
            click: () => this.callbacks.onUpdatePatch({ profileId: p.id }),
          })),
          { type: 'separator' },
          {
            label: t('Profilleri yönet', 'Manage profiles'),
            click: () => this.callbacks.onShowStudio('profiles'),
          },
        ],
      },
      {
        label: `${t('Mod ve Dil', 'Mode and Language')} (${modeSwitchDisplay})`,
        enabled: false,
      },
      {
        label: t(
          'Türkçe Konuş → İngilizce Yaz (TR → EN)',
          'Speak Turkish → Write English (TR → EN)',
        ),
        type: 'radio',
        enabled: !isListening && !isProcessing,
        checked: settings.mode === 'tr-to-en',
        click: () => this.callbacks.onSelectModeAndLanguage('tr-to-en'),
      },
      {
        label: t('Aynı Dil — Türkçe (TR)', 'Same Language — Turkish (TR)'),
        type: 'radio',
        enabled: !isListening && !isProcessing,
        checked: settings.mode === 'same-language' && settings.sameLanguageSource === 'turkish',
        click: () => this.callbacks.onSelectModeAndLanguage('same-language', 'turkish'),
      },
      {
        label: t('Aynı Dil — İngilizce (EN)', 'Same Language — English (EN)'),
        type: 'radio',
        enabled: !isListening && !isProcessing,
        checked: settings.mode === 'same-language' && settings.sameLanguageSource === 'english',
        click: () => this.callbacks.onSelectModeAndLanguage('same-language', 'english'),
      },
      {
        label: t('Aynı Dil — Otomatik Algıla', 'Same Language — Auto-detect'),
        type: 'radio',
        enabled: !isListening && !isProcessing,
        checked: settings.mode === 'same-language' && settings.sameLanguageSource === 'auto',
        click: () => this.callbacks.onSelectModeAndLanguage('same-language', 'auto'),
      },
      { type: 'separator' },
      {
        label: t('Tetikleme Modu', 'Shortcut Behavior'),
        enabled: !isListening && !isProcessing,
        submenu: triggerItems.map(([mode, label]) => ({
          label,
          type: 'radio' as const,
          checked: settings.triggerMode === mode,
          click: () => this.callbacks.onUpdatePatch({ triggerMode: mode }),
        })),
      },
      {
        label: t('Akıllı Metin Temizleme', 'Text Cleanup'),
        enabled: !isListening && !isProcessing,
        submenu: cleanupItems.map(([tier, label]) => ({
          label,
          type: 'radio' as const,
          checked: settings.cleanupTier === tier,
          click: () => this.callbacks.onUpdatePatch({ cleanupTier: tier }),
        })),
      },
      {
        label: t('Odaktaki Uygulamaya Otomatik Yapıştır', 'Auto-Paste Into Focused App'),
        enabled: !isListening && !isProcessing,
        type: 'checkbox',
        checked: settings.autoPaste,
        click: () => this.callbacks.onUpdatePatch({ autoPaste: !settings.autoPaste }),
      },
      { type: 'separator' },
      {
        label: t('Dikte Stüdyosunu Aç', 'Open Dictation Studio'),
        click: () => this.callbacks.onShowStudio('dictate'),
      },
      {
        label: t('Dikte Geçmişi', 'Dictation History'),
        click: () => this.callbacks.onShowStudio('history'),
      },
      {
        label: t('Yerel Modeller', 'Local Models'),
        click: () => this.callbacks.onShowStudio('models'),
      },
      {
        label: t('Kısayollar ve Ayarlar…', 'Shortcuts and Settings…'),
        click: () => this.callbacks.onShowStudio('settings'),
      },
      { type: 'separator' },
      {
        label: t('Sözyaz’dan Çık', 'Quit Sözyaz'),
        click: () => this.callbacks.onQuit(),
      },
    ];

    this.tray.setContextMenu(Menu.buildFromTemplate(template));
  }

  public destroy(): void {
    if (this.tray) {
      this.tray.destroy();
      this.tray = null;
    }
  }
}
