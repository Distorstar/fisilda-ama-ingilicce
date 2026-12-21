import type { BrowserWindow } from 'electron';
import type { DictationCompletedEvent, HistoryEntry, HudPayload } from '../shared/types';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// React's value tracker swallows the event after a plain `el.value = …`;
// the prototype setter bypasses it.
const HELPERS = `window.__ui = {
  click(selector) {
    const el = document.querySelector(selector);
    if (!el) return false;
    el.click();
    return true;
  },
  set(selector, value) {
    const el = document.querySelector(selector);
    if (!el) return false;
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value);
    const type = el instanceof HTMLSelectElement ? 'change' : 'input';
    el.dispatchEvent(new Event(type, { bubbles: true }));
    return true;
  },
  press(labels) {
    const el = [...document.querySelectorAll('button')].find((b) => labels.includes(b.textContent));
    if (!el) return false;
    el.click();
    return true;
  },
  offset(selector) {
    const el = document.querySelector(selector);
    return el.getBoundingClientRect().top - el.parentElement.getBoundingClientRect().top;
  },
}; true`;

const NAMED_DOTS = `[...document.querySelectorAll('nav .dot')].every((d) => d.getAttribute('role') === 'img' && !!d.getAttribute('aria-label'))`;

export async function runUiChecks(win: BrowserWindow): Promise<void> {
  const run = <T>(code: string): Promise<T> => win.webContents.executeJavaScript(code);
  const until = async (code: string, ms = 5000) => {
    const end = Date.now() + ms;
    while (!(await run<boolean>(code))) {
      if (Date.now() > end) return false;
      await sleep(50);
    }
    return true;
  };
  const expect = async (label: string, code: string) => {
    if (!(await until(code))) throw new Error(label);
  };
  const click = (selector: string) =>
    expect('missing ' + selector, `__ui.click(${JSON.stringify(selector)})`);
  const set = (selector: string, value: string) =>
    expect(
      'missing ' + selector,
      `__ui.set(${JSON.stringify(selector)}, ${JSON.stringify(value)})`,
    );
  const tab = async (id: string) => {
    await click('#nav-' + id);
    await expect(
      'tab not opened: ' + id,
      `!!document.querySelector('#nav-${id}[aria-current="page"]')`,
    );
  };
  const hud = (phase: HudPayload['phase']) =>
    win.webContents.send('hud:state', {
      phase,
      uiLanguage: 'tr',
      mode: 'tr-to-en',
      sameLanguageSource: 'turkish',
      locked: false,
      source: 'studio-test',
    } satisfies HudPayload);

  await run(HELPERS);

  const issue = await run<string | null>(
    `window.sozyaz.getCapabilities().then((c) => c.settingsIssue ?? null)`,
  );
  if (issue) {
    await expect('settings notice: not shown', `!!document.querySelector('#settings-issue')`);
    hud('listening');
    await sleep(300);
    hud('idle');
    await sleep(300);
    await expect(
      'settings notice: cleared when dictation started',
      `!!document.querySelector('#settings-issue')`,
    );
    if (issue === 'unreadable')
      await expect(
        'settings notice: unsaved session can be dismissed',
        `!document.querySelector('#settings-issue button')`,
      );
  }

  await click('.side-info button');
  await expect(
    'settings panel: shortcut chip did not open Shortcuts',
    `!!document.querySelector('#settings-shortcuts[aria-pressed="true"]')`,
  );
  await click('#settings-privacy');
  await tab('dictate');
  await tab('settings');
  await expect(
    'settings panel: chosen panel forgotten after leaving Settings',
    `!!document.querySelector('#settings-privacy[aria-pressed="true"]')`,
  );
  await click('#settings-audio');
  await run(
    `(() => { const media = navigator.mediaDevices; const get = media.getUserMedia; window.__streams = []; media.getUserMedia = (c) => get.call(media, c).then((s) => (window.__streams.push(s), s)); window.__restoreMedia = () => (media.getUserMedia = get); return true; })()`,
  );
  await expect('missing microphone test', `__ui.press(['Mikrofonu dene', 'Test microphone'])`);
  await expect(
    'settings panel: microphone test did not start',
    `window.__streams.some((s) => s.getTracks().some((t) => t.readyState === 'live'))`,
  );
  await click('.side-info button');
  await expect(
    'settings panel: shortcut chip did not open Shortcuts during a microphone test',
    `!!document.querySelector('#settings-shortcuts[aria-pressed="true"]')`,
  );
  await expect(
    'settings panel: microphone left open after the shortcut chip',
    `window.__streams.every((s) => s.getTracks().every((t) => t.readyState === 'ended'))`,
  );
  await run(`window.__restoreMedia(); true`);

  await tab('profiles');
  await click('header .btn.primary');
  await set('#profile-name', 'Deneme');
  await tab('models');
  const marked = await until(`!!document.querySelector('#nav-profiles .dot.warn')`);
  const named = await run<boolean>(NAMED_DOTS);
  await tab('profiles');
  await expect(
    'profile draft: lost after visiting Models',
    `document.querySelector('#profile-name')?.value === 'Deneme'`,
  );
  if (!marked) throw new Error('profile draft: Profiles not marked as unsaved');
  if (!named) throw new Error('nav: a status dot has no accessible name');
  await click('.profile-edit button[aria-label]');
  await expect('profile draft: editor did not close', `!document.querySelector('#profile-name')`);

  await tab('dictate');
  await expect(
    'profile draft: still marked as unsaved after closing',
    `!document.querySelector('#nav-profiles .dot.warn')`,
  );

  // Puts the developer's own settings back even when a step below fails.
  const saved = await run<string>(
    `window.sozyaz.getSettings().then(({ profiles, profileId, tone, instructions, terms, snippets }) => JSON.stringify({ profiles, profileId, tone, instructions, terms, snippets }))`,
  );
  try {
    await tab('dictionary');
    await click('header .btn.primary');
    await set('#word-written', 'Sınama Sözcüğü');
    await expect('dictionary: missing add button', `__ui.press(['Sözcüğü ekle', 'Add word'])`);
    await expect(
      'dictionary: word not stored',
      `window.sozyaz.getSettings().then((s) => s.terms.some((t) => t.heard === 'Sınama Sözcüğü' && t.written === t.heard))`,
    );
    await expect(
      'dictionary: word not listed',
      `[...document.querySelectorAll('.word')].some((el) => el.textContent.includes('Sınama Sözcüğü'))`,
    );
    await tab('snippets');
    await click('header .btn.primary');
    await set('#snippet-trigger', 'sınama imzam');
    await set('#snippet-text', 'Sevgiler, Sınama');
    await expect('snippets: missing add button', `__ui.press(['Kısa metni ekle', 'Add snippet'])`);
    await expect(
      'snippets: not stored',
      `window.sozyaz.getSettings().then((s) => s.snippets.some((x) => x.trigger === 'sınama imzam' && x.text === 'Sevgiler, Sınama'))`,
    );
    const profileId = await run<string>(
      `window.sozyaz.getSettings().then(async (s) => {
        const id = crypto.randomUUID();
        window.__profileId = s.profileId;
        await window.sozyaz.updateSettings({
          profiles: [...s.profiles, { id, name: 'Sözyaz sınama', program: '', skipHistory: false, tone: 'natural', selfCorrections: s.selfCorrections, translation: s.translation, mode: s.mode, sameLanguageSource: s.sameLanguageSource, cleanupTier: 'rules-only', autoPaste: s.autoPaste, instructions: '', structure: false, pasteMethod: s.pasteMethod, restoreDelay: s.restoreDelay, promptPrefix: s.promptPrefix, promptSuffix: s.promptSuffix }],
          profileId: id,
        });
        return id;
      })`,
    );
    const stored = (check: string) =>
      `window.sozyaz.getSettings().then((s) => { const p = s.profiles.find((p) => p.id === ${JSON.stringify(profileId)}); return !!p && ${check}; })`;
    await tab('profiles');
    await expect(
      'missing profile edit button',
      `(() => { const row = [...document.querySelectorAll('.setting')].find((el) => el.querySelector('b')?.textContent === 'Sözyaz sınama'); row?.querySelector('.btn')?.click(); return !!row; })()`,
    );
    await set('#profile-name', 'Sözyaz sınama 2');
    await tab('dictate');
    await set('#tone', 'formal');
    await expect('profile draft: Studio tone not stored', stored(`p.tone === 'formal'`));
    await tab('profiles');
    await expect(
      'profile draft: Studio change not shown in the editor',
      `document.querySelector('#tone')?.value === 'formal' && document.querySelector('#profile-name')?.value === 'Sözyaz sınama 2'`,
    );
    await click('#save-profile');
    await expect(
      'profile draft: save reverted a change made in Studio',
      stored(`p.tone === 'formal' && p.name === 'Sözyaz sınama 2'`),
    );
    await expect(
      'profile draft: editor did not close after saving',
      `!document.querySelector('#profile-name')`,
    );
    await run(
      `window.sozyaz.getSettings().then((s) => window.sozyaz.updateSettings({ profiles: s.profiles.filter((p) => p.id !== ${JSON.stringify(profileId)}), profileId: window.__profileId })).then(() => true)`,
    );
    await tab('dictate');
    await expect(
      'missing details.preview',
      `(() => { const el = document.querySelector('details.preview'); if (!el) return false; el.open = true; window.__preview = el; return true; })()`,
    );
    await set('details.preview input', 'abc');
    const tone = await run<string>(`document.querySelector('#tone').value`);
    const other = tone === 'prompt' ? 'formal' : 'prompt';
    await set('#tone', other);
    await expect(
      'preview: tone did not change',
      `document.querySelector('#tone').value === '${other}'`,
    );
    await sleep(800);
    await expect(
      'preview: reset when the tone changed',
      `(() => { const el = document.querySelector('details.preview'); return el === window.__preview && el.open && el.querySelector('input').value === 'abc'; })()`,
    );
    await set('#tone', tone);
    await expect(
      'preview: tone not restored',
      `document.querySelector('#tone').value === '${tone}'`,
    );

    await tab('settings');
    await click('#settings-writing');
    const instructions = await run<string>(
      `window.sozyaz.getSettings().then((s) => s.instructions)`,
    );
    await expect(
      'missing .instructions textarea',
      `(() => { const el = document.querySelector('.instructions textarea'); if (!el) return false; el.focus(); return true; })()`,
    );
    await run(
      `__ui.set('.instructions textarea', 'Kısa yaz.') && window.dispatchEvent(new KeyboardEvent('keydown', { ctrlKey: true, code: 'Digit1', key: '1', bubbles: true }))`,
    );
    await expect(
      'instructions: Ctrl+1 did not open Home',
      `!!document.querySelector('#nav-history[aria-current="page"]')`,
    );
    await sleep(800);
    await expect(
      'instructions: lost when the tab changed without a blur',
      `window.sozyaz.getSettings().then((s) => s.instructions === 'Kısa yaz.')`,
    );
    await tab('settings');
    await expect(
      'instructions: saved text not shown again',
      `document.querySelector('.instructions textarea')?.value === 'Kısa yaz.'`,
    );
    const offset = await run<number>(`__ui.offset('.instructions textarea')`);
    await set('.instructions textarea', 'Kısa yaz. Madde kullan.');
    await expect(
      'instructions: not saved after typing stopped',
      `window.sozyaz.getSettings().then((s) => s.instructions === 'Kısa yaz. Madde kullan.')`,
    );
    await expect(
      'instructions: no saved notice',
      `['Kaydedildi', 'Saved'].includes(document.querySelector('.instructions [role="status"]')?.textContent)`,
    );
    if (Math.abs((await run<number>(`__ui.offset('.instructions textarea')`)) - offset) > 0.5)
      throw new Error('instructions: saved notice moved the field');
    const send = win.webContents.send;
    win.webContents.send = (channel: string, ...args: unknown[]) => {
      if (channel === 'settings:changed')
        setTimeout(() => send.call(win.webContents, channel, ...args), 800);
      else send.call(win.webContents, channel, ...args);
    };
    try {
      await set('.instructions textarea', 'ab');
      await sleep(600);
      await set('.instructions textarea', 'abc');
      await sleep(600);
      await set('.instructions textarea', 'abcd');
      const end = Date.now() + 2000;
      while (Date.now() < end) {
        if (
          (await run<string>(`document.querySelector('.instructions textarea').value`)) !== 'abcd'
        )
          throw new Error('instructions: a late save echo replaced typed text');
        await sleep(50);
      }
    } finally {
      win.webContents.send = send;
    }
    await expect(
      'instructions: typed text not saved after late save echoes',
      `window.sozyaz.getSettings().then((s) => s.instructions === 'abcd')`,
    );
    const outside = instructions === 'abcd' ? '' : instructions;
    await run(
      `window.sozyaz.updateSettings({ instructions: ${JSON.stringify(outside)} }).then(() => true)`,
    );
    await expect(
      'instructions: field kept stale text after an outside change',
      `document.querySelector('.instructions textarea')?.value === ${JSON.stringify(outside)}`,
    );
    if (outside !== instructions)
      await run(
        `window.sozyaz.updateSettings({ instructions: ${JSON.stringify(instructions)} }).then(() => true)`,
      );
  } finally {
    await run(`window.sozyaz.updateSettings(${saved}).then(() => true)`);
  }
  await tab('dictate');

  hud('processing');
  await expect(
    'mic button: enabled while processing',
    `document.querySelector('#studio-dictate-btn')?.disabled === true`,
  );
  await expect(
    'nav: the processing dot has no accessible name',
    `!!document.querySelector('#nav-dictate .dot.live') && ${NAMED_DOTS}`,
  );
  hud('idle');
  await expect(
    'mic button: still disabled after processing',
    `document.querySelector('#studio-dictate-btn')?.disabled === false`,
  );

  for (let i = 1; i <= 12; i++) {
    const finalText = `Take ${i}: please review the onboarding flow, list the three slowest steps, and suggest one concrete change for each of them with a short reason and an example.`;
    win.webContents.send('dictation:result', {
      finalText,
      rawWhisperText: finalText,
      stage1Text: finalText,
      usedLlm: false,
      durationMs: 1000,
      pasted: false,
      pasteMethod: 'studio-scratchpad',
      source: 'studio-test',
      ...(i === 12 && {
        needsReview: true,
        review: [{ reason: 'number', source: 'Üç adımı listele.', output: finalText }],
      }),
    } satisfies DictationCompletedEvent);
  }
  await expect(
    'scratchpad: did not scroll to the new take',
    `(() => { const el = document.querySelector('#scratchpad-editor'); return !!el && el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 2; })()`,
  );
  await expect(
    'last dictation: review notes touch the Copy button',
    `(() => { const notes = document.querySelector('details.diff[open] .review'); const next = notes?.nextElementSibling; return !!next && next.getBoundingClientRect().top - notes.getBoundingClientRect().bottom >= 11.5; })()`,
  );
  await click('.banner[role="alert"]:not(#settings-issue) button');

  const takes = ['Run the tests and summarise the result.', 'Keep the public API unchanged.'];
  const entry = (id: string, finalText: string, needsReview = false): HistoryEntry => ({
    id,
    createdAt: new Date().toISOString(),
    mode: 'tr-to-en',
    spokenLanguage: 'turkish',
    rawWhisperText: finalText,
    stage1Text: finalText,
    finalText,
    usedLlm: false,
    whisperModel: 'onnx-community/whisper-base',
    durationMs: 100,
    audioDurationMs: 30000,
    pasted: false,
    pasteMethod: 'clipboard-only',
    source: 'hotkey',
    needsReview,
  });
  win.webContents.send(
    'history:changed',
    takes.map((finalText, i) => entry('smoke-' + i, finalText, i === 1)),
  );
  await tab('history');
  await expect(
    'history: entries not shown',
    `document.querySelectorAll('article.card').length === 2`,
  );
  await set('main select', 'review');
  await expect(
    'history: totals not limited to the shown entries',
    `/^1 (\\/|of) 2 \\S+ · 5 (kelime|words) · 0[.,]5 (dk|min)$/.test(document.querySelector('p.meta')?.textContent ?? '')`,
  );
  await set('main select', 'all');
  await expect(
    'history: filter not cleared',
    `document.querySelectorAll('article.card').length === 2`,
  );
  const firstTop = await run<number>(
    `document.querySelector('article.card').getBoundingClientRect().top`,
  );
  for (let i = 0; i < takes.length; i++)
    await expect(
      'history: missing add button',
      `__ui.press(['Karalamaya ekle', 'Add to scratchpad'])`,
    );
  await expect(
    'history: no added notice',
    `!!document.querySelector('.history-added[role="status"]')`,
  );
  if (
    Math.abs(
      (await run<number>(`document.querySelector('article.card').getBoundingClientRect().top`)) -
        firstTop,
    ) > 0.5
  )
    throw new Error('history: added notice moved the entries');
  await expect(
    'history: missing Open Scratchpad',
    `__ui.press(['Karalamayı aç', 'Open Scratchpad'])`,
  );
  await expect(
    'scratchpad: entries added from History are out of sight',
    `(() => { const el = document.querySelector('#scratchpad-editor'); const box = el?.getBoundingClientRect(); const main = document.querySelector('main')?.getBoundingClientRect(); return !!el && !!box && !!main && el.value.endsWith(${JSON.stringify(takes[1])}) && el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 2 && box.bottom > main.top && box.bottom <= main.bottom + 1; })()`,
  );
  win.webContents.send(
    'history:changed',
    Array.from({ length: 12 }, (_, i) => entry('smoke-long-' + i, takes[i % 2])),
  );
  await tab('history');
  await expect(
    'history: long list not shown',
    `document.querySelectorAll('article.card').length === 12`,
  );
  const card = `document.querySelectorAll('article.card')[9]`;
  const cardTop = await run<number>(
    `${card}.scrollIntoView({ block: 'center' }); ${card}.getBoundingClientRect().top`,
  );
  await expect(
    'history: missing add button further down the list',
    `[...${card}.querySelectorAll('button')].some((b) => ['Karalamaya ekle', 'Add to scratchpad'].includes(b.textContent) && (b.click(), true))`,
  );
  await expect(
    'history: added notice out of sight further down the list',
    `(() => { const box = document.querySelector('.history-added')?.getBoundingClientRect(); const main = document.querySelector('main'); const view = main.getBoundingClientRect(); return !!box && main.scrollTop > 0 && box.top >= view.top && box.bottom <= view.bottom; })()`,
  );
  if (Math.abs((await run<number>(`${card}.getBoundingClientRect().top`)) - cardTop) > 0.5)
    throw new Error('history: added notice moved the entries further down the list');
  if (issue === 'unreadable') {
    await tab('settings');
    await expect('missing restore defaults', `__ui.press(['Varsayılana dön', 'Restore defaults'])`);
    await expect(
      'missing reset confirmation',
      `__ui.press(['Ayarları ve sözlüğü sıfırla', 'Reset settings and glossary'])`,
    );
    await expect(
      'settings notice: kept after restoring defaults',
      `!document.querySelector('#settings-issue')`,
    );
    await expect(
      'settings: still unsaved after restoring defaults',
      `window.sozyaz.getCapabilities().then((c) => !c.settingsIssue)`,
    );
  }
  process.stdout.write('SOZYAZ_UI_CHECKS_OK\n');
}
