import type { AppDeps, AppState } from "../../../src/game/app";
import type { CampaignProgress } from "../../../src/game/progress";

export const LEVELS = ["dunes-7", "ridge-3", "pit-9"];

interface BattleCall {
  levelId: string;
  houseId: string;
}

export interface Harness {
  deps: AppDeps;
  shown: AppState[];
  battles: BattleCall[];
  saved: CampaignProgress[];
}

export function harness(levelIds: readonly string[] = LEVELS): Harness {
  const shown: AppState[] = [];
  const battles: BattleCall[] = [];
  const saved: CampaignProgress[] = [];
  const stored: CampaignProgress = {
    version: 1,
    completedLevels: { "old-1": ["house-z"] },
    lastFaction: "house-z",
  };
  const deps: AppDeps = {
    levelIds,
    presenter: { show: (state) => shown.push(state) },
    progress: {
      load: () => saved.at(-1) ?? stored,
      save: (progress) => saved.push(progress),
    },
    startBattle: (levelId, houseId) => battles.push({ levelId, houseId }),
  };
  return { deps, shown, battles, saved };
}
