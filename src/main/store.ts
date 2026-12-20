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
        await this.persistSettings(this.settings);
      }
    } catch {
      this.settings = { ...DEFAULT_SETTINGS };
      await this.persistSettings(this.settings);
    }

    try {
      const rawHist = await fs.readFile(this.historyPath, 'utf-8');
      const parsedHist = JSON.parse(rawHist) as HistoryEntry[];
      this.history = Array.isArray(parsedHist)
        ? parsedHist.filter(validHistory).slice(0, MAX_HISTORY_ENTRIES)
        : [];
    } catch {
      this.history = [];
    }

    this.loaded = true;
  }

  // Compute a change against the last successful write. Failed writes must
  // never surface as saved preferences or reappear in a later history file.
  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.writeQueue.then(task);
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

  private async persistSettings(next: AppSettings): Promise<AppSettings> {
    await this.atomicWrite(this.settingsPath, { ...next, _schemaVersion: CURRENT_SCHEMA_VERSION });
    this.settings = next;
    return this.getSettings();
  }

  public async updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    await this.load();
    return this.enqueue(() => this.persistSettings(readSettings(patch, this.settings)));
  }

  public async resetSettings(): Promise<AppSettings> {
    await this.load();
    return this.enqueue(() => this.persistSettings({ ...DEFAULT_SETTINGS }));
  }

  public getHistory(): HistoryEntry[] {
    return [...this.history];
  }

  private async changeHistory(
    change: (entries: HistoryEntry[]) => HistoryEntry[],
  ): Promise<HistoryEntry[]> {
    await this.load();
    return this.enqueue(async () => {
      const next = change(this.history);
      await this.atomicWrite(this.historyPath, next);
      this.history = next;
      return this.getHistory();
    });
  }

  public addHistoryEntry(entry: HistoryEntry) {
    return this.changeHistory((entries) => [entry, ...entries].slice(0, MAX_HISTORY_ENTRIES));
  }

  public deleteHistoryItem(id: string) {
    return this.changeHistory((entries) => entries.filter((item) => item.id !== id));
  }

  public clearHistory() {
    return this.changeHistory(() => []);
  }
}
