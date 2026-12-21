import { clipboard } from 'electron';
import { KEY_CODES } from '../src/shared/hotkeys';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/shared/types';
import { copySelection, deliverText, sendEnter } from '../src/main/pasteInjector';

const board = vi.hoisted(() => {
  class ClipboardItem {
    readonly types: string[];
    constructor(readonly record: Record<string, Blob | string>) {
      this.types = Object.keys(record);
    }
    async getType(type: string) {
      if (!(type in this.record)) throw new Error('missing type ' + type);
      return this.record[type];
    }
  }
  return { text: '', items: [] as ClipboardItem[], ClipboardItem };
});
const api = vi.hoisted(() => ({
  read: undefined as undefined | (() => Promise<unknown[]>),
  write: async (items: InstanceType<typeof board.ClipboardItem>[]) => {
    const plain = items[0]?.record['text/plain'];
    board.items = items;
    board.text = plain === undefined ? '' : typeof plain === 'string' ? plain : await plain.text();
  },
  clear: () => {
    board.items = [];
    board.text = '';
  },
}));
vi.mock('electron', () => ({
  ClipboardItem: board.ClipboardItem,
  clipboard: {
    get read() {
      return api.read;
    },
    write: (items: InstanceType<typeof board.ClipboardItem>[]) => api.write(items),
    clear: () => api.clear(),
    readText: async () => board.text,
    writeText: async (text: string) => {
      board.text = text;
      board.items = text ? [new board.ClipboardItem({ 'text/plain': new Blob([text]) })] : [];
    },
  },
}));
vi.mock('../src/main/permissions', () => ({ detectDisplayServer: () => 'native' }));

