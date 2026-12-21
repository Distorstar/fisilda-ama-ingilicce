import type { HudPhase } from './types';

export type MicAction = 'models' | 'start' | 'finish' | 'none';

export const MIC_GUARD_MS = 450;

export function micAction(s: {
  ready: boolean;
  downloading: boolean;
  phase: HudPhase;
  sinceChangeMs: number;
}): MicAction {
  if (!s.ready) return 'models';
  if (s.phase === 'processing') return 'none';
  // A double-click must not finish a take it just started, or start a new one right after Finish.
  if (s.sinceChangeMs < MIC_GUARD_MS) return 'none';
  if (s.phase === 'listening') return 'finish';
  if (s.downloading) return 'none';
  return 'start';
}
