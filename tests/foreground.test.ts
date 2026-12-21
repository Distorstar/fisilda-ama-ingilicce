import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  foregroundApp,
  parseActiveWindowId,
  parseFrontmostApp,
  parseXWindow,
} from '../src/main/foreground';

const xprop = vi.hoisted(() => ({ outputs: {} as Record<string, string> }));
vi.mock('node:child_process', () => ({
  execFile: (
    _file: string,
    args: string[],
    _options: unknown,
    callback: (error: Error | null, result?: { stdout: string; stderr: string }) => void,
  ) => {
    const stdout = xprop.outputs[args.join(' ')];
    if (stdout === undefined) callback(new Error('unexpected call: ' + args.join(' ')));
    else callback(null, { stdout, stderr: '' });
  },
}));

const windowClass = 'WM_CLASS(STRING) = "code", "Code"\n_NET_WM_PID(CARDINAL) = 4242\n';

describe('Etkin pencere ayrıştırma', () => {
  it('reads the first window id after the # sign', () => {
    expect(parseActiveWindowId('_NET_ACTIVE_WINDOW(WINDOW): window id # 0x3a00007\n')).toBe(
      '0x3a00007',
    );
    expect(parseActiveWindowId('_NET_ACTIVE_WINDOW(WINDOW): window id # 0x3a00007, 0x0\n')).toBe(
      '0x3a00007',
    );
  });

  it('rejects a missing or empty active window', () => {
    expect(parseActiveWindowId('_NET_ACTIVE_WINDOW(WINDOW): window id # 0x0\n')).toBeNull();
    expect(parseActiveWindowId('_NET_ACTIVE_WINDOW:  not found.\n')).toBeNull();
    expect(parseActiveWindowId('')).toBeNull();
  });

  it('reads the program class and the process id', () => {
    expect(parseXWindow(windowClass)).toEqual({ program: 'Code', pid: '4242' });
    expect(parseXWindow('WM_CLASS(STRING) = "code", "Code"\n')).toEqual({
      program: 'Code',
      pid: '',
    });
    expect(parseXWindow('WM_CLASS(STRING) = "code"\n_NET_WM_PID(CARDINAL) = 4242\n')).toBeNull();
    expect(parseXWindow('_NET_WM_PID(CARDINAL) = 4242\n')).toBeNull();
  });

  it('accepts only a valid macOS process and bundle id', () => {
    expect(parseFrontmostApp('[512,"com.openai.chat"]')).toEqual({
      program: 'com.openai.chat',
      token: '512',
    });
    expect(parseFrontmostApp('[512,null]')).toBeNull();
    expect(parseFrontmostApp('[0,"com.openai.chat"]')).toBeNull();
    expect(parseFrontmostApp('[1.5,"com.openai.chat"]')).toBeNull();
  });
});

describe('Linux X11 etkin uygulama', () => {
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
  const env = { ...process.env };
  afterEach(() => {
    Object.defineProperty(process, 'platform', platform);
    process.env = { ...env };
    xprop.outputs = {};
  });

  it('identifies the app when xprop prints two window values', async () => {
    Object.defineProperty(process, 'platform', { value: 'linux' });
    process.env = { ...env, DISPLAY: ':0' };
    delete process.env.WAYLAND_DISPLAY;
    delete process.env.XDG_SESSION_TYPE;
    xprop.outputs = {
      '-root _NET_ACTIVE_WINDOW': '_NET_ACTIVE_WINDOW(WINDOW): window id # 0x3a00007, 0x0\n',
      '-id 0x3a00007 WM_CLASS _NET_WM_PID': windowClass,
    };
    expect(await foregroundApp()).toEqual({ program: 'Code', token: '0x3a00007/4242' });
  });
});
