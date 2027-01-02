import type { DefLookup } from "./defs";
import { EntityKind } from "./defs";
import { toInt } from "./fixed";
import { createShelter } from "./wyrm/shelter";
import { exposure, stormPhase, type Shelter, type StormCell, type StormSchedule } from "./storm";
import type { Sim } from "./tick";
import { despawnEntity, siteOf, type World } from "./world";

const NEUTRAL_OWNER = -1;

function isActive(schedules: readonly StormSchedule[], tick: number): boolean {
  return schedules.some((schedule) => stormPhase(schedule, tick) === "active");
}

function isStormTarget(world: World, id: number): boolean {
  const { kind, owner } = world.store;
  return kind[id] === EntityKind.unit && owner[id] !== NEUTRAL_OWNER;
}

function cellOf(world: World, id: number): StormCell {
  const cell = { x: toInt(world.store.x[id]), y: toInt(world.store.y[id]) };
  if (!world.grid.inBounds(cell.x, cell.y)) {
    throw new RangeError(
      `unit ${String(id)} is outside the grid at ${String(cell.x)},${String(cell.y)}`,
    );
  }
  return cell;
}

function damageAt(
  schedules: readonly StormSchedule[],
  tick: number,
  cell: StormCell,
  shelter: Shelter,
): number {
  let total = 0;
  for (const schedule of schedules) total += exposure(schedule, tick, cell, shelter);
  return total;
}

function hurt(world: World, id: number, damage: number): void {
  const { store } = world;
  store.hp[id] -= damage;
  if (store.hp[id] > 0) return;
  const site = siteOf(world, id);
  despawnEntity(world, id);
  world.events.push({ type: "unitDied", id, ...site });
}

function createStormSystem(
  schedules: readonly StormSchedule[],
  defs: DefLookup,
): (world: World) => void {
  return (world) => {
    if (!isActive(schedules, world.tick)) return;
    const shelter = createShelter(world, defs);
    for (const id of world.store.alive()) {
      if (!isStormTarget(world, id)) continue;
      const damage = damageAt(schedules, world.tick, cellOf(world, id), shelter);
      if (damage <= 0) continue;
      world.events.push({ type: "unitStormed", id, owner: world.store.owner[id] });
      hurt(world, id, damage);
    }
  };
}

export function installStorm(sim: Sim, schedules: readonly StormSchedule[], defs: DefLookup): void {
  sim.systems.push(createStormSystem(schedules, defs));
}
