import { describe, expect, it } from 'vitest';
import {
  buildCleanupChatMessages,
  deterministicSmartCleanup,
  validateCleanedOutput,
} from '../src/main/cleanup/smartCleanup';
import { translationChunks } from '../src/main/ml/translation';

describe('deterministicSmartCleanup', () => {
  it('strips Turkish fillers while strictly preserving genuine Turkish "şey" phrases', () => {
    expect(
      deterministicSmartCleanup('Şey, yani yarın backend deploy edelim yani', {
        targetLanguage: 'turkish',
      }),
    ).toBe('Yarın backend deploy edelim.');

    expect(
      deterministicSmartCleanup('hiçbir şey değişmedi', {
        targetLanguage: 'turkish',
      }),
    ).toBe('Hiçbir şey değişmedi.');

    expect(
      deterministicSmartCleanup('başka bir şey konuşalım', {
        targetLanguage: 'turkish',
      }),
    ).toBe('Başka bir şey konuşalım.');

    expect(
      deterministicSmartCleanup('her şey yolunda', {
        targetLanguage: 'turkish',
      }),
    ).toBe('Her şey yolunda.');
  });

  it('strips English hesitations, fillers, and repeated word stutters', () => {
    expect(
      deterministicSmartCleanup("Uh, um, let's let's merge the the pull request, you know, I mean", {
        targetLanguage: 'english',
      }),
    ).toBe("Let's merge the pull request.");

    expect(
      deterministicSmartCleanup('i think what I mean is clear', {
        targetLanguage: 'english',
      }),
    ).toBe('I think what I mean is clear.');

    expect(
      deterministicSmartCleanup(
        'When I saw that stamp on the passport, I mean, when the family permit was suddenly approved, I was surprised.',
        { targetLanguage: 'english' },
      ),
    ).toBe(
      'When I saw that stamp on the passport, when the family permit was suddenly approved, I was surprised.',
    );
  });

  it('resolves English mid-sentence self-corrections to only the final intent', () => {
    expect(
      deterministicSmartCleanup(
        "Let's meet on Tuesday, no sorry on Wednesday for sprint planning",
        { targetLanguage: 'english' },
      ),
    ).toBe("Let's meet on Wednesday for sprint planning.");

    expect(
      deterministicSmartCleanup("at two o'clock, no actually at three o'clock", {
        targetLanguage: 'english',
      }),
    ).toBe("At three o'clock.");

    expect(
      deterministicSmartCleanup('Deploy to staging, sorry I mean production', {
        targetLanguage: 'english',
      }),
    ).toBe('Deploy to production.');

    expect(
      deterministicSmartCleanup('send it to Ali, wait no to Ayşe', {
        targetLanguage: 'english',
      }),
    ).toBe('Send it to Ayşe.');
  });

  it('resolves Turkish mid-sentence self-corrections and preserves Turkish İ capitalization', () => {
    expect(
      deterministicSmartCleanup('Saat ikide, hayır pardon saat üçte buluşalım', {
        targetLanguage: 'turkish',
      }),
    ).toBe('Saat üçte buluşalım.');

    expect(
      deterministicSmartCleanup('Salı günü, yok hayır çarşamba günü toplantı yapalım', {
        targetLanguage: 'turkish',
      }),
    ).toBe('Çarşamba günü toplantı yapalım.');

    expect(
      deterministicSmartCleanup('ilk olarak api loglarına bakalım', {
        targetLanguage: 'turkish',
      }),
    ).toBe('İlk olarak API loglarına bakalım.');
  });

  it('preserves canonical casing for technical acronyms while keeping English verb "react" lowercase', () => {
    expect(
      deterministicSmartCleanup(
        'please open a pr on github using typescript and docker for the api',
        { targetLanguage: 'english' },
      ),
    ).toBe('Please open a PR on GitHub using TypeScript and Docker for the API.');

    expect(
      deterministicSmartCleanup('how did the users react to the new react component', {
        targetLanguage: 'english',
      }),
    ).toBe('How did the users react to the new React component.');
  });

  it('preserves Turkish word "er", resolves period-separated self-corrections, and auto-detects Turkish İ casing', () => {
    expect(
      deterministicSmartCleanup('Yani er ya da geç bu işi bitireceğiz', {
        targetLanguage: 'turkish',
      }),
    ).toBe('Er ya da geç bu işi bitireceğiz.');

    expect(
      deterministicSmartCleanup("Let's meet on Tuesday. No, sorry, on Wednesday.", {
        targetLanguage: 'english',
      }),
    ).toBe("Let's meet on Wednesday.");

    expect(
      deterministicSmartCleanup('ilk önce şunu kontrol edelim', {
        targetLanguage: 'auto',
      }),
    ).toBe('İlk önce şunu kontrol edelim.');
  });
});

