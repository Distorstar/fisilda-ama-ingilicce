import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { win32 } from 'node:path';
import { programKey, validProgram } from '../shared/profiles';

export interface Foreground {
  program: string;
  token: string;
}

// Read only application identity, never window titles, document contents or browser URLs.
function windowsReader() {
  // Load lazily so a missing native module cannot break Studio or dictation.
  const koffi: typeof import('koffi') = require('koffi');
  const ui = koffi.load('user32.dll');
  const kernel = koffi.load('kernel32.dll');
  const foreground = ui.func('uintptr_t __stdcall GetForegroundWindow()');
  const owner = ui.func('uint32_t __stdcall GetWindowThreadProcessId(uintptr_t, uint32_t *)');
  const open = kernel.func('void * __stdcall OpenProcess(uint32_t, int, uint32_t)');
  const query = kernel.func(
    'int __stdcall QueryFullProcessImageNameW(void *, uint32_t, uint16_t *, uint32_t *)',
  );
  const close = kernel.func('int __stdcall CloseHandle(void *)');
  return (): Foreground | null => {
    const hwnd = foreground();
    const pid = new Uint32Array(1);
    if (!hwnd || !owner(hwnd, pid) || !pid[0]) return null;
    const handle = open(0x1000, 0, pid[0]); // PROCESS_QUERY_LIMITED_INFORMATION
    if (!handle) return null;
    try {
      const path = Buffer.alloc(65536);
      const length = Uint32Array.of(path.length / 2);
      if (!query(handle, 0, path, length)) return null;
      return {
        program: win32.basename(path.toString('utf16le', 0, length[0] * 2)),
        token: String(hwnd) + '/' + pid[0],
      };
    } finally {
      close(handle);
    }
  };
}
let windows: ReturnType<typeof windowsReader> | undefined;
const run = promisify(execFile);
const opts = { timeout: 1100, maxBuffer: 2048, encoding: 'utf8' as const };
const appKit =
  "ObjC.import('AppKit'); const app = $.NSWorkspace.sharedWorkspace.frontmostApplication; JSON.stringify([app.processIdentifier, ObjC.unwrap(app.bundleIdentifier)])";

export function parseFrontmostApp(stdout: string): Foreground | null {
  try {
    const [id, program] = JSON.parse(stdout);
    if (!Number.isSafeInteger(id) || id <= 0 || typeof program !== 'string') return null;
    return { program, token: String(id) };
  } catch {
    return null;
  }
}

// Some window managers print a second value after the active window ('# 0x3a00007, 0x0').
export function parseActiveWindowId(stdout: string): string | null {
  const id = stdout.match(/#\s*(0x[0-9a-f]+)/i)?.[1];
  return id && !/^0x0+$/i.test(id) ? id : null;
}

export function parseXWindow(stdout: string): { program: string; pid: string } | null {
  const program = stdout.match(/WM_CLASS[^=]*=\s*"[^"]*",\s*"([^"]+)"/)?.[1];
  if (!program) return null;
  return { program, pid: stdout.match(/_NET_WM_PID[^=]*=\s*(\d+)/)?.[1] ?? '' };
}

export async function foregroundApp(): Promise<Foreground | null> {
  try {
    let app: Foreground | null;
    if (process.platform === 'win32') {
      windows ??= windowsReader();
      app = windows();
    } else if (process.platform === 'darwin') {
      const output = await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', appKit], opts);
      app = parseFrontmostApp(output.stdout);
    } else if (
      process.platform === 'linux' &&
      process.env.DISPLAY &&
      !process.env.WAYLAND_DISPLAY &&
      process.env.XDG_SESSION_TYPE !== 'wayland'
    ) {
      const root = await run('/usr/bin/xprop', ['-root', '_NET_ACTIVE_WINDOW'], opts);
      const id = parseActiveWindowId(root.stdout);
      if (!id) return null;
      const win = await run('/usr/bin/xprop', ['-id', id, 'WM_CLASS', '_NET_WM_PID'], opts);
      const target = parseXWindow(win.stdout);
      if (!target) return null;
      app = { program: target.program, token: id + '/' + target.pid };
    } else return null;
    return app && validProgram(app.program) ? app : null;
  } catch {
    return null;
  }
}

export function sameTarget(a: Foreground, b: Foreground | null) {
  return !!b && a.token === b.token && programKey(a.program) === programKey(b.program);
}
