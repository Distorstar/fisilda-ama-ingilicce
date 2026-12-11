import zlib from 'node:zlib';
import { Menu, Tray, nativeImage, type NativeImage } from 'electron';
import type { AppSettings, DictationMode } from '../shared/types';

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
  onShowStudio: () => void;
  onToggleMode: (mode: DictationMode) => void;
  onToggleDictation: () => void;
  onQuit: () => void;
}

export class AppTray {
  private tray: Tray | null = null;
  private readonly callbacks: TrayCallbacks;

  constructor(callbacks: TrayCallbacks) {
    this.callbacks = callbacks;
  }

  public init(settings: AppSettings): void {
    try {
      const icon = createAppIconImage(false).resize({ width: 18, height: 18 });
      this.tray = new Tray(icon);
      this.tray.setToolTip('Fısılda · Offline Voice Dictation');
      this.tray.on('click', () => this.callbacks.onShowStudio());
      this.refresh(settings, false);
    } catch {
      this.tray = null;
    }
  }

  public refresh(settings: AppSettings, isListening: boolean): void {
    if (!this.tray) return;

    try {
      const icon = createAppIconImage(isListening).resize({ width: 18, height: 18 });
      this.tray.setImage(icon);
    } catch {
      // ignore icon update error
    }

    const menu = Menu.buildFromTemplate([
      {
        label: 'Open Fısılda Studio',
        click: () => this.callbacks.onShowStudio(),
      },
      { type: 'separator' },
      {
        label: isListening ? 'Stop Dictation' : 'Start Dictation',
        click: () => this.callbacks.onToggleDictation(),
      },
      { type: 'separator' },
      {
        label: 'Mode: Speak Turkish → Write English',
        type: 'radio',
        checked: settings.mode === 'tr-to-en',
        click: () => this.callbacks.onToggleMode('tr-to-en'),
      },
      {
        label: 'Mode: Same Language',
        type: 'radio',
        checked: settings.mode === 'same-language',
        click: () => this.callbacks.onToggleMode('same-language'),
      },
      { type: 'separator' },
      {
        label: 'Quit Fısılda',
        click: () => this.callbacks.onQuit(),
      },
    ]);

    this.tray.setContextMenu(menu);
  }

  public destroy(): void {
    if (this.tray) {
      this.tray.destroy();
      this.tray = null;
    }
  }
}