describe('spoken correction markers inside ordinary sentences', () => {
  it.each([
    ['english', 'There are actually no errors in the log.'],
    ['english', 'Please make that function async.'],
    ['english', 'Can you make that button bigger?'],
    ['english', 'There is no wait time between requests.'],
    ['english', 'We actually no longer need this function.'],
    ['english', 'I mean it when I say this is urgent.'],
    ['english', 'I checked the logs, actually no errors were found.'],
    ['turkish', 'Kodu düzeltiyorum şimdi testleri çalıştır'],
    ['turkish', 'Ben bu hatayı düzeltiyorum, sen de testleri yaz'],
    ['turkish', 'Dosyada sorun yok, pardon bir bakayım'],
    ['turkish', 'Metni düzelt, son cümleyi sil ve özetle'],
  ] as const)('keeps every word of %s "%s"', (targetLanguage, input) => {
    const expected = /[.?]$/u.test(input) ? input : input + '.';
    expect(deterministicSmartCleanup(input, { targetLanguage })).toBe(expected);
  });

  it.each([
    ['english', 'Deploy to staging, no wait to production', 'Deploy to production.'],
    ['english', 'Send it at two, actually no, at three.', 'Send it at three.'],
    ['turkish', "Raporu Ali'ye, düzeltiyorum, Ayşe'ye gönder", "Raporu Ayşe'ye gönder."],
    ['english', 'I mean, we should refactor this.', 'We should refactor this.'],
    ['english', 'Deploy to staging sorry I mean production', 'Deploy to production.'],
    ['english', 'Send the report to Ali sorry I mean Ayşe.', 'Send the report to Ayşe.'],
  ] as const)('still resolves %s "%s"', (targetLanguage, input, expected) => {
    expect(deterministicSmartCleanup(input, { targetLanguage })).toBe(expected);
  });

  it('resolves a late correction after several ordinary uses of marker phrases', () => {
    const input =
      'There is no wait time. We actually no longer need it. I have no sorry excuse. ' +
      'There is wait no queue. Deploy to staging, no wait, to production. ' +
      'Send it at two, actually no, at three.';
    expect(deterministicSmartCleanup(input, { targetLanguage: 'english' })).toBe(
      'There is no wait time. We actually no longer need it. I have no sorry excuse. ' +
        'There is wait no queue. Deploy to production. Send it at three.',
    );
  });
});

