import type { AppSettings, AppProfile, ProfileSettings } from './types';

export function programKey(program: string) {
  return program
    .trim()
    .normalize('NFC')
    .toLowerCase()
    .replace(/\.exe$/, '');
}
export const validProgram = (program: string) =>
  program.length <= 128 && /^[\p{L}\p{M}\p{N}_. +()-]+$/u.test(program) && !!programKey(program);
export function profileSettings(s: ProfileSettings): ProfileSettings {
  const {
    tone,
    selfCorrections,
    mode,
    sameLanguageSource,
    cleanupTier,
    autoPaste,
    translation,
    instructions,
    promptPrefix,
    promptSuffix,
    structure,
    pasteMethod,
    restoreDelay,
  } = s;
  return {
    tone,
    selfCorrections,
    mode,
    sameLanguageSource,
    cleanupTier,
    autoPaste,
    translation,
    instructions,
    promptPrefix,
    promptSuffix,
    structure,
    pasteMethod,
    restoreDelay,
  };
}

export function selectProfile(settings: AppSettings, program?: string) {
  if (settings.profileId === 'auto') {
    if (!program) return;
    return settings.profiles.find(
      (p) => p.program && programKey(p.program) === programKey(program),
    );
  }
  return settings.profiles.find((p) => p.id === settings.profileId);
}

export function effectiveSettings(
  settings: AppSettings,
  profile = selectProfile(settings),
): AppSettings {
  return profile
    ? {
        ...settings,
        ...profileSettings(profile),
        saveHistory: settings.saveHistory && !profile.skipHistory,
      }
    : settings;
}

// Editing a pinned profile or switching modes must never silently change global defaults.
export function writingPatch(
  settings: AppSettings,
  patch: Partial<AppSettings>,
  profile = selectProfile(settings),
): Partial<AppSettings> {
  if (!profile) return patch;
  const shared = { ...patch };
  const fields = Object.keys(profileSettings(settings)) as (keyof ProfileSettings)[];
  const next = { ...profile, ...profileSettings({ ...settings, ...profile, ...patch }) };
  if (!fields.some((key) => Object.hasOwn(patch, key))) return patch;
  for (const key of fields) delete shared[key];
  return { ...shared, profiles: settings.profiles.map((p) => (p.id === profile.id ? next : p)) };
}

export function removeProfile(settings: AppSettings, id: string) {
  return {
    profiles: settings.profiles.filter((p) => p.id !== id),
    profileId: settings.profileId === id ? 'auto' : settings.profileId,
  };
}

export function profileConflict(profiles: AppProfile[], profile: AppProfile) {
  const others = profiles.filter((p) => p.id !== profile.id);
  if (others.some((p) => p.name.toLowerCase() === profile.name.trim().toLowerCase())) return 'name';
  if (
    profile.program.trim() &&
    others.some((p) => programKey(p.program) === programKey(profile.program))
  )
    return 'program';
}
