import React, { useEffect, useState } from 'react';
import type {
  AppSettings,
  CleanupPreviewResult,
  DictationCompletedEvent,
  DictationMode,
  HudPayload,
} from '../../../shared/types';
import { formatAcceleratorForDisplay } from '../../../shared/hotkeys';

interface DictateStudioProps {
  settings: AppSettings;
  platform: NodeJS.Platform;
  whisperReady: boolean;
  llmReady: boolean;
  hudPhase: HudPayload['phase'];
  lastResult: DictationCompletedEvent | null;
  scratchpadText: string;
  onScratchpadChange: (next: string) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onOpenModels: () => void;
}

const SAMPLE_PHRASES: Array<{ label: string; mode: DictationMode; text: string }> = [
  {
    label: 'Turkish + English Mixed',
    mode: 'tr-to-en',
    text: 'Uh tomorrow at two, no sorry at three let us review the backend pull request, I mean.',
  },
  {
    label: 'Turkish Self-Correction',
    mode: 'same-language',
    text: 'Şey yani saat ikide, hayır pardon saat üçte backend api loglarına bakalım yani.',
  },
  {
    label: 'Preserves "bir şey"',
    mode: 'same-language',
    text: 'Şey aslında hiçbir şey değişmedi ama başka bir şey daha kontrol edelim.',
  },
];

