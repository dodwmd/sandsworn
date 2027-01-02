import type { GameData } from "../../data/loader";
import type { LevelDef } from "../../data/schema";
import { EntityKind, type DefLookup, type DefSource, type UnitEntry } from "../defs";
import { fromInt } from "../fixed";
import { Rng } from "../rng";
import { spawnEntity, type World } from "../world";

type Wyrms = LevelDef["wyrms"];

type Point = Wyrms["spawn"][number];

const WYRM_OWNER = -1;

export function spawnWildWyrm(world: World, def: number, at: Point, hp: number): number {
  return spawnEntity(world, {
    def,
    kind: EntityKind.unit,
    owner: WYRM_OWNER,
    x: fromInt(at.x),
    y: fromInt(at.y),
    hp,
  });
}

function pickSpawnPoints(world: World, { spawn, count }: Wyrms): Point[] {
  const rng = new Rng(world.rngState);
  const remaining = [...spawn];
  const picked: Point[] = [];
  for (let n = 0; n < count; n++) {
    picked.push(...remaining.splice(rng.int(0, remaining.length - 1), 1));
  }
  world.rngState = rng.state;
  return picked;
}

function wyrmEntryOf(data: GameData, defs: DefLookup): UnitEntry {
  const found = [...data.units.values()].find((unit) => unit.class === "worm");
  const entry = found && defs.unit(found.id);
  if (!entry) throw new Error("no worm unit is defined");
  return entry;
}

function checkCount({ count, spawn }: Wyrms): void {
  if (count > spawn.length) {
    const counts = `${String(count)} wyrms but ${String(spawn.length)} spawn points`;
    throw new Error(`level asks for ${counts}`);
  }
}

export function spawnLevelWyrms(world: World, wyrms: Wyrms, source: DefSource): void {
  if (wyrms.count === 0) return;
  checkCount(wyrms);
  const wyrm = wyrmEntryOf(source.data, source.defs);
  for (const at of pickSpawnPoints(world, wyrms)) {
    spawnWildWyrm(world, wyrm.index, at, wyrm.def.hp);
  }
}
