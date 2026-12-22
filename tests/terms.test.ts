import { describe, expect, it } from 'vitest';
import { spokenForms, technicalTerms } from '../src/main/cleanup/terms';
import { echoesHint, speechHint } from '../src/main/ml/hint';

describe('technical terms in Turkish speech', () => {
  it.each([
    ['Bek end loglarına bak.', 'Backend loglarına bak.'],
    ['bekan loglarına bak', 'backend loglarına bak'],
    ['Şu komponenti düzelt.', "Şu component'i düzelt."],
    ['Brenci mörç et.', "Branch'i merge et."],
    ['Graph Q.L. sorgusu yaz.', 'GraphQL sorgusu yaz.'],
    ["Rejects'de hata var.", "Regex'de hata var."],
    ['Fast API ile yaz.', 'FastAPI ile yaz.'],
    ['supabeysde yeni tablo aç', "Supabase'de yeni tablo aç"],
    ['Diploy ettikten sonra bak.', 'Deploy ettikten sonra bak.'],
    ["Merch'et ve kapat.", 'Merge et ve kapat.'],
    ['Dart mode bozuk.', 'Dark mode bozuk.'],
    ["useEffect hukuku'nu kaldır.", "useEffect hook'unu kaldır."],
    ["Cloud'a bu promptu ver.", "Claude'a bu prompt'u ver."],
    ['web soket bağlantısı koptu', 'WebSocket bağlantısı koptu'],
    ['cevabı stream at, limiti aşma', 'cevabı stream et, limiti aşma'],
    ['bir commit at ve log atma', 'bir commit at ve log atma'],
  ])('%s', (heard, written) => expect(technicalTerms(heard, true)).toBe(written));

  it.each([
    'Komite yarın toplanacak.',
    'Server Bey aradı, komisyona yazdık.',
    'Bunu daha önce bildi ama söylemedi.',
    'Branşı matematik, bağı bahçesi var.',
    'Elektronik posta geldi, reaktör durdu.',
    "Cloud'a yedek al.",
  ])('leaves ordinary Turkish alone: %s', (text) => expect(technicalTerms(text, true)).toBe(text));

  it.each([
    ['open the github repo and check typescript', 'open the GitHub repo and check TypeScript'],
    ['store it in super base', 'store it in Supabase'],
    ['I react to the merch on change', 'I react to the merch on change'],
    ['We use state machines here', 'We use state machines here'],
  ])('only fixes the casing in English: %s', (heard, written) =>
    expect(technicalTerms(heard, false)).toBe(written),
  );

  it('lists every spelling once', () => {
    const keys = spokenForms.map(({ key }) => key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.every((key) => key.length >= 2)).toBe(true);
  });
});

describe('speech hint', () => {
  it('mentions the personal dictionary, newest first, within a budget', () => {
    const terms = ['Koolify', 'Ayşe Nur'].map((word) => ({ heard: word, written: word }));
    expect(speechHint(terms, false)).toBe('Bugün Ayşe Nur ve Koolify hakkında konuşuyoruz.');
    expect(speechHint([], false)).toBe('');
    expect(speechHint([], false, [{ trigger: 'e-posta imzam' }])).toContain('e-posta imzam');
    expect(speechHint([], true)).toContain('pull request');
    const many = Array.from({ length: 100 }, (_, i) => ({ heard: 'x', written: 'Kelime' + i }));
    expect(speechHint(many, false).length).toBeLessThan(330);
  });
  it('notices when Whisper reads the hint back', () => {
    const hint = speechHint([], true);
    expect(
      echoesHint("Commit'ten sonra pull request aç, frontend'i Vercel'e deploy et.", hint),
    ).toBe(true);
    expect(echoesHint("Frontend'i Vercel'e deploy et.", hint)).toBe(false);
  });
});
