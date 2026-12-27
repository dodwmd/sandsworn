import type { LevelDef } from "../data/schema";
import { EntityKind, type DefLookup } from "./defs";
import { fromInt } from "./fixed";
import { Rng } from "./rng";
import { spawnEntity, type World } from "./world";

type Point = LevelDef["wyrms"]["spawn"][number];

type WyrmEntry = NonNullable<ReturnType<DefLookup["unit"]>>;

const WYRM_OWNER = -1;

function pickSpawnPoints(world: World, spawn: readonly Point[], count: number): Point[] {
  const rng = new Rng(world.rngState);
  const remaining = [...spawn];
  const picked: Point[] = [];
  for (let n = 0; n < count; n++) {
    picked.push(...remaining.splice(rng.int(0, remaining.length - 1), 1));
  }
  world.rngState = rng.state;
  return picked;
}

function checkSpawn(world: World, wyrms: LevelDef["wyrms"]): void {
  if (wyrms.count > wyrms.spawn.length) {
    const counts = `${String(wyrms.count)} wyrms but ${String(wyrms.spawn.length)} spawn points`;
    throw new Error(`level asks for ${counts}`);
  }
  for (const { x, y } of wyrms.spawn) {
    if (x >= world.grid.width || y >= world.grid.height) {
      throw new Error(`wyrm spawn ${String(x)},${String(y)} is off the map`);
    }
  }
}

export function spawnWyrms(world: World, wyrm: WyrmEntry, wyrms: LevelDef["wyrms"]): void {
  checkSpawn(world, wyrms);
  for (const at of pickSpawnPoints(world, wyrms.spawn, wyrms.count)) {
    spawnEntity(world, {
      def: wyrm.index,
      kind: EntityKind.unit,
      owner: WYRM_OWNER,
      x: fromInt(at.x),
      y: fromInt(at.y),
      hp: wyrm.def.hp,
    });
  }
}
