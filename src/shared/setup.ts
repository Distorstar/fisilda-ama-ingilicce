import type { AppSettings, SystemCapabilities } from './types';

export type SetupIssueId = 'microphone' | 'accessibility' | 'hotkey' | 'paste' | 'quickKeys';

export function setupIssues(
  caps: SystemCapabilities,
  settings: Pick<AppSettings, 'autoPaste'>,
): SetupIssueId[] {
  const mac = caps.platform === 'darwin';
  const issues: SetupIssueId[] = [];
  if (mac && ['not-determined', 'denied', 'restricted'].includes(caps.micAccessStatus))
    issues.push('microphone');
  if (mac && !caps.accessibilityTrusted) issues.push('accessibility');
  if (caps.hotkeyWarning) issues.push('hotkey');
  if (!caps.pasteToolAvailable && settings.autoPaste) issues.push('paste');
  if (caps.unavailableShortcuts?.length) issues.push('quickKeys');
  return issues;
}
