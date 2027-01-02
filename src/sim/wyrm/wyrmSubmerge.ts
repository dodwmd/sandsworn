import { toInt } from "../fixed";
import { despawnEntity, type SubmergedWyrm, type World } from "../world";
import { requireWyrmParams, type WyrmParams, type WyrmTable } from "./wyrmParams";
import { farthestRespawnTile } from "./wyrmRespawn";
import { spawnWildWyrm } from "./wyrmSpawn";

export function sinkWyrm(
  world: World,
  id: number,
  revival: { readonly hp: number; readonly submergeTicks: number },
): void {
  const { store } = world;
  world.submerged.push({
    def: store.def[id],
    hp: revival.hp,
    tileX: toInt(store.x[id]),
    tileY: toInt(store.y[id]),
    resurfaceTick: world.tick + revival.submergeTicks,
  });
  despawnEntity(world, id);
}

export function submergeWyrm(world: World, id: number, params: WyrmParams): void {
  sinkWyrm(world, id, { hp: world.store.hp[id], submergeTicks: params.submergeTicks });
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
