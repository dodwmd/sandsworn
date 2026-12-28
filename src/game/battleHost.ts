import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { resolveEnemyFaction } from "../data/enemyPlan";
import type { GameData } from "../data/loader";
import type { Dispose } from "../ui/dom";
import { createDefLookup } from "../sim/defs";
import { mountBattleHud } from "./battleHud";
import { startBattleView } from "./battleView";
import { levelTerrain } from "./levelTerrain";
import { createShapeResolver } from "./shapeResolver";
import { SimClient } from "./simClient";
import { createUnitDefLookup } from "./unitDefLookup";
import type { WorkerTransport } from "./workerTransport";

export interface BattleHost {
  start(levelId: string, houseId: string): void;
  end(): void;
}

export interface BattleEnvironment {
  readonly engine: AbstractEngine;
  readonly canvas: HTMLCanvasElement;
  readonly root: HTMLElement;
  readonly data: GameData;
  readonly createTransport: () => WorkerTransport;
  readonly onError: (error: unknown) => void;
}

const BATTLE_SEED = 1;

function launch(env: BattleEnvironment, levelId: string, houseId: string): Dispose {
  const level = env.data.levels.get(levelId);
  if (!level) throw new Error(`unknown level ${levelId}`);
  const enemy = resolveEnemyFaction(level, houseId, env.data.factions.keys());
  const transport = env.createTransport();
  const client = new SimClient(transport);
  const stopErrors = client.onError((message) => {
    env.onError(new Error(message));
  });
  let stopHud: Dispose | undefined;
  let stopView: Dispose | undefined;
  const stop = (): void => {
    stopView?.();
    stopHud?.();
    stopErrors();
    transport.close();
  };
  try {
    const { engine, canvas, onError } = env;
    stopHud = mountBattleHud(env.root, client, createDefLookup(env.data));
    stopView = startBattleView(engine, canvas, levelTerrain(level), {
      focus: level.playerStart,
      onFrameError: onError,
      snapshots: client,
      shapeOf: createShapeResolver(env.data),
      controls: {
        root: env.root,
        unitDefOf: createUnitDefLookup(env.data),
        commands: {
          submit(commands) {
            client.submit(commands);
            client.flush();
          },
        },
      },
    });
    client.init({ level: levelId, factions: [houseId, enemy], seed: BATTLE_SEED });
  } catch (error) {
    stop();
    throw error;
  }
  return stop;
}

export function createBattleHost(env: BattleEnvironment): BattleHost {
  let stop: Dispose | undefined;
  const end = (): void => {
    const current = stop;
    stop = undefined;
    current?.();
  };
  return {
    start(levelId, houseId) {
      end();
      stop = launch(env, levelId, houseId);
    },
    end,
  };
}
