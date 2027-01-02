import type { DefLookup } from "../../../src/sim/defs";
import type { Sim } from "../../../src/sim/tick";
import type { SimEvent } from "../../../src/sim/world";
import { buildStep } from "./houseBuilding";
import { sendIdleHarvesters, trainAt } from "./houseTraining";
import { createHouseView, HUMAN, type HouseScript, type HouseView } from "./houseView";

export interface UnitItemRecord {
  readonly unitId: string;
  readonly cost: number;
  readonly hp: number;
  readonly buildSpeed: number;
}

export interface Commander {
  readonly step: () => SimEvent[];
  readonly view: HouseView;
  readonly rejections: string[];
  readonly firstArmyTick: () => number | undefined;
  readonly unitItems: () => UnitItemRecord[];
}

const DECISION_TICKS = 20;
const REORDER_TICKS = 200;
const STAGING_RADIUS = 10;
const MASSED_SHARE = 0.75;

interface Wave {
  readonly members: Set<number>;
  assaulting: boolean;
}

function massedAtStaging(view: HouseView, wave: Wave): boolean {
  const { x, y } = view.script.staging;
  const near = [...wave.members].filter((id) => view.distanceTo(id, x, y) <= STAGING_RADIUS);
  return near.length >= wave.members.size * MASSED_SHARE;
}

function enlist(view: HouseView, wave: Wave): void {
  const alive = view.armyIds().sort((a, b) => a - b);
  const living = new Set(alive);
  for (const id of wave.members) if (!living.has(id)) wave.members.delete(id);
  const recruits = alive.slice(view.script.homeGuard);
  const ready = view.sim.world.tick >= view.script.firstLaunchTick;
  if (wave.members.size > 0 || !ready || recruits.length < view.script.waveSize) return;
  recruits.forEach((id) => wave.members.add(id));
  wave.assaulting = false;
}

function launchWave(view: HouseView, wave: Wave): void {
  enlist(view, wave);
  if (wave.members.size === 0) return;
  wave.assaulting ||= massedAtStaging(view, wave);
  const goal = wave.assaulting ? view.script.target : view.script.staging;
  const type = wave.assaulting ? "attackMove" : "move";
  view.sim.submit({ type, unitIds: [...wave.members], ...goal }, HUMAN);
}

export function createCommander(sim: Sim, defs: DefLookup, script: HouseScript): Commander {
  const view = createHouseView(sim, defs, script);
  const { world } = sim;
  const trained = new Map<string, number>();
  const rejections: string[] = [];
  const wave: Wave = { members: new Set<number>(), assaulting: false };
  const seenItems = new Set<number>();
  const unitItems: UnitItemRecord[] = [];
  let firstArmyTick: number | undefined;

  function countNewUnitItems(): void {
    for (const item of world.production.items) {
      if (item.player !== HUMAN || item.producerId < 0 || seenItems.has(item.id)) continue;
      seenItems.add(item.id);
      const { cost, hp, buildSpeed } = item;
      unitItems.push({ unitId: defs.unitAt(item.index)?.id ?? "?", cost, hp, buildSpeed });
    }
  }

  function record(events: readonly SimEvent[]): void {
    countNewUnitItems();
    for (const event of events) {
      if (event.type === "commandRejected" && event.player === HUMAN) {
        rejections.push(`${String(world.tick)}:${event.reason}`);
      }
    }
    if (firstArmyTick === undefined && view.armyIds().length >= script.firstArmy) {
      firstArmyTick = world.tick;
    }
  }

  function step(): SimEvent[] {
    if (world.tick % DECISION_TICKS === 0) {
      view.newDecision();
      buildStep(view);
      sendIdleHarvesters(view);
      view.structureIdsOf().forEach((producer) => {
        trainAt(view, producer, trained);
      });
    }
    if (world.tick % REORDER_TICKS === 0) launchWave(view, wave);
    const events = sim.step();
    record(events);
    return events;
  }

  return { step, view, rejections, firstArmyTick: () => firstArmyTick, unitItems: () => unitItems };
}
