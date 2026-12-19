import { readSettings, validHistory } from './validation';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DEFAULT_SETTINGS, type AppSettings, type HistoryEntry } from '../shared/types';

const MAX_HISTORY_ENTRIES = 200;
const CURRENT_SCHEMA_VERSION = 2;

const LEGACY_V1_HOTKEY = 'CommandOrControl+Shift+Space';
const LEGACY_V1_MODE_HOTKEY = 'CommandOrControl+Shift+M';

interface PersistedSettingsFile extends Partial<AppSettings> {
  _schemaVersion?: number;
}

export class AppStore {
  private readonly settingsPath: string;
  private readonly historyPath: string;
  private settings: AppSettings = { ...DEFAULT_SETTINGS };
  private history: HistoryEntry[] = [];
  private loaded = false;
  private writeQueue: Promise<void> = Promise.resolve();
  private writeSeq = 0;

  constructor(userDataDir: string) {
    this.settingsPath = path.join(userDataDir, 'settings.json');
    this.historyPath = path.join(userDataDir, 'history.json');
  }

  public async load(): Promise<void> {
    if (this.loaded) return;

    await fs.mkdir(path.dirname(this.settingsPath), { recursive: true });

    try {
      const raw = await fs.readFile(this.settingsPath, 'utf-8');
      const parsed = JSON.parse(raw) as PersistedSettingsFile;
      const version = parsed._schemaVersion ?? 1;
      const { _schemaVersion: _ignored, ...cleanSettings } = parsed;

      let merged = readSettings(cleanSettings, DEFAULT_SETTINGS, false);
      let needsMigrationWrite = false;

      if (version < CURRENT_SCHEMA_VERSION) {
        if (merged.hotkey === LEGACY_V1_HOTKEY) {
          merged = { ...merged, hotkey: DEFAULT_SETTINGS.hotkey };
        }
        if (merged.modeSwitchHotkey === LEGACY_V1_MODE_HOTKEY) {
          merged = { ...merged, modeSwitchHotkey: DEFAULT_SETTINGS.modeSwitchHotkey };
        }
        needsMigrationWrite = true;
      }

      this.settings = merged;
      if (needsMigrationWrite) {
        await this.enqueueWrite(this.settingsPath, {
          ...this.settings,
          _schemaVersion: CURRENT_SCHEMA_VERSION,
        });
      }
    } catch {
      this.settings = { ...DEFAULT_SETTINGS };
      await this.enqueueWrite(this.settingsPath, {
        ...this.settings,
        _schemaVersion: CURRENT_SCHEMA_VERSION,
      });
    }

    try {
      const rawHist = await fs.readFile(this.historyPath, 'utf-8');
      const parsedHist = JSON.parse(rawHist) as HistoryEntry[];
      this.history = Array.isArray(parsedHist) ? parsedHist.filter(validHistory).slice(0, MAX_HISTORY_ENTRIES) : [];
    } catch {
      this.history = [];
    }

    this.loaded = true;
  }

  private enqueueWrite(targetPath: string, data: unknown): Promise<void> {
    const next = this.writeQueue.then(
      () => this.atomicWrite(targetPath, data),
      () => this.atomicWrite(targetPath, data),
    );
    this.writeQueue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  private async atomicWrite(targetPath: string, data: unknown): Promise<void> {
    const seq = ++this.writeSeq;
    const tmpPath = `${targetPath}.tmp-${process.pid}-${Date.now()}-${seq}`;
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    try {
      await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), { mode: 0o600, flag: 'wx' });
      await fs.rename(tmpPath, targetPath);
    } finally {
      await fs.rm(tmpPath, { force: true }).catch(() => undefined);
    }
  }

  public getSettings(): AppSettings {
    return { ...this.settings };
  }

  public async updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    await this.load();
    this.settings = readSettings(patch, this.settings);
    await this.enqueueWrite(this.settingsPath, {
      ...this.settings,
      _schemaVersion: CURRENT_SCHEMA_VERSION,
    });
    return this.getSettings();
  }

  public async resetSettings(): Promise<AppSettings> {
    await this.load();
    this.settings = { ...DEFAULT_SETTINGS };
    await this.enqueueWrite(this.settingsPath, {
      ...this.settings,
      _schemaVersion: CURRENT_SCHEMA_VERSION,
    });
    return this.getSettings();
  }

  public getHistory(): HistoryEntry[] {
    return [...this.history];
  }

  public async addHistoryEntry(entry: HistoryEntry): Promise<HistoryEntry[]> {
    await this.load();
    this.history = [entry, ...this.history].slice(0, MAX_HISTORY_ENTRIES);
    await this.enqueueWrite(this.historyPath, this.history);
    return this.getHistory();
  }

  public async deleteHistoryItem(id: string): Promise<HistoryEntry[]> {
    await this.load();
    this.history = this.history.filter((item) => item.id !== id);
    await this.enqueueWrite(this.historyPath, this.history);
    return this.getHistory();
  }

  public async clearHistory(): Promise<HistoryEntry[]> {
    await this.load();
    this.history = [];
    await this.enqueueWrite(this.historyPath, this.history);
    return [];
  }
}
