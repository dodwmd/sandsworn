import { EntityKind, type DefLookup } from "../defs";
import { entityFootprint } from "../footprints";
import type { Shelter } from "../storm";
import { toInt } from "../fixed";
import type { World } from "../world";

const SHELTER_RADIUS = 2;

function markAround(mask: Uint8Array, width: number, height: number, area: Area): void {
  const top = Math.max(0, area.y - SHELTER_RADIUS);
  const bottom = Math.min(height - 1, area.y + area.h - 1 + SHELTER_RADIUS);
  const left = Math.max(0, area.x - SHELTER_RADIUS);
  const right = Math.min(width - 1, area.x + area.w - 1 + SHELTER_RADIUS);
  for (let y = top; y <= bottom; y++) mask.fill(1, y * width + left, y * width + right + 1);
}

interface Area {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

function structureAreas(world: World, defs: DefLookup): Area[] {
  const { store } = world;
  const areas: Area[] = [];
  for (const id of store.alive()) {
    if (store.kind[id] !== EntityKind.structure) continue;
    const { w, h } = entityFootprint(defs, store, id);
    areas.push({ x: toInt(store.x[id]), y: toInt(store.y[id]), w, h });
  }
  return areas;
}

export function createShelter(world: World, defs: DefLookup): Shelter {
  const { grid } = world;
  const nearStructure = new Uint8Array(grid.width * grid.height);
  for (const area of structureAreas(world, defs)) {
    markAround(nearStructure, grid.width, grid.height, area);
  }
  return {
    isRock: (x, y) => grid.terrain(x, y) === "rock",
    isNearStructure: (x, y) => nearStructure[grid.idx(x, y)] === 1,
  };
}