describe('Turkish fidelity', () => {
  it.each([
    ['turkish', 'Madde madde yaz', 'Madde madde yaz.'],
    ['turkish', 'Hemen hemen bitti', 'Hemen hemen bitti.'],
    ['turkish', 'Zaman zaman hata veriyor', 'Zaman zaman hata veriyor.'],
    ['turkish', 'Bu bu fonksiyon çalışmıyor', 'Bu fonksiyon çalışmıyor.'],
    ['turkish', 'İki şey istiyorum hız ve güvenlik', 'İki şey istiyorum hız ve güvenlik.'],
    ['turkish', 'En önemli şey güvenlik', 'En önemli şey güvenlik.'],
    ['turkish', 'Kodu incele ve şey testleri yaz', 'Kodu incele ve testleri yaz.'],
    ['turkish', 'Bunu, şey, veritabanına kaydet', 'Bunu, veritabanına kaydet.'],
    [
      'turkish',
      'kullanıcı adı, e-posta vb. alanları ekle',
      'Kullanıcı adı, e-posta vb. alanları ekle.',
    ],
    ['english', 'use a queue, i.e. a list of jobs', 'Use a queue, i.e. a list of jobs.'],
    ['english', 'first do this. then do that', 'First do this. Then do that.'],
    ['turkish', 'Bunu sil, yani tamamen kaldır', 'Bunu sil, tamamen kaldır.'],
    ['turkish', 'Kodu incele, yani, hataları bul.', 'Kodu incele, hataları bul.'],
    ['turkish', 'Kodu incele, yani.', 'Kodu incele.'],
    [
      'turkish',
      'Kod çalışmıyor, hani dün konuştuğumuz hata var ya.',
      'Kod çalışmıyor, dün konuştuğumuz hata var ya.',
    ],
    ['turkish', 'Bu çalışıyor mu', 'Bu çalışıyor mu?'],
    ['turkish', 'geldi mi gitti mi bilmiyorum', 'Geldi mi gitti mi bilmiyorum.'],
    ['auto', 'madde madde yaz', 'Madde madde yaz.'],
    ['turkish', 'Iıı, kodu incele.', 'Kodu incele.'],
    ['turkish', 'Bölüm II hazır.', 'Bölüm II hazır.'],
    ['turkish', 'Cevap 42. Yani bunu yaz.', 'Cevap 42. Bunu yaz.'],
    ['turkish', 'Toplam 15. Şey, bunu rapora ekle.', 'Toplam 15. Bunu rapora ekle.'],
    [
      'english',
      'Set the retry count to 3. Uh then run the tests.',
      'Set the retry count to 3. Then run the tests.',
    ],
    ['turkish', 'Kodu incele, yani, hani, hataları bul', 'Kodu incele, hataları bul.'],
    ['turkish', 'Kodu incele, hani, yani, hataları bul', 'Kodu incele, hataları bul.'],
    ['turkish', 'Eee, yani, hani nasıl desem, kodu sadeleştir.', 'Nasıl desem, kodu sadeleştir.'],
    ['turkish', 'Kodu incele. Iıı, testleri yaz.', 'Kodu incele. Testleri yaz.'],
    ['turkish', 'Port 8080. Iıı, sunucuyu yeniden başlat.', 'Port 8080. Sunucuyu yeniden başlat.'],
    ['english', 'Open the file. Um, then run the tests.', 'Open the file. Then run the tests.'],
  ] as const)('%s "%s"', (targetLanguage, input, expected) => {
    expect(deterministicSmartCleanup(input, { targetLanguage })).toBe(expected);
  });

  it('does not start a new sentence after a Turkish ordinal', () => {
    const out = deterministicSmartCleanup('listedeki 3. satırı sil', { targetLanguage: 'turkish' });
    expect(out).toBe('Listedeki 3. satırı sil.');
    expect(translationChunks(out)).toHaveLength(1);
  });

  it('keeps a Turkish sentence break after a number when a filler opened the next sentence', () => {
    const out = deterministicSmartCleanup('Cevap 42. Yani bunu yaz.', {
      targetLanguage: 'turkish',
    });
    expect(translationChunks(out)).toHaveLength(2);
  });

  it.each([
    'Fix the login bug. Set the timeout to 30. Add a test for it. Do not change the API.',
    'Set the limit to 10. Add a test for it.',
    'Add logging, metrics, etc. Write tests for them.',
    'Schedule it for 5 p.m. Send the invite.',
  ])('keeps the sentence start after a number or abbreviation in prompt tone: "%s"', (input) => {
    const out = deterministicSmartCleanup(input, { targetLanguage: 'english', tone: 'prompt' });
    expect(out).toBe(input);
  });

  it.each([
    ['turkish', 'Listedeki 3. pardon 4. satırı sil.', 'Listedeki 4. satırı sil.'],
    ['english', 'Schedule it for 5 p.m. sorry 6 p.m.', 'Schedule it for 6 p.m.'],
    ['english', 'Deploy at 3. no wait at 4', 'Deploy at 4.'],
  ] as const)(
    'resolves a correction right after a number or abbreviation (%s): "%s"',
    (targetLanguage, input, expected) => {
      expect(deterministicSmartCleanup(input, { targetLanguage })).toBe(expected);
    },
  );

  it.each([
    [
      'english',
      'Deploy at 5 p.m. to staging, no wait, to production',
      'Deploy at 5 p.m. to production.',
    ],
    ['english', 'Send it at 9 a.m. to Ali, sorry I mean to Ayşe', 'Send it at 9 a.m. to Ayşe.'],
    [
      'english',
      'Use a queue, i.e. a list of jobs, no wait, a list of tasks',
      'Use a queue, i.e. a list of tasks.',
    ],
    [
      'english',
      'Use a cache, e.g. redis for sessions, sorry I mean for tokens',
      'Use a cache, e.g. redis for tokens.',
    ],
    [
      'auto',
      'Deploy at 5 p.m. to staging, no wait, to production',
      'Deploy at 5 p.m. to production.',
    ],
    [
      'english',
      'Upgrade to version 3.5 on Tuesday, no sorry on Wednesday',
      'Upgrade to version 3.5 on Wednesday.',
    ],
    [
      'english',
      'Schedule the meeting at 9 a.m., no sorry at 11 a.m. tomorrow',
      'Schedule the meeting at 11 a.m. tomorrow.',
    ],
  ] as const)(
    'keeps an abbreviation or decimal intact when a later correction is resolved (%s): "%s"',
    (targetLanguage, input, expected) => {
      expect(deterministicSmartCleanup(input, { targetLanguage })).toBe(expected);
      expect(deterministicSmartCleanup(input, { targetLanguage, tone: 'prompt' })).toBe(expected);
    },
  );

  it.each([
    ['I fixed the bug! Sorry I mean the tests are green', 'I fixed the bug! The tests are green.'],
    ['Can you fix the bug? Sorry I mean the tests.', 'Can you fix the bug? The tests.'],
  ])('never reaches back across a question or exclamation mark: "%s"', (input, expected) => {
    expect(deterministicSmartCleanup(input, { targetLanguage: 'english' })).toBe(expected);
  });

  it.each([
    ['turkish', 'kullanıcı adı, e-posta vb. yani', 'Kullanıcı adı, e-posta vb.'],
    ['turkish', 'Bu listedeki 3. yani.', 'Bu listedeki 3.'],
    ['english', 'Add logging, metrics, etc. um', 'Add logging, metrics, etc.'],
  ] as const)(
    'keeps a single period when a trailing filler follows a number or abbreviation (%s): "%s"',
    (targetLanguage, input, expected) => {
      expect(deterministicSmartCleanup(input, { targetLanguage })).toBe(expected);
    },
  );

  it('lets the tone see the sentence end left by a trailing filler after a number', () => {
    const out = deterministicSmartCleanup('Add 3. um', {
      targetLanguage: 'english',
      tone: 'casual',
    });
    expect(out).toBe('Can you add 3?');
  });

  it.each(['Bu çalışıyor mu? Iıı.', 'Bu çalışıyor mu? ııı.'])(
    'drops the period of a filler stripped after a question mark: "%s"',
    (input) => {
      expect(deterministicSmartCleanup(input, { targetLanguage: 'turkish' })).toBe(
        'Bu çalışıyor mu?',
      );
    },
  );
});

