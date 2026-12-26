export interface CampaignProgress {
  version: number;
  completedLevels: Record<string, string[]>;
  lastFaction: string | null;
}

export type ProgressStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const STORAGE_KEY = "sandsworn.progress.v1";
const CURRENT_VERSION = 1;

function emptyProgress(): CampaignProgress {
  return { version: CURRENT_VERSION, completedLevels: {}, lastFaction: null };
}

function isRecord(value: unknown): value is Partial<Record<keyof CampaignProgress, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isCompletedLevels(value: unknown): value is Record<string, string[]> {
  return isRecord(value) && Object.values(value).every(isStringArray);
}

function isCampaignProgress(value: unknown): value is CampaignProgress {
  return (
    isRecord(value) &&
    value.version === CURRENT_VERSION &&
    isCompletedLevels(value.completedLevels) &&
    (value.lastFaction === null || typeof value.lastFaction === "string")
  );
}

function parseProgress(raw: string | null): CampaignProgress {
  if (raw === null) return emptyProgress();
  try {
    const parsed: unknown = JSON.parse(raw);
    return isCampaignProgress(parsed) ? parsed : emptyProgress();
  } catch {
    return emptyProgress();
  }
}

export function loadProgress(storage: ProgressStorage = globalThis.localStorage): CampaignProgress {
  try {
    return parseProgress(storage.getItem(STORAGE_KEY));
  } catch {
    return emptyProgress();
  }
}

export function saveProgress(
  progress: CampaignProgress,
  storage: ProgressStorage = globalThis.localStorage,
): boolean {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(progress));
    return true;
  } catch {
    return false;
  }
}

export function clearProgress(storage: ProgressStorage = globalThis.localStorage): void {
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    return;
  }
}

export function markLevelComplete(
  progress: CampaignProgress,
  levelId: string,
  factionId: string,
): CampaignProgress {
  const existing = progress.completedLevels[levelId] ?? [];
  const factions = [...new Set([...existing, factionId])];
  return {
    ...progress,
    completedLevels: { ...progress.completedLevels, [levelId]: factions },
    lastFaction: factionId,
  };
}
