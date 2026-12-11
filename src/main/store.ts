import fs from 'node:fs/promises';
import path from 'node:path';
import { DEFAULT_SETTINGS, type AppSettings, type HistoryEntry } from '../shared/types';

const MAX_HISTORY_ENTRIES = 200;

export class AppStore {
  private readonly settingsPath: string;
  private readonly historyPath: string;
  private settings: AppSettings = { ...DEFAULT_SETTINGS };
  private history: HistoryEntry[] = [];
  private loaded = false;

  constructor(userDataDir: string) {
    this.settingsPath = path.join(userDataDir, 'settings.json');
    this.historyPath = path.join(userDataDir, 'history.json');
  }

  public async load(): Promise<void> {
    if (this.loaded) return;

    await fs.mkdir(path.dirname(this.settingsPath), { recursive: true });

    try {
      const raw = await fs.readFile(this.settingsPath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<AppSettings>;
      this.settings = { ...DEFAULT_SETTINGS, ...parsed };
    } catch {
      this.settings = { ...DEFAULT_SETTINGS };
      await this.atomicWrite(this.settingsPath, this.settings);
    }

    try {
      const rawHist = await fs.readFile(this.historyPath, 'utf-8');
      const parsedHist = JSON.parse(rawHist) as HistoryEntry[];
      this.history = Array.isArray(parsedHist) ? parsedHist.slice(0, MAX_HISTORY_ENTRIES) : [];
    } catch {
      this.history = [];
    }

    this.loaded = true;
  }

  private async atomicWrite(targetPath: string, data: unknown): Promise<void> {
    const tmpPath = `${targetPath}.tmp-${process.pid}-${Date.now()}`;
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
    await fs.rename(tmpPath, targetPath);
  }

  public getSettings(): AppSettings {
    return { ...this.settings };
  }

  public async updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    await this.load();
    this.settings = { ...this.settings, ...patch };
    await this.atomicWrite(this.settingsPath, this.settings);
    return this.getSettings();
  }

  public getHistory(): HistoryEntry[] {
    return [...this.history];
  }

  public async addHistoryEntry(entry: HistoryEntry): Promise<HistoryEntry[]> {
    await this.load();
    this.history = [entry, ...this.history].slice(0, MAX_HISTORY_ENTRIES);
    await this.atomicWrite(this.historyPath, this.history);
    return this.getHistory();
  }

  public async deleteHistoryItem(id: string): Promise<HistoryEntry[]> {
    await this.load();
    this.history = this.history.filter((item) => item.id !== id);
    await this.atomicWrite(this.historyPath, this.history);
    return this.getHistory();
  }

  public async clearHistory(): Promise<HistoryEntry[]> {
    await this.load();
    this.history = [];
    await this.atomicWrite(this.historyPath, this.history);
    return [];
  }
}
