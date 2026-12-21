import { describe, expect, it } from 'vitest';
import {
  computeAudioStats,
  isAudioSilent,
  isKnownWhisperSilenceHallucination,
  stripHallucinatedEdges,
  trimSilence,
  WHISPER_SAMPLE_RATE,
} from '../src/main/cleanup/hallucinations';

describe('audio silence gate and Whisper hallucination filter', () => {
  it('flags empty, too-short, or silent audio buffers', () => {
    const empty = new Float32Array(0);
    expect(isAudioSilent(empty)).toBe(true);

    const tooShort = new Float32Array(Math.round(WHISPER_SAMPLE_RATE * 0.15)).fill(0.2);
    expect(isAudioSilent(tooShort)).toBe(true);

    const deadAir = new Float32Array(WHISPER_SAMPLE_RATE).fill(0.0005);
    expect(isAudioSilent(deadAir)).toBe(true);

    const spoken = new Float32Array(WHISPER_SAMPLE_RATE);
    for (let i = 0; i < spoken.length; i++) {
      spoken[i] = Math.sin(i * 0.1) * 0.08;
    }
    expect(isAudioSilent(spoken)).toBe(false);
    expect(computeAudioStats(spoken).durationMs).toBe(1000);
  });

  it('trims leading and trailing silence while preserving active speech padding', () => {
    const samples = new Float32Array(WHISPER_SAMPLE_RATE * 2).fill(0.0001);
    // Put active speech between 0.8s and 1.2s
    for (let i = 12800; i < 19200; i++) {
      samples[i] = 0.25;
    }
    const trimmed = trimSilence(samples, 0.008, 1600);
    expect(trimmed.length).toBeLessThan(samples.length);
    expect(trimmed.length).toBeGreaterThanOrEqual(6400);
  });

  it('filters common Whisper silence hallucinations in English and Turkish', () => {
    expect(isKnownWhisperSilenceHallucination('Thank you for watching.', false)).toBe(true);
    expect(isKnownWhisperSilenceHallucination('Altyazı M.K.', false)).toBe(true);
    expect(isKnownWhisperSilenceHallucination('İzlediğiniz için teşekkürler.', false)).toBe(true);
    expect(isKnownWhisperSilenceHallucination('...', false)).toBe(true);
    expect(isKnownWhisperSilenceHallucination('Thank you.', true)).toBe(true);
    expect(isKnownWhisperSilenceHallucination('Thank you.', false)).toBe(false);
    expect(isKnownWhisperSilenceHallucination('Let us check the pull request.', true)).toBe(false);
  });

  it.each([
    'Altyazıları İngilizceye çevir.',
    'Altyazıyı senkronize et.',
    'Altyazı dosyasını aç.',
    'MBC dizisini özetle.',
    'MBC kanalındaki haberi kısaca özetle.',
    'www.example.com',
    'Teşekkürler.',
    'Thank you.',
    'Subtitles by default should stay off in the player settings.',
    'Transcribed by Whisper, this text still needs a manual review before publishing.',
    'Let us check the pull request.',
    '(Not: toplantı saat üçte',
    '* Kodu incele',
    '(Gülüşmeler) Tamam.',
  ])('keeps real dictation: %s', (text) => {
    expect(isKnownWhisperSilenceHallucination(text, false)).toBe(false);
  });

  it.each([
    'Altyazı M.K.',
    'Altyazılar M.K.',
    'Altyazı: M.K.',
    'Çeviri ve Altyazı M.K.',
    'Altyazı M.K. tarafından hazırlanmıştır.',
    'İzlediğiniz için teşekkür ederiz.',
    'Bir sonraki videoda görüşmek üzere.',
    'Thank you so much for watching!',
    'THANKS FOR WATCHING',
    'Subtitles by the Amara.org community',
    'MBC 뉴스 이덕영입니다.',
    '[Müzik]',
    '(Müzik)',
    '[MUSIC]',
    '...',
    '♪',
    '♪♪♪',
    '♪ Müzik ♪',
    '*müzik*',
    '[Müzik] [Alkış]',
    '[BLANK_AUDIO]',
  ])('always drops a phantom line: %s', (text) => {
    expect(isKnownWhisperSilenceHallucination(text, false)).toBe(true);
  });

  it.each(['Bye bye.', 'www.example.com', 'ご視聴ありがとうございました'])(
    'drops %s only when the audio was quiet',
    (text) => {
      expect(isKnownWhisperSilenceHallucination(text, false)).toBe(false);
      expect(isKnownWhisperSilenceHallucination(text, true)).toBe(true);
    },
  );

  it('checks many music tags before a real sentence in linear time', () => {
    const inputs = [
      '♪ la la la ♪ '.repeat(40) + 'Şimdi kodu incele ve bulduğun hataları tek tek düzelt lütfen.',
      '♪ '.repeat(40) + 'Kodu incele ve hataları düzelt, sonra da testi çalıştır lütfen.',
      '('.repeat(40) + 'x'.repeat(50),
      '*'.repeat(500) + ']]',
    ];
    const started = performance.now();
    for (const text of inputs) {
      expect(isKnownWhisperSilenceHallucination(text, false)).toBe(false);
      stripHallucinatedEdges(text);
    }
    expect(performance.now() - started).toBeLessThan(200);
  });

  it('strips phantom sentences and tags at the edges of real dictation', () => {
    expect(stripHallucinatedEdges('Kodu incele. İzlediğiniz için teşekkürler.')).toBe(
      'Kodu incele.',
    );
    expect(stripHallucinatedEdges('Altyazı M.K. Kodu incele.')).toBe('Kodu incele.');
    expect(stripHallucinatedEdges('Raporu gönder. Teşekkürler.')).toBe(
      'Raporu gönder. Teşekkürler.',
    );
    expect(stripHallucinatedEdges('Kodu [Müzik] incele.')).toBe('Kodu incele.');
    expect(stripHallucinatedEdges('Kodu incele [Müzik].')).toBe('Kodu incele.');
    expect(stripHallucinatedEdges('Kodu incele.\n\n[Müzik] Sonra test et.')).toBe(
      'Kodu incele.\n\nSonra test et.',
    );
    const phantom = 'İzlediğiniz için teşekkürler.';
    expect(stripHallucinatedEdges(phantom)).toBe(phantom);
    expect(isKnownWhisperSilenceHallucination(stripHallucinatedEdges(phantom), false)).toBe(true);
  });
});