describe('buildCleanupChatMessages', () => {
  it('builds a 3-shot chat prompt ending with the user draft', () => {
    const msgs = buildCleanupChatMessages('uh check the logs', 'tr-to-en');
    expect(msgs[0].role).toBe('system');
    expect(msgs[msgs.length - 1]).toEqual({
      role: 'user',
      content: 'uh check the logs',
    });
    expect(msgs.length).toBeGreaterThanOrEqual(7);
  });
});

describe('validateCleanedOutput', () => {
  it('rejects empty responses, chatbot preambles, and runaway hallucinations', () => {
    const fallback = "Let's meet at three o'clock to review the backend PR.";

    expect(validateCleanedOutput('', fallback)).toBe(fallback);
    expect(validateCleanedOutput('Sure! Here is the cleaned text: test', fallback)).toBe(fallback);
    expect(validateCleanedOutput('As an AI language model, I cannot do that.', fallback)).toBe(
      fallback,
    );
    expect(validateCleanedOutput('x '.repeat(200), fallback)).toBe(fallback);
    expect(validateCleanedOutput('Short', fallback)).toBe(fallback);
  });

  it('strips accidental quotes or prefixes and accepts valid rewrites', () => {
    const fallback = 'Tomorrow at three let us review the backend PR.';
    expect(validateCleanedOutput('"Tomorrow at three, let us review the backend PR."', fallback)).toBe(
      'Tomorrow at three, let us review the backend PR.',
    );
    expect(validateCleanedOutput('Cleaned: Tomorrow at three, let us review the backend PR.', fallback)).toBe(
      'Tomorrow at three, let us review the backend PR.',
    );
  });
});

it('rejects edits that change a prompt’s numbers, code or URLs', () => {
  const draft = 'Run `npm test` 12 times and visit https://example.org';
  for (const altered of [draft.replace('12', '2'), draft.replace('npm', 'pnpm'), draft.replace('.org', '.net')]) {
    expect(validateCleanedOutput(altered, draft)).toBe(draft);
  }
});
