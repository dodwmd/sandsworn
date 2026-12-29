import { EntityKind } from "./defs";
import { fromInt, toInt } from "./fixed";
import { despawnEntity, spawnEntity, type SubmergedWyrm, type World } from "./world";
import { requireWyrmParams, type WyrmParams, type WyrmTable } from "./wyrmParams";
import { farthestRespawnTile } from "./wyrmRespawn";

const WYRM_OWNER = -1;

export function submergeWyrm(world: World, id: number, params: WyrmParams): void {
  const { store } = world;
  world.submerged.push({
    def: store.def[id],
    hp: store.hp[id],
    tileX: toInt(store.x[id]),
    tileY: toInt(store.y[id]),
    resurfaceTick: world.tick + params.submergeTicks,
  });
  despawnEntity(world, id);
}

function resurface(world: World, wyrm: SubmergedWyrm, params: WyrmParams): void {
  const at = farthestRespawnTile(
    world,
    { x: wyrm.tileX, y: wyrm.tileY },
    params.respawnMinPlayerDistance,
  );
  const id = spawnEntity(world, {
    def: wyrm.def,
    kind: EntityKind.unit,
    owner: WYRM_OWNER,
    x: fromInt(at.x),
    y: fromInt(at.y),
    hp: wyrm.hp,
  });
  world.store.cooldown[id] = params.devourCooldown;
}

export function resurfaceDueWyrms(world: World, table: WyrmTable): void {
  const due = world.submerged.filter((wyrm) => wyrm.resurfaceTick <= world.tick);
  if (due.length === 0) return;
  world.submerged = world.submerged.filter((wyrm) => wyrm.resurfaceTick > world.tick);
  for (const wyrm of due) resurface(world, wyrm, requireWyrmParams(table, wyrm.def));
}
