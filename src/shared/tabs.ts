export function tabShortcutIndex(
  e: {
    code: string;
    ctrlKey: boolean;
    metaKey: boolean;
    altKey: boolean;
    shiftKey: boolean;
    altGraph?: boolean;
  },
  platform: NodeJS.Platform,
): number | null {
  const match = /^Digit([1-7])$/.exec(e.code);
  if (!match || e.shiftKey || e.altGraph) return null;
  // On macOS Option + digit types characters such as '#' and '$'.
  const held =
    platform === 'darwin'
      ? (e.metaKey || e.ctrlKey) && !e.altKey
      : (e.ctrlKey || e.metaKey || e.altKey) && !(e.ctrlKey && e.altKey);
  return held ? Number(match[1]) - 1 : null;
}
