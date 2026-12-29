import { toInt } from "./fixed";
import { despawnEntity, type SubmergedWyrm, type World } from "./world";
import { requireWyrmParams, type WyrmParams, type WyrmTable } from "./wyrmParams";
import { farthestRespawnTile } from "./wyrmRespawn";
import { spawnWildWyrm } from "./wyrmSpawn";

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
  const id = spawnWildWyrm(world, wyrm.def, at, wyrm.hp);
  world.store.cooldown[id] = params.devourCooldown;
}

export function resurfaceDueWyrms(world: World, table: WyrmTable): void {
  const waiting: SubmergedWyrm[] = [];
  for (const wyrm of world.submerged) {
    if (wyrm.resurfaceTick <= world.tick && world.store.hasRoom()) {
      resurface(world, wyrm, requireWyrmParams(table, wyrm.def));
    } else waiting.push(wyrm);
  }
  world.submerged = waiting;
}
