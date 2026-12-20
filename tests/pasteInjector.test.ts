import { KEY_CODES } from '../src/shared/hotkeys';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/shared/types';
import { deliverText } from '../src/main/pasteInjector';

const board = vi.hoisted(() => ({ text: '' }));
vi.mock('electron', () => ({
  clipboard: {
    readText: async () => board.text,
    writeText: async (text: string) => {
      board.text = text;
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