export const DictateStudio: React.FC<DictateStudioProps> = ({
  settings,
  platform,
  whisperReady,
  llmReady,
  hudPhase,
  lastResult,
  scratchpadText,
  onScratchpadChange,
  onUpdateSettings,
  onOpenModels,
}) => {
  const [copiedScratchpad, setCopiedScratchpad] = useState(false);
  const [showDiff, setShowDiff] = useState(true);
  const [sampleInput, setSampleInput] = useState(SAMPLE_PHRASES[0].text);
  const [previewMode, setPreviewMode] = useState<DictationMode>(settings.mode);
  const [previewResult, setPreviewResult] = useState<CleanupPreviewResult | null>(null);
  const [runningPreview, setRunningPreview] = useState(false);

  useEffect(() => {
    setPreviewMode(settings.mode);
  }, [settings.mode]);

  const isListening = hudPhase === 'listening';
  const isProcessing = hudPhase === 'processing';
  const hotkeyText = formatAcceleratorForDisplay(settings.hotkey, platform);

  const handleToggleStudioDictation = async () => {
    if (isListening) {
      await window.fisilda.stopStudioDictation();
    } else {
      await window.fisilda.startStudioDictation();
    }
  };

  const handleCopyScratchpad = async () => {
    if (!scratchpadText.trim()) return;
    await window.fisilda.copyToClipboard(scratchpadText);
    setCopiedScratchpad(true);
    setTimeout(() => setCopiedScratchpad(false), 1500);
  };

  const handleRunPreview = async () => {
    if (!sampleInput.trim()) return;
    setRunningPreview(true);
    try {
      const res = await window.fisilda.testSmartCleanup(
        sampleInput,
        previewMode,
        settings.cleanupTier === 'rules-and-llm' && llmReady,
      );
      setPreviewResult(res);
    } finally {
      setRunningPreview(false);
    }
  };

  return (
    <>
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Dictation Language &amp; Translation Mode</h2>
            <p className="card-desc">
              Choose whether Fısılda translates Turkish speech directly into clean English or writes in the spoken language.
            </p>
          </div>
          <span className="kbd" title="Global quick mode toggle shortcut">
            Switch: {formatAcceleratorForDisplay(settings.modeSwitchHotkey, platform)}
          </span>
        </div>

        <div className="mode-grid">
          <button
            type="button"
            className={`mode-option ${settings.mode === 'tr-to-en' ? 'selected' : ''}`}
            onClick={() => void onUpdateSettings({ mode: 'tr-to-en' })}
          >
            <div className="mode-option-top">
              <span className="mode-option-title">Speak Turkish → Write English</span>
              <span className="mode-tag">TR → EN</span>
            </div>
            <p className="mode-option-copy">
              Speak naturally in Turkish (including mixed English tech words like pull request, backend, or deploy). Fısılda writes polished English.
            </p>
          </button>

          <button
            type="button"
            className={`mode-option ${settings.mode === 'same-language' ? 'selected' : ''}`}
            onClick={() => void onUpdateSettings({ mode: 'same-language' })}
          >
            <div className="mode-option-top">
              <span className="mode-option-title">Same Language Dictation</span>
              <span className="mode-tag">TR / EN</span>
            </div>
            <p className="mode-option-copy">
              Transcribe and clean speech in the same language you speak — Turkish, English, or automatic detection.
            </p>
          </button>
        </div>

        {settings.mode === 'same-language' && (
          <div className="segmented-row">
            <span className="segmented-label">Spoken language</span>
            <div className="segmented" role="group" aria-label="Spoken language">
              {(
                [
                  ['turkish', 'Turkish'],
                  ['english', 'English'],
                  ['auto', 'Auto-detect'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`segmented-btn ${settings.sameLanguageSource === val ? 'active' : ''}`}
                  onClick={() => void onUpdateSettings({ sameLanguageSource: val })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="segmented-row">
          <div>
            <span className="segmented-label">Smart AI Cleanup</span>
            <div className="setting-hint">
              {settings.cleanupTier === 'rules-and-llm'
                ? llmReady
                  ? 'Active: Instant Smart Rules + Local Qwen Instruct polish.'
                  : 'Using Instant Smart Rules until a local Qwen Instruct model is downloaded.'
                : settings.cleanupTier === 'rules-only'
                  ? 'Active: <1ms deterministic filler removal, stutter collapse & self-correction repair.'
                  : 'Raw Whisper output without post-cleanup.'}
            </div>
          </div>
          <div className="segmented" role="group" aria-label="Smart AI cleanup tier">
            {(
              [
                ['rules-and-llm', 'Rules + Local LLM'],
                ['rules-only', 'Instant Rules'],
                ['off', 'Off'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`segmented-btn ${settings.cleanupTier === val ? 'active' : ''}`}
                onClick={() => void onUpdateSettings({ cleanupTier: val })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Live Dictation Scratchpad</h2>
            <p className="card-desc">
              Test offline dictation right here, or focus any app (VS Code, Slack, browser) and press{' '}
              <span className="kbd">{hotkeyText}</span>.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            {!whisperReady && (
              <button type="button" className="btn btn-sm" onClick={onOpenModels}>
                Get Whisper Model
              </button>
            )}
            <button
              type="button"
              className={`btn ${isListening ? 'btn-danger' : 'btn-primary'}`}
              disabled={isProcessing || (!whisperReady && !isListening)}
              onClick={() => void handleToggleStudioDictation()}
            >
              {isListening
                ? 'Stop & Transcribe'
                : isProcessing
                  ? 'Processing Offline…'
                  : 'Start Studio Dictation'}
            </button>
          </div>
        </div>

        <textarea
          className="scratchpad-textarea"
          value={scratchpadText}
          onChange={(e) => onScratchpadChange(e.target.value)}
          placeholder="Your cleaned English (or Turkish) dictation appears here. Hold your global hotkey anywhere else to auto-paste directly into any editor or chat box."
        />

        <div className="scratchpad-footer">
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void handleCopyScratchpad()}
              disabled={!scratchpadText.trim()}
            >
              {copiedScratchpad ? 'Copied!' : 'Copy Text'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onScratchpadChange('')}
              disabled={!scratchpadText}
            >
              Clear
            </button>
          </div>
          {lastResult && lastResult.finalText && (
            <button
              type="button"
              className="chip-btn"
              onClick={() => setShowDiff((v) => !v)}
            >
              {showDiff ? 'Hide Cleanup Diff' : 'Show Cleanup Diff'} ({lastResult.durationMs}ms
              {lastResult.usedLlm ? ' · Qwen' : ' · Rules'})
            </button>
          )}
        </div>

        {showDiff && lastResult && lastResult.finalText && (
          <div className="diff-box">
            <div className="diff-row">
              <span className="diff-label">Raw Whisper</span>
              <span className="diff-val">{lastResult.rawWhisperText}</span>
            </div>
            <div className="diff-row">
              <span className="diff-label">Final Output</span>
              <span className="diff-val final">{lastResult.finalText}</span>
            </div>
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Smart Cleanup Sandbox</h2>
            <p className="card-desc">
              Verify how Fısılda removes fillers (şey, yani, uh), resolves mid-sentence self-corrections, and preserves genuine Turkish phrases like &ldquo;hiçbir şey&rdquo;.
            </p>
          </div>
        </div>

        <div className="sample-chips">
          {SAMPLE_PHRASES.map((sample) => (
            <button
              key={sample.label}
              type="button"
              className="chip-btn"
              onClick={() => {
                setSampleInput(sample.text);
                setPreviewMode(sample.mode);
              }}
            >
              {sample.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <input
            type="text"
            className="input-text"
            style={{ flex: 1, minWidth: '240px' }}
            value={sampleInput}
            onChange={(e) => setSampleInput(e.target.value)}
            aria-label="Messy dictation sample input"
          />
          <button
            type="button"
            className="btn"
            disabled={runningPreview || !sampleInput.trim()}
            onClick={() => void handleRunPreview()}
          >
            {runningPreview ? 'Cleaning…' : 'Run Cleanup Preview'}
          </button>
        </div>

        {previewResult && (
          <div className="diff-box">
            <div className="diff-row">
              <span className="diff-label">Input</span>
              <span className="diff-val">{previewResult.rawInput}</span>
            </div>
            <div className="diff-row">
              <span className="diff-label">Stage 1 Rules</span>
              <span className="diff-val">{previewResult.stage1Text}</span>
            </div>
            <div className="diff-row">
              <span className="diff-label">
                Final ({previewResult.usedLlm ? 'Qwen LLM' : 'Rules'})
              </span>
              <span className="diff-val final">
                {previewResult.finalText} ({previewResult.durationMs}ms)
              </span>
            </div>
          </div>
        )}
      </section>
    </>
  );
};
