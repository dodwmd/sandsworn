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

function isStoredProgress(value: unknown): value is CampaignProgress {
  return (
    isRecord(value) &&
    value.version === CURRENT_VERSION &&
    isCompletedLevels(value.completedLevels) &&
    (value.lastFaction === null || typeof value.lastFaction === "string")
  );
}

function normalise(stored: CampaignProgress): CampaignProgress {
  return {
    version: stored.version,
    completedLevels: stored.completedLevels,
    lastFaction: stored.lastFaction,
  };
}

function resolveStorage(storage?: ProgressStorage): ProgressStorage {
  return storage ?? globalThis.localStorage;
}

function readRaw(storage?: ProgressStorage): unknown {
  try {
    const raw = resolveStorage(storage).getItem(STORAGE_KEY);
    return JSON.parse(raw ?? "null");
  } catch {
    return null;
  }
}

export function loadProgress(storage?: ProgressStorage): CampaignProgress {
  const parsed = readRaw(storage);
  return isStoredProgress(parsed) ? normalise(parsed) : emptyProgress();
}

export function saveProgress(progress: CampaignProgress, storage?: ProgressStorage): boolean {
  try {
    resolveStorage(storage).setItem(STORAGE_KEY, JSON.stringify(progress));
    return true;
  } catch {
    return false;
  }
}

export function clearProgress(storage?: ProgressStorage): boolean {
  try {
    resolveStorage(storage).removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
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
