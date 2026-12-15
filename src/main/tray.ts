import zlib from 'node:zlib';
import { app, Menu, Tray, nativeImage, type MenuItemConstructorOptions, type NativeImage } from 'electron';
import { formatAcceleratorForDisplay } from '../shared/hotkeys';
import type {
  AppSettings,
  AppTabId,
  CleanupTier,
  DictationMode,
  SpokenLanguage,
  TriggerMode,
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

  const bgR = activeRecording ? 224 : 28;
  const bgG = activeRecording ? 90 : 28;
  const bgB = activeRecording ? 58 : 26;

  const fgR = activeRecording ? 255 : 224;
  const fgG = activeRecording ? 255 : 90;
  const fgB = activeRecording ? 255 : 58;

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

function truncatePreview(text: string, maxLen = 34): string {
  const singleLine = text.replace(/\s+/g, ' ').trim();
  if (singleLine.length <= maxLen) return singleLine;
  return `${singleLine.slice(0, maxLen - 1)}…`;
}

function formatModeShort(settings: AppSettings): string {
  if (settings.mode === 'tr-to-en') return 'TR → EN';
  if (settings.sameLanguageSource === 'turkish') return 'Türkçe';
  if (settings.sameLanguageSource === 'english') return 'İngilizce';
  return 'Otomatik';
}

export function configureNativeApplicationMenu(callbacks: TrayCallbacks): void {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
    return;
  }

  const template: MenuItemConstructorOptions[] = [
    {
      label: app.name,
      submenu: [
        { role: 'about', label: 'Fısılda Hakkında' },
        { type: 'separator' },
        {
          label: 'Ayarlar…',
          accelerator: 'CmdOrCtrl+,',
          click: () => callbacks.onShowStudio('settings'),
        },
        { type: 'separator' },
        { role: 'hide', label: 'Fısılda’yı Gizle' },
        { role: 'hideOthers', label: 'Diğerlerini Gizle' },
        { role: 'unhide', label: 'Tümünü Göster' },
        { type: 'separator' },
        {
          label: 'Fısılda’dan Çık',
          accelerator: 'CmdOrCtrl+Q',
          click: () => callbacks.onQuit(),
        },
      ],
    },
    {
      label: 'Dikte',
      submenu: [
        {
          label: 'Dikteyi Başlat / Bitir',
          click: () => callbacks.onToggleDictation(),
        },
        {
          label: 'Aktif Dikteyi İptal Et',
          click: () => callbacks.onCancelDictation(),
        },
        {
          label: 'Son Dikteyi Kopyala',
          click: () => callbacks.onCopyLastDictation(),
        },
        { type: 'separator' },
        {
          label: 'Türkçe Konuş → İngilizce Yaz (TR → EN)',
          click: () => callbacks.onSelectModeAndLanguage('tr-to-en'),
        },
        {
          label: 'Aynı Dil — Türkçe',
          click: () => callbacks.onSelectModeAndLanguage('same-language', 'turkish'),
        },
        {
          label: 'Aynı Dil — İngilizce',
          click: () => callbacks.onSelectModeAndLanguage('same-language', 'english'),
        },
      ],
    },
    {
      label: 'Düzen',
      submenu: [
        { role: 'undo', label: 'Geri Al' },
        { role: 'redo', label: 'Yinele' },
        { type: 'separator' },
        { role: 'cut', label: 'Kes' },
        { role: 'copy', label: 'Kopyala' },
        { role: 'paste', label: 'Yapıştır' },
        { role: 'selectAll', label: 'Tümünü Seç' },
      ],
    },
    {
      label: 'Görünüm',
      submenu: [
        {
          label: 'Dikte Stüdyosu',
          accelerator: 'CmdOrCtrl+1',
          click: () => callbacks.onShowStudio('dictate'),
        },
        {
          label: 'Geçmiş',
          accelerator: 'CmdOrCtrl+2',
          click: () => callbacks.onShowStudio('history'),
        },
        {
          label: 'Yerel Modeller',
          accelerator: 'CmdOrCtrl+3',
          click: () => callbacks.onShowStudio('models'),
        },
        {
          label: 'Kısayollar ve Sistem',
          accelerator: 'CmdOrCtrl+4',
          click: () => callbacks.onShowStudio('settings'),
        },
      ],
    },
    {
      label: 'Pencere',
      submenu: [
        { role: 'minimize', label: 'Simge Durumuna Küçült' },
        { role: 'zoom', label: 'Yakınlaştır' },
        { role: 'close', label: 'Pencereyi Kapat' },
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
    const isListening = phase === 'listening';
    const isProcessing = phase === 'processing';
    const hotkeyDisplay = formatAcceleratorForDisplay(settings.hotkey, process.platform);
    const modeSwitchDisplay = formatAcceleratorForDisplay(
      settings.modeSwitchHotkey,
      process.platform,
    );

    try {
      const icon = createAppIconImage(isListening).resize({ width: 18, height: 18 });
      this.tray.setImage(icon);
      this.tray.setToolTip(
        isListening
          ? `Fısılda · Dinleniyor (${formatModeShort(settings)})`
          : isProcessing
            ? 'Fısılda · Çevrimdışı çözümleniyor…'
            : `Fısılda · Hazır (${formatModeShort(settings)} · ${hotkeyDisplay})`,
      );
    } catch {
      // ignore icon update error
    }

    const statusLabel = isListening
      ? `● Dinleniyor (${formatModeShort(settings)})…`
      : isProcessing
        ? '● Çevrimdışı Çözümleniyor…'
        : `● Hazır · ${formatModeShort(settings)} (${hotkeyDisplay})`;

    const triggerItems: Array<[TriggerMode, string]> = [
      ['hybrid', 'Hibrit (Basılı Tut veya Kısa Bas)'],
      ['hold', 'Bas-Konuş (Basılı Tut)'],
      ['toggle', 'Aç / Kapat (Tek Tuşla Başlat / Bitir)'],
    ];

    const cleanupItems: Array<[CleanupTier, string]> = [
      ['rules-only', 'Anlık Akıllı Kurallar (<1 ms)'],
      ['rules-and-llm', 'Akıllı Kurallar + Yerel Qwen LLM'],
      ['off', 'Kapalı (Ham Whisper Çıktısı)'],
    ];

    const template: MenuItemConstructorOptions[] = [
      {
        label: statusLabel,
        enabled: false,
      },
      { type: 'separator' },
      {
        label: isListening
          ? `Bitir ve Yazdır (${hotkeyDisplay})`
          : isProcessing
            ? 'Çevrimdışı Çözümleniyor…'
            : `Dikteyi Başlat (${hotkeyDisplay})`,
        enabled: !isProcessing,
        click: () => this.callbacks.onToggleDictation(),
      },
      ...(isListening
        ? ([
            {
              label: 'Dikteyi İptal Et (Esc)',
              click: () => this.callbacks.onCancelDictation(),
            },
          ] satisfies MenuItemConstructorOptions[])
        : []),
      {
        label: lastDictationText
          ? `Son Dikteyi Kopyala: "${truncatePreview(lastDictationText)}"`
          : 'Son Dikteyi Kopyala (henüz kayıt yok)',
        enabled: Boolean(lastDictationText),
        click: () => this.callbacks.onCopyLastDictation(),
      },
      { type: 'separator' },
      {
        label: `Mod ve Dil (${modeSwitchDisplay})`,
        enabled: false,
      },
      {
        label: 'Türkçe Konuş → İngilizce Yaz (TR → EN)',
        type: 'radio',
        checked: settings.mode === 'tr-to-en',
        click: () => this.callbacks.onSelectModeAndLanguage('tr-to-en'),
      },
      {
        label: 'Aynı Dil — Türkçe (TR)',
        type: 'radio',
        checked: settings.mode === 'same-language' && settings.sameLanguageSource === 'turkish',
        click: () => this.callbacks.onSelectModeAndLanguage('same-language', 'turkish'),
      },
      {
        label: 'Aynı Dil — İngilizce (EN)',
        type: 'radio',
        checked: settings.mode === 'same-language' && settings.sameLanguageSource === 'english',
        click: () => this.callbacks.onSelectModeAndLanguage('same-language', 'english'),
      },
      {
        label: 'Aynı Dil — Otomatik Algıla',
        type: 'radio',
        checked: settings.mode === 'same-language' && settings.sameLanguageSource === 'auto',
        click: () => this.callbacks.onSelectModeAndLanguage('same-language', 'auto'),
      },
      { type: 'separator' },
      {
        label: 'Tetikleme Modu',
        submenu: triggerItems.map(([mode, label]) => ({
          label,
          type: 'radio' as const,
          checked: settings.triggerMode === mode,
          click: () => this.callbacks.onUpdatePatch({ triggerMode: mode }),
        })),
      },
      {
        label: 'Akıllı Metin Temizleme',
        submenu: cleanupItems.map(([tier, label]) => ({
          label,
          type: 'radio' as const,
          checked: settings.cleanupTier === tier,
          click: () => this.callbacks.onUpdatePatch({ cleanupTier: tier }),
        })),
      },
      {
        label: 'Odaktaki Uygulamaya Otomatik Yapıştır',
        type: 'checkbox',
        checked: settings.autoPaste,
        click: () => this.callbacks.onUpdatePatch({ autoPaste: !settings.autoPaste }),
      },
      { type: 'separator' },
      {
        label: 'Dikte Stüdyosunu Aç',
        click: () => this.callbacks.onShowStudio('dictate'),
      },
      {
        label: 'Dikte Geçmişi',
        click: () => this.callbacks.onShowStudio('history'),
      },
      {
        label: 'Yerel Modeller',
        click: () => this.callbacks.onShowStudio('models'),
      },
      {
        label: 'Kısayollar ve Ayarlar…',
        click: () => this.callbacks.onShowStudio('settings'),
      },
      { type: 'separator' },
      {
        label: 'Fısılda’dan Çık',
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
