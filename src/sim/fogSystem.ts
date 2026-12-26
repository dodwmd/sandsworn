import { Fog, type Viewer } from "./fog";
import { toInt } from "./fixed";
import type { SightTables } from "./sight";
import type { Sim, System } from "./tick";
import type { World } from "./world";

const KIND_STRUCTURE = 2;

function radiusOf(world: World, id: number, tables: SightTables): number {
  const { def, kind } = world.store;
  const table = kind[id] === KIND_STRUCTURE ? tables.structure : tables.unit;
  return def[id] < table.length ? table[def[id]] : 0;
}

function viewersByPlayer(world: World, tables: SightTables): Viewer[][] {
  const viewers = world.players.map((): Viewer[] => []);
  const { store } = world;
  for (const id of store.alive()) {
    const owned = viewers.at(store.owner[id]);
    if (store.owner[id] < 0 || !owned) continue;
    owned.push({
      x: toInt(store.x[id]),
      y: toInt(store.y[id]),
      radius: radiusOf(world, id, tables),
    });
  }
  return viewers;
}

function createFogSystem(fog: Fog, tables: SightTables): System {
  return (world) => {
    const viewers = viewersByPlayer(world, tables);
    for (let player = 0; player < viewers.length; player++) fog.update(player, viewers[player]);
  };
}

export function installFog(sim: Sim, tables: SightTables): Fog {
  const { grid, players } = sim.world;
  const fog = new Fog(grid.width, grid.height, players.length);
  sim.systems.push(createFogSystem(fog, tables));
  return fog;
}
