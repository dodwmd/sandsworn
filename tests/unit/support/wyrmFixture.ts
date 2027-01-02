import { UnitDefSchema } from "../../../src/data/schema";
import units from "../../../src/data/units.json";
import { EntityKind, type DefTables } from "../../../src/sim/defs";
import { fromInt } from "../../../src/sim/fixed";
import { Sim } from "../../../src/sim/tick";
import type { Terrain } from "../../../src/sim/terrain";
import type { Vibration } from "../../../src/sim/wyrm/vibration";
import { createWorld, spawnEntity, type Player } from "../../../src/sim/world";
import { installWyrms } from "../../../src/sim/wyrm/wyrm";
import { wyrmTable } from "../../../src/sim/wyrm/wyrmParams";
import { structure, unit } from "./defBuilders";
import { defIndexOf } from "./defIndex";

export const SIZE = 12;

export interface WyrmBehavior {
  readonly roamSpeed: number;
  readonly huntSpeed: number;
  readonly huntRange: number;
  readonly devourRange: number;
  readonly roamRadius: number;
  readonly devourCooldown: number;
  readonly submergeTicks: number;
  readonly respawnMinPlayerDistance: number;
}

export const fixtureBehavior: WyrmBehavior = {
  roamSpeed: 500,
  huntSpeed: 1000,
  huntRange: 4000,
  devourRange: 1000,
  roamRadius: 3000,
  devourCooldown: 1,
  submergeTicks: 5,
  respawnMinPlayerDistance: 0,
};

export const WARNING_RANGE = fromInt(3);

function sourceWith(behavior: WyrmBehavior): DefTables {
  return {
    factions: new Map(),
    structures: new Map([["hut", structure("hut")]]),
    units: new Map([
      ["wyrm", unit("wyrm", { class: "worm", wyrm: behavior })],
      ["prey", unit("prey", { class: "vehicle" })],
      ["flyer", unit("flyer", { class: "air" })],
    ]),
  };
}

export const source = sourceWith(fixtureBehavior);

export const HUT = defIndexOf(source, "hut");
export const WYRM = defIndexOf(source, "wyrm");
export const PREY = defIndexOf(source, "prey");
export const FLYER = defIndexOf(source, "flyer");
export const OUT_OF_TABLE_DEF = source.structures.size + source.units.size;

const players: Player[] = [
  { id: 0, factionId: "a", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
];

export interface Rig {
  readonly sim: Sim;
  readonly vibration: Vibration;
}

export function rig(
  seed = 1,
  tiles?: readonly Terrain[],
  behavior = fixtureBehavior,
  warningRange = WARNING_RANGE,
): Rig {
  const world = createWorld({ width: SIZE, height: SIZE, seed, players, tiles });
  const sim = new Sim(world);
  installWyrms(sim, wyrmTable(sourceWith(behavior)), warningRange);
  return { sim, vibration: world.vibration };
}

export function setPeak(vibration: Vibration, x: number, y: number, value: number): void {
  vibration.cells[y * SIZE + x] = value;
}

export function tilesWith(rocks: readonly (readonly [number, number])[]): Terrain[] {
  const tiles = Array.from({ length: SIZE * SIZE }, (): Terrain => "sand");
  for (const [x, y] of rocks) tiles[y * SIZE + x] = "rock";
  return tiles;
}

interface Shape {
  readonly def: number;
  readonly kind: number;
  readonly owner: number;
}

function spawnAt(sim: Sim, x: number, y: number, shape: Shape): number {
  return spawnEntity(sim.world, { ...shape, x: fromInt(x), y: fromInt(y), hp: 9 });
}

export const spawnWyrm = (sim: Sim, x: number, y: number): number =>
  spawnAt(sim, x, y, { def: WYRM, kind: EntityKind.unit, owner: -1 });

export const spawnPrey = (sim: Sim, x: number, y: number, def = PREY): number =>
  spawnAt(sim, x, y, { def, kind: EntityKind.unit, owner: 0 });

export const spawnHut = (sim: Sim, x: number, y: number): number =>
  spawnAt(sim, x, y, { def: HUT, kind: EntityKind.structure, owner: 0 });

export function shippedBehavior(): WyrmBehavior {
  const wyrm = UnitDefSchema.parse(units.find((def) => def.id === "sandwyrm")).wyrm;
  if (!wyrm) throw new Error("the shipped sandwyrm has no wyrm block");
  return wyrm;
}