describe('Pano güvenliği', () => {
  const adapter = { active: true, keyTap: vi.fn() };
  const restore = { ...DEFAULT_SETTINGS, restoreClipboard: true };
  beforeEach(() => {
    vi.useFakeTimers();
    adapter.keyTap.mockReset();
    board.text = 'before';
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('uses the configured terminal binding and restore delay', async () => {
    const pending = deliverText(
      'draft',
      { ...restore, pasteMethod: 'insert', restoreDelay: 1200 },
      adapter,
    );
    await vi.advanceTimersByTimeAsync(500);
    expect(adapter.keyTap).toHaveBeenCalledWith(KEY_CODES.Insert, [KEY_CODES.Shift]);
    expect(board.text).toBe('draft');
    await vi.runAllTimersAsync();
    expect((await pending).pasted).toBe(true);
    expect(board.text).toBe('before');
  });
  it('reads the selection through the clipboard and puts the clipboard back', async () => {
    adapter.keyTap.mockImplementation(() => {
      board.text = 'selected text';
    });
    const pending = copySelection(adapter, 'default');
    await vi.runAllTimersAsync();
    expect(await pending).toBe('selected text');
    expect(board.text).toBe('before');
  });
  it('reports no selection when the application copies nothing', async () => {
    adapter.keyTap.mockImplementation(() => undefined);
    const pending = copySelection(adapter, 'default');
    await vi.runAllTimersAsync();
    expect(await pending).toBe('');
    expect(board.text).toBe('before');
  });
  it('never sends a bare Ctrl+C to a terminal profile', async () => {
    adapter.keyTap.mockImplementation(() => undefined);
    const pending = copySelection(adapter, 'shift-v');
    await vi.runAllTimersAsync();
    await pending;
    const [key, modifiers] = adapter.keyTap.mock.calls[0];
    expect(key).toBe(KEY_CODES.C);
    if (process.platform !== 'darwin') expect(modifiers).toContain(KEY_CODES.Shift);
  });
  it('presses Enter once', async () => {
    adapter.keyTap.mockImplementation(() => undefined);
    const pending = sendEnter(adapter);
    await vi.runAllTimersAsync();
    await pending;
    expect(adapter.keyTap.mock.calls).toEqual([[KEY_CODES.Enter, []]]);
  });
  it('iptal edilen işlem panoya dokunmaz', async () => {
    await deliverText('draft', restore, adapter, () => false);
    expect(board.text).toBe('before');
    expect(adapter.keyTap).not.toHaveBeenCalled();
  });

  it('beklerken değişen metni yapıştırmaz', async () => {
    const task = deliverText('draft', restore, adapter);
    await vi.advanceTimersByTimeAsync(25);
    board.text = 'another copy';
    await vi.runAllTimersAsync();
    expect((await task).pasted).toBe(false);
    expect(adapter.keyTap).not.toHaveBeenCalled();
    expect(board.text).toBe('another copy');
  });

  it('yeni kopyalanan metnin üzerine yazmaz', async () => {
    const task = deliverText('draft', restore, adapter);
    await vi.advanceTimersByTimeAsync(100);
    expect(adapter.keyTap).toHaveBeenCalledOnce();
    board.text = 'another copy';
    await vi.runAllTimersAsync();
    expect((await task).pasted).toBe(true);
    expect(board.text).toBe('another copy');
  });

  it('metin değişmediyse önceki düz metni geri yükler', async () => {
    const task = deliverText('draft', restore, adapter);
    await vi.runAllTimersAsync();
    expect((await task).pasted).toBe(true);
    expect(board.text).toBe('before');
  });

  it('yalnızca kopyala seçeneğinde tuş göndermez', async () => {
    const result = await deliverText('draft', { ...restore, autoPaste: false }, adapter);
    expect(result.method).toBe('clipboard-only');
    expect(board.text).toBe('draft');
    expect(adapter.keyTap).not.toHaveBeenCalled();
  });

  it('değiştirici tuş bırakılmadıysa otomatik yapıştırmaz', async () => {
    const task = deliverText('draft', restore, {
      ...adapter,
      hasConflictingModifiersHeld: () => true,
    });
    await vi.runAllTimersAsync();
    expect((await task).pasted).toBe(false);
    expect(adapter.keyTap).not.toHaveBeenCalled();
  });
  it('rechecks the target after waiting for modifiers', async () => {
    const focused = vi.fn().mockResolvedValueOnce(true).mockResolvedValue(false);
    const task = deliverText('draft', restore, adapter, () => true, focused);
    await vi.runAllTimersAsync();
    expect((await task).method).toBe('studio-scratchpad');
    expect(adapter.keyTap).not.toHaveBeenCalled();
    expect(focused).toHaveBeenCalledTimes(2);
  });
  it('keeps the clipboard untouched if the user changes apps during transcription', async () => {
    await deliverText(
      'draft',
      restore,
      adapter,
      () => true,
      async () => false,
    );
    expect(board.text).toBe('before');
    expect(adapter.keyTap).not.toHaveBeenCalled();
  });
  it('checks cancellation again after waiting for the OS', async () => {
    let active = true;
    await deliverText(
      'draft',
      restore,
      adapter,
      () => active,
      async () => {
        active = false;
        return true;
      },
    );
    expect(board.text).toBe('before');
  });
});

describe('Pano anlık görüntüsü', () => {
  const adapter = { active: true, keyTap: vi.fn() };
  const restore = { ...DEFAULT_SETTINGS, restoreClipboard: true };
  const read = vi.fn(async () => board.items);
  const write = vi.fn(api.write);
  const clear = vi.fn(api.clear);
  const original = { ...api };
  const fill = (text: string, items: Record<string, Blob | string>[]) => {
    board.text = text;
    board.items = items.map((record) => new board.ClipboardItem(record));
  };
  const deliver = async (settings = restore) => {
    const task = deliverText('draft', settings, adapter);
    await vi.runAllTimersAsync();
    return task;
  };
  beforeEach(() => {
    vi.useFakeTimers();
    adapter.keyTap.mockReset();
    read.mockReset().mockImplementation(async () => board.items);
    write.mockReset().mockImplementation(original.write);
    clear.mockReset().mockImplementation(original.clear);
    Object.assign(api, { read, write, clear });
  });
  afterEach(() => {
    vi.useRealTimers();
    Object.assign(api, original);
  });

  it('restores a copied screenshot', async () => {
    const image = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });
    fill('', [{ 'image/png': image }]);
    expect((await deliver()).pasted).toBe(true);
    expect(board.items).toHaveLength(1);
    expect(board.items[0].types).toEqual(['image/png']);
    expect(await board.items[0].getType('image/png')).toBe(image);
    expect(board.text).toBe('');
  });

  it('restores formatted text without raw platform formats', async () => {
    const plain = new Blob(['before']);
    const html = new Blob(['<b>before</b>']);
    fill('before', [
      {
        'text/plain': plain,
        'text/html': html,
        'electron application/osclipboard;format="public.html"': new Blob(['raw']),
      },
    ]);
    await deliver();
    expect(write).toHaveBeenCalledOnce();
    const [item] = write.mock.calls[0][0];
    expect(item.types).toEqual(['text/plain', 'text/html']);
    expect(await item.getType('text/html')).toBe(html);
    expect(board.text).toBe('before');
  });

  it('never overwrites a newer copy', async () => {
    fill('before', [{ 'text/plain': new Blob(['before']) }]);
    const task = deliverText('draft', restore, adapter);
    await vi.advanceTimersByTimeAsync(100);
    expect(adapter.keyTap).toHaveBeenCalledOnce();
    board.text = 'another copy';
    await vi.runAllTimersAsync();
    expect((await task).pasted).toBe(true);
    expect(write).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
    expect(board.text).toBe('another copy');
  });

  it('clears an empty clipboard instead of writing an empty string', async () => {
    fill('', []);
    const writeText = vi.spyOn(clipboard, 'writeText');
    await deliver();
    expect(clear).toHaveBeenCalledOnce();
    expect(writeText).not.toHaveBeenCalledWith('');
    expect(board.text).toBe('');
    writeText.mockRestore();
  });

  it('falls back to text when the clipboard cannot be read', async () => {
    fill('before', [{ 'text/plain': new Blob(['before']) }]);
    read.mockRejectedValue(new Error('denied'));
    await deliver();
    expect(write).not.toHaveBeenCalled();
    expect(board.text).toBe('before');
  });

  it('falls back to text for very large clipboard data', async () => {
    fill('before', [
      {
        'text/plain': new Blob(['before']),
        'image/png': new Blob([new Uint8Array(40 * 1024 * 1024)]),
      },
    ]);
    await deliver();
    expect(write).not.toHaveBeenCalled();
    expect(board.text).toBe('before');
    expect(board.items[0].types).toEqual(['text/plain']);
  });

  it('does not read the clipboard when restore or auto paste is off', async () => {
    fill('before', [{ 'text/plain': new Blob(['before']) }]);
    await deliver({ ...restore, restoreClipboard: false });
    await deliver({ ...restore, autoPaste: false });
    expect(read).not.toHaveBeenCalled();
  });

  it('restores the text when writing the snapshot fails', async () => {
    fill('before', [
      { 'text/plain': new Blob(['before']), 'text/html': new Blob(['<b>before</b>']) },
    ]);
    write.mockRejectedValue(new Error('busy'));
    await deliver();
    expect(write).toHaveBeenCalledOnce();
    expect(board.text).toBe('before');
  });
});
