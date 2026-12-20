import { describe, expect, it } from 'vitest';
import {
  buildCleanupChatMessages,
  deterministicSmartCleanup,
  validateCleanedOutput,
} from '../src/main/cleanup/smartCleanup';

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
