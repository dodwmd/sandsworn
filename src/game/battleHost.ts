import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import type { GameData } from "../data/loader";
import type { Dispose } from "../ui/dom";
import { startBattleView } from "./battleView";
import { levelTerrain } from "./levelTerrain";

export interface BattleHost {
  start(levelId: string): void;
  end(): void;
}

export function createBattleHost(
  engine: AbstractEngine,
  canvas: HTMLCanvasElement,
  data: GameData,
  onFrameError: (error: unknown) => void,
): BattleHost {
  let stop: Dispose | undefined;
  const end = (): void => {
    const current = stop;
    stop = undefined;
    current?.();
  };
  return {
    start(levelId) {
      end();
      const level = data.levels.get(levelId);
      if (!level) throw new Error(`unknown level ${levelId}`);
      stop = startBattleView(engine, canvas, levelTerrain(level.map), onFrameError);
    },
    end,
  };
}
