import { EntityKind, type DefLookup } from "./defs";
import { toInt } from "./fixed";
import { Fog, type Viewer } from "./fog";
import type { Sim, System } from "./tick";
import type { World } from "./world";

function radiusOf(def: number, sightByDef: Int32Array): number {
  const radius = sightByDef.at(def);
  if (radius === undefined) throw new RangeError(`no sight entry for def ${String(def)}`);
  return radius;
}

function centreOffset(world: World, id: number, defs: DefLookup): { dx: number; dy: number } {
  const { def, kind } = world.store;
  if (kind[id] !== EntityKind.structure) return { dx: 0, dy: 0 };
  const structure = defs.structureAt(def[id]);
  if (!structure) throw new RangeError("structure entity has no structure def");
  return { dx: Math.floor(structure.footprint.w / 2), dy: Math.floor(structure.footprint.h / 2) };
}

function viewerOf(world: World, id: number, defs: DefLookup, sightByDef: Int32Array): Viewer {
  const { store } = world;
  const radius = radiusOf(store.def[id], sightByDef);
  const { dx, dy } = centreOffset(world, id, defs);
  return { x: toInt(store.x[id]) + dx, y: toInt(store.y[id]) + dy, radius };
}

function viewersByPlayer(world: World, defs: DefLookup, sightByDef: Int32Array): Viewer[][] {
  const viewers = world.players.map((): Viewer[] => []);
  const { store } = world;
  for (const id of store.alive()) {
    const owner = store.owner[id];
    if (owner >= 0 && owner < viewers.length) {
      viewers[owner].push(viewerOf(world, id, defs, sightByDef));
    }
  }
  return viewers;
}

export function installFog(sim: Sim, defs: DefLookup, sightByDef: Int32Array): Fog {
  const { grid, players } = sim.world;
  const fog = new Fog(grid.width, grid.height, players.length);
  const update: System = (world) => {
    const viewers = viewersByPlayer(world, defs, sightByDef);
    for (let player = 0; player < viewers.length; player++) fog.update(player, viewers[player]);
  };
  sim.attachFog(fog, update);
  return fog;
}
