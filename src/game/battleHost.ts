import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { resolveEnemyFaction } from "../data/enemyPlan";
import type { GameData } from "../data/loader";
import { loadRules } from "../data/rules";
import rulesJson from "../data/rules.json";
import type { FactionDef } from "../data/schema";
import { LOCAL_PLAYER } from "../shared/localPlayer";
import type { Dispose } from "../ui/dom";
import { PlacementMode } from "../ui/placement";
import { mountSpeedControl } from "../ui/speedControl";
import { SelectionStore } from "../ui/selectionStore";
import type { Outcome } from "../ui/outcome";
import { createDefLookup } from "../sim/defs";
import type { ControlsHooks } from "./battleControls";
import { mountBattleHud, type BattleHudContext } from "./battleHud";
import { startBattleView } from "./battleView";
import { levelTerrain } from "./levelTerrain";
import { createProducerLookup } from "./producerLookup";
import { createRefineryLookup } from "./refineryLookup";
import { createOutcomeWatch } from "./outcomeWatch";
import type { GameCommand } from "./protocol";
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
  readonly onOutcome: (outcome: Outcome) => void;
}

const BATTLE_SEED = 1;

function requireFaction(data: GameData, houseId: string): FactionDef {
  const faction = data.factions.get(houseId);
  if (!faction) throw new Error(`unknown faction ${houseId}`);
  return faction;
}

type SharedPorts = Pick<BattleHudContext, "submit" | "placement" | "selection" | "unitDefOf">;

function hudContext(data: GameData, houseId: string, ports: SharedPorts): BattleHudContext {
  const rules = loadRules(rulesJson);
  return {
    ...ports,
    defs: createDefLookup(data),
    faction: requireFaction(data, houseId),
    queueLimit: rules.queueLimit,
    slabCost: rules.slabCost,
    sellRefundPercent: rules.sellRefundPercent,
  };
}

function controlsHooks(env: BattleEnvironment, ports: SharedPorts): ControlsHooks {
  return {
    root: env.root,
    unitDefOf: ports.unitDefOf,
    selection: ports.selection,
    isRefinery: createRefineryLookup(env.data),
    defs: createDefLookup(env.data),
    slabCost: loadRules(rulesJson).slabCost,
    producesUnits: createProducerLookup(env.data),
    commands: { submit: ports.submit },
    placement: ports.placement,
  };
}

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
  let stopSpeed: Dispose | undefined;
  let stopView: Dispose | undefined;
  let stopOutcome: Dispose | undefined;
  const stop = (): void => {
    stopOutcome?.();
    stopView?.();
    stopSpeed?.();
    stopHud?.();
    stopErrors();
    transport.close();
  };
  try {
    const { engine, canvas, onError } = env;
    const submit = (commands: readonly GameCommand[]): void => {
      client.submit(commands);
      client.flush();
    };
    const placement = new PlacementMode(LOCAL_PLAYER);
    const selection = new SelectionStore();
    const unitDefOf = createUnitDefLookup(env.data);
    stopHud = mountBattleHud(
      env.root,
      client,
      hudContext(env.data, houseId, { submit, placement, selection, unitDefOf }),
    );
    stopSpeed = mountSpeedControl(env.root, client);
    stopView = startBattleView(engine, canvas, levelTerrain(level), {
      focus: level.playerStart,
      onFrameError: onError,
      snapshots: client,
      shapeOf: createShapeResolver(env.data),
      controls: controlsHooks(env, { submit, placement, selection, unitDefOf }),
    });
    stopOutcome = client.onSnapshot(createOutcomeWatch(LOCAL_PLAYER, env.onOutcome));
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
