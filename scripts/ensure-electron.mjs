import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const electronDir = path.resolve(process.cwd(), 'node_modules', 'electron');
const pathTxt = path.join(electronDir, 'path.txt');
const installScript = path.join(electronDir, 'install.js');

if (fs.existsSync(installScript) && !fs.existsSync(pathTxt)) {
  console.log('[fisilda] Electron binary missing — running electron/install.js...');
  const res = spawnSync(process.execPath, [installScript], { stdio: 'inherit' });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}
