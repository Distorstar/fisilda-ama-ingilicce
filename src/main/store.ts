import { readSettings, validHistory } from './validation';
import { addUsage, NO_USAGE, readUsage, wordCount, type UsageStats } from '../shared/stats';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DEFAULT_SETTINGS, type AppSettings, type HistoryEntry } from '../shared/types';

const MAX_HISTORY_ENTRIES = 200;
const CURRENT_SCHEMA_VERSION = 2;

const LEGACY_V1_HOTKEY = 'CommandOrControl+Shift+Space';
const LEGACY_V1_MODE_HOTKEY = 'CommandOrControl+Shift+M';

const READ_RETRIES = 3;
const READ_RETRY_MS = 150;

interface PersistedSettingsFile extends Partial<AppSettings> {
  _schemaVersion?: number;
}

export type SettingsIssue = 'corrupt' | 'unreadable' | 'partial';

// After an unreadable or corrupt file the user's history preference is unknown,
// and history is the only default that writes spoken content to disk.
const FAIL_CLOSED: AppSettings = { ...DEFAULT_SETTINGS, saveHistory: false };

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class AppStore {
  private readonly dataDir: string;
  private readonly settingsPath: string;
  private readonly corruptPath: string;
  private readonly recoveryPath: string;
  private readonly historyPath: string;
  private settings: AppSettings = { ...DEFAULT_SETTINGS };
  private readonly statsPath: string;
  private history: HistoryEntry[] = [];
  private stats: UsageStats = NO_USAGE;
  private loaded = false;
  private writeQueue: Promise<void> = Promise.resolve();
  private writeSeq = 0;
  private settingsIssue: SettingsIssue | undefined;

  constructor(userDataDir: string) {
    this.dataDir = userDataDir;
    this.settingsPath = path.join(userDataDir, 'settings.json');
    this.corruptPath = path.join(userDataDir, 'settings.json.corrupt');
    this.recoveryPath = path.join(userDataDir, 'settings.json.recovering');
    this.historyPath = path.join(userDataDir, 'history.json');
    this.statsPath = path.join(userDataDir, 'stats.json');
  }

  public get issue(): SettingsIssue | undefined {
    return this.settingsIssue;
  }

  private async readSettingsFile(): Promise<string | undefined> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await fs.readFile(this.settingsPath, 'utf-8');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
        if (attempt >= READ_RETRIES) throw error;
        await delay(READ_RETRY_MS);
      }
    }
  }

  private async sweepTemp(base: 'settings.json' | 'history.json'): Promise<void> {
    try {
      const names = await fs.readdir(this.dataDir);
      await Promise.all(
        names
          .filter((name) => name.startsWith(`${base}.tmp-`))
          .map((name) =>
            fs.rm(path.join(this.dataDir, name), { force: true }).catch(() => undefined),
          ),
      );
    } catch {
      // Best effort: the next load or clear tries again.
    }
  }

  private persistDuringLoad(): Promise<boolean> {
    return this.persistSettings(this.settings).then(
      () => true,
      () => false,
    );
  }

  public async load(): Promise<void> {
    if (this.loaded) return;

    await fs.mkdir(this.dataDir, { recursive: true }).catch(() => undefined);
    await Promise.all([this.sweepTemp('settings.json'), this.sweepTemp('history.json')]);

    let raw: string | undefined;
    try {
      raw = await this.readSettingsFile();
    } catch {
      this.settingsIssue = 'unreadable';
      this.settings = { ...FAIL_CLOSED };
    }

    if (raw === undefined && !this.settingsIssue) {
      // The marker outlives a failed write after settings.json was set aside,
      // so this is not a fresh install. A backup alone is a finished recovery.
      const recovering = await fs.access(this.recoveryPath).then(
        () => true,
        () => false,
      );
      if (recovering) this.settingsIssue = 'corrupt';
      this.settings = recovering ? { ...FAIL_CLOSED } : { ...DEFAULT_SETTINGS };
      if ((await this.persistDuringLoad()) && recovering)
        await fs.rm(this.recoveryPath, { force: true }).catch(() => undefined);
    } else if (raw !== undefined) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = undefined;
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        await fs.copyFile(this.settingsPath, this.corruptPath).catch(() => undefined);
        this.settingsIssue = 'corrupt';
        this.settings = { ...FAIL_CLOSED };
        await this.persistDuringLoad();
      } else {
        const { _schemaVersion: version = 1, ...cleanSettings } = parsed as PersistedSettingsFile;
        const out: { repaired?: boolean } = {};
        let merged = readSettings(cleanSettings, DEFAULT_SETTINGS, false, out);
        let backedUp = false;
        if (out.repaired) {
          this.settingsIssue = 'partial';
          backedUp = await fs.copyFile(this.settingsPath, this.corruptPath).then(
            () => true,
            () => false,
          );
        }

        if (version < CURRENT_SCHEMA_VERSION) {
          if (merged.hotkey === LEGACY_V1_HOTKEY) {
            merged = { ...merged, hotkey: DEFAULT_SETTINGS.hotkey };
          }
          if (merged.modeSwitchHotkey === LEGACY_V1_MODE_HOTKEY) {
            merged = { ...merged, modeSwitchHotkey: DEFAULT_SETTINGS.modeSwitchHotkey };
          }
          this.settings = merged;
          await this.persistDuringLoad();
        } else {
          // A file from a newer version is left as it is until the next change.
          this.settings = merged;
          if (backedUp && version === CURRENT_SCHEMA_VERSION) await this.persistDuringLoad();
        }
      }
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

    try {
      this.stats = readUsage(JSON.parse(await fs.readFile(this.statsPath, 'utf-8')));
    } catch {
      // Before 0.7 only the history existed; start from what it still holds.
      this.stats = [...this.history]
        .reverse()
        .reduce(
          (stats, entry) =>
            addUsage(
              stats,
              wordCount(entry.finalText),
              entry.audioDurationMs,
              new Date(entry.createdAt),
            ),
          NO_USAGE,
        );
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
      const handle = await fs.open(tmpPath, 'wx', 0o600);
      try {
        await handle.writeFile(JSON.stringify(data, null, 2));
        await handle.sync();
      } finally {
        await handle.close();
      }
      await fs.rename(tmpPath, targetPath);
    } finally {
      await fs.rm(tmpPath, { force: true }).catch(() => undefined);
    }
  }

  public getSettings(): AppSettings {
    return { ...this.settings };
  }

  private async persistSettings(next: AppSettings, reset = false): Promise<AppSettings> {
    // An unreadable file may still hold the user's settings, and every change
    // in this session was made against the defaults: keep them in memory only.
    // Restoring defaults is the way out: the file is kept aside and replaced.
    const unreadable = this.settingsIssue === 'unreadable';
    if (unreadable && !reset) {
      this.settings = next;
      return this.getSettings();
    }
    if (unreadable) {
      await fs.writeFile(this.recoveryPath, '');
      await fs.rename(this.settingsPath, this.corruptPath).catch(() => undefined);
    }
    await this.atomicWrite(this.settingsPath, { ...next, _schemaVersion: CURRENT_SCHEMA_VERSION });
    if (unreadable) {
      await fs.rm(this.recoveryPath, { force: true }).catch(() => undefined);
      this.settingsIssue = undefined;
    }
    this.settings = next;
    return this.getSettings();
  }

  public async updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    await this.load();
    return this.enqueue(() => this.persistSettings(readSettings(patch, this.settings)));
  }

  public async resetSettings(): Promise<AppSettings> {
    await this.load();
    return this.enqueue(() => this.persistSettings({ ...DEFAULT_SETTINGS }, true));
  }

  public getStats(): UsageStats {
    return this.stats;
  }

  public async addUsage(words: number, ms: number): Promise<UsageStats> {
    await this.load();
    return this.enqueue(async () => {
      const next = addUsage(this.stats, words, ms, new Date());
      await this.atomicWrite(this.statsPath, next);
      return (this.stats = next);
    });
  }

  public getHistory(): HistoryEntry[] {
    return [...this.history];
  }

  private async changeHistory(
    change: (entries: HistoryEntry[]) => HistoryEntry[],
    after?: () => Promise<void>,
  ): Promise<HistoryEntry[]> {
    await this.load();
    return this.enqueue(async () => {
      const next = change(this.history);
      await this.atomicWrite(this.historyPath, next);
      this.history = next;
      await after?.();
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
    return this.changeHistory(
      () => [],
      () => this.sweepTemp('history.json'),
    );
  }
}
