import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { externalRequests } from './net-log.mjs';

// Covers Chromium's network stack only. Model downloads run in the utility
// process through Node's fetch, so they never appear in this log; they stay
// governed by env.allowRemoteModels in src/main/ml/worker.ts.

// Keep in step with the flags of the 'smoke-test' script in package.json.
const SMOKE_FLAGS = [
  '--ozone-platform=headless',
  '--disable-gpu',
  '--no-sandbox',
  '--smoke-test',
  '--use-fake-device-for-media-stream',
  '--use-fake-ui-for-media-stream',
];

async function main() {
  const electron = createRequire(import.meta.url)('electron');
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'sozyaz-offline-'));
  const netLog = path.join(tmp, 'net.json');
  try {
    // A fresh profile is what makes Chromium fetch spellcheck dictionaries.
    const res = spawnSync(
      electron,
      [
        process.argv[2] ?? './out/main/index.js',
        ...SMOKE_FLAGS,
        `--user-data-dir=${path.join(tmp, 'profile')}`,
        `--log-net-log=${netLog}`,
      ],
      { encoding: 'utf-8', timeout: 240000, maxBuffer: 64 * 1024 * 1024 },
    );
    process.stdout.write(res.stdout ?? '');
    process.stderr.write(res.stderr ?? '');

    const problems = [];
    if (res.error) problems.push(`Electron: ${res.error.message}`);
    if (res.status !== 0) problems.push(`Smoke test exit: ${res.status ?? res.signal}`);
    if (!res.stdout?.includes('SOZYAZ_SMOKE_TEST_OK'))
      problems.push('SOZYAZ_SMOKE_TEST_OK missing');
    const text = await fs.readFile(netLog, 'utf-8').catch(() => '');
    if (!text.trim()) problems.push('Net log missing or empty');
    const requests = externalRequests(text);

    if (problems.length || requests.length) {
      console.error('SOZYAZ_OFFLINE_CHECK_FAILED');
      for (const line of problems) console.error(line);
      for (const request of requests) console.error(`External request: ${request}`);
      process.exitCode = 1;
      return;
    }
    console.log('SOZYAZ_OFFLINE_CHECK_OK');
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('SOZYAZ_OFFLINE_CHECK_FAILED');
  console.error(err);
  process.exitCode = 1;
});
