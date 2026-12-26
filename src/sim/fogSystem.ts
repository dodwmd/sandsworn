import { EntityKind, type DefLookup } from "./defs";
import { toInt } from "./fixed";
import { Fog, type Viewer } from "./fog";
import type { Footprint } from "./fogSnapshot";
import type { Sim, System } from "./tick";
import type { World } from "./world";

function radiusOf(def: number, sightByDef: Int32Array): number {
  if (def < 0 || def >= sightByDef.length) {
    throw new RangeError(`no sight entry for def ${String(def)}`);
  }
  return sightByDef[def];
}

export function footprintFor(world: World, id: number, defs: DefLookup): Footprint {
  const { def, kind } = world.store;
  if (kind[id] !== EntityKind.structure) return { w: 1, h: 1 };
  const structure = defs.structureAt(def[id]);
  if (!structure) throw new RangeError("structure entity has no structure def");
  return structure.footprint;
}

function viewerOf(world: World, id: number, defs: DefLookup, sightByDef: Int32Array): Viewer {
  const { store } = world;
  const radius = radiusOf(store.def[id], sightByDef);
  const { w, h } = footprintFor(world, id, defs);
  return {
    x: toInt(store.x[id]) + Math.floor(w / 2),
    y: toInt(store.y[id]) + Math.floor(h / 2),
    radius,
  };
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
  sim.attachFog({
    fog,
    update,
    footprintOf: (id) => footprintFor(sim.world, id, defs),
  });
  return fog;
}
