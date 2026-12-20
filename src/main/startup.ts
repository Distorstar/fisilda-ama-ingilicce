import { app } from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';

export function desktopEntry(executable: string) {
  if (!path.isAbsolute(executable) || /[\r\n\0]/u.test(executable)) throw new Error('Invalid path');
  const quoted = executable
    .replace(/(["`$\\])/g, '\\$1')
    .replace(/\\/g, '\\\\')
    .replace(/%/g, '%%');
  return '[Desktop Entry]\nType=Application\nName=Sözyaz\nExec="' + quoted + '"\nTerminal=false\n';
}

// Change login items only on explicit user edits. A dev build must never
// register the generic Electron binary or modify an installed copy.
export async function loginItem(enabled: boolean) {
  if (!app.isPackaged) return;
  if (process.platform !== 'linux') {
    app.setLoginItemSettings({ openAtLogin: enabled });
    return;
  }
  const dir = path.join(
    process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'),
    'autostart',
  );
  const target = path.join(dir, 'com.distorstar.fisilda.desktop');
  if (!enabled) {
    await fs.rm(target, { force: true });
    return;
  }
  const desktop = desktopEntry(process.env.APPIMAGE || process.execPath);
  await fs.mkdir(dir, { recursive: true });
  const staging = await fs.mkdtemp(path.join(dir, '.sozyaz-'));
  try {
    const file = path.join(staging, 'login.desktop');
    await fs.writeFile(file, desktop, { mode: 0o600, flag: 'wx' });
    await fs.rename(file, target);
  } finally {
    await fs.rm(staging, { recursive: true, force: true });
  }
}
