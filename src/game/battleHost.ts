import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { resolveEnemyFaction } from "../data/enemyPlan";
import type { GameData } from "../data/loader";
import { loadRules } from "../data/rules";
import rulesJson from "../data/rules.json";
import type { FactionDef, LevelDef } from "../data/schema";
import { LOCAL_PLAYER } from "../shared/localPlayer";
import type { Dispose } from "../ui/dom";
import { PlacementMode } from "../ui/placement";
import { mountSpeedControl } from "../ui/speedControl";
import { SelectionStore } from "../ui/selectionStore";
import type { Outcome } from "../ui/outcome";
import { createDefLookup, EntityKind } from "../sim/defs";
import { stormScheduleOf } from "../sim/stormSchedule";
import type { ControlsHooks } from "./battleControls";
import { mountBattleHud, type BattleHudContext } from "./battleHud";
import { startBattleView, type BattleHooks } from "./battleView";
import { fullGlintOf } from "./glintLedger";
import { createStructureDefLookup } from "./structureDefLookup";
import { levelTerrain } from "./levelTerrain";
import { createProducerLookup } from "./structureLookup";
import { createRefineryLookup } from "./structureLookup";
import { mountObjectiveHud } from "./objectiveHud";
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
const UNIT_FOOTPRINT = { w: 1, h: 1 };

function requireFaction(data: GameData, houseId: string): FactionDef {
  const faction = data.factions.get(houseId);
  if (!faction) throw new Error(`unknown faction ${houseId}`);
  return faction;
}

function seatFactions(
  data: GameData,
  ids: readonly string[],
): (owner: number) => FactionDef | undefined {
  const seats = ids.map((id) => requireFaction(data, id));
  return (owner) => seats[owner];
}

type SharedPorts = Pick<BattleHudContext, "submit" | "placement" | "selection" | "unitDefOf">;

function hudContext(
  data: GameData,
  level: LevelDef,
  houseId: string,
  ports: SharedPorts,
): BattleHudContext {
  const rules = loadRules(rulesJson);
  return {
    ...ports,
    stormSchedules: level.storms.map((storm) => stormScheduleOf(storm, level.map)),
    defs: createDefLookup(data),
    faction: requireFaction(data, houseId),
    queueLimit: rules.queueLimit,
    slabCost: rules.slabCost,
    sellRefundPercent: rules.sellRefundPercent,
  };
}

interface Wiring {
  readonly client: SimClient;
  readonly enemy: string;
  readonly houseId: string;
  readonly ports: SharedPorts;
}

function controlsHooks(
  env: BattleEnvironment,
  ports: SharedPorts,
  tip: ControlsHooks["tip"],
): ControlsHooks {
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
    tip,
  };
}

function battleHooks(env: BattleEnvironment, level: LevelDef, wiring: Wiring): BattleHooks {
  const { client, enemy, houseId, ports } = wiring;
  const tip = {
    structureDefOf: createStructureDefLookup(env.data),
    factionOf: seatFactions(env.data, [houseId, enemy]),
  };
  return {
    glintFull: fullGlintOf(level),
    focus: level.playerStart,
    onFrameError: env.onError,
    snapshots: client,
    shapeOf: createShapeResolver(env.data),
    controls: controlsHooks(env, ports, tip),
  };
}

function watchBattle(env: BattleEnvironment, client: SimClient, level: LevelDef): Dispose {
  const structureDefOf = createStructureDefLookup(env.data);
  const stopObjective = mountObjectiveHud(env.root, client, {
    text: level.objective,
    mapWidth: level.map.width,
    footprintOf: (def) => structureDefOf(def, EntityKind.structure)?.footprint ?? UNIT_FOOTPRINT,
  });
  const stopWatch = client.onSnapshot(createOutcomeWatch(LOCAL_PLAYER, env.onOutcome));
  return () => {
    stopWatch();
    stopObjective();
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
  let stopWatch: Dispose | undefined;
  const stop = (): void => {
    stopWatch?.();
    stopView?.();
    stopSpeed?.();
    stopHud?.();
    stopErrors();
    transport.close();
  };
  try {
    const { engine, canvas } = env;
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
      hudContext(env.data, level, houseId, { submit, placement, selection, unitDefOf }),
    );
    stopSpeed = mountSpeedControl(env.root, client);
    stopView = startBattleView(
      engine,
      canvas,
      levelTerrain(level),
      battleHooks(env, level, {
        client,
        enemy,
        houseId,
        ports: { submit, placement, selection, unitDefOf },
      }),
    );
    stopWatch = watchBattle(env, client, level);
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
