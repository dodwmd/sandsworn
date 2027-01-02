import type { LevelTerrain } from "./levelTerrain";
import type { SnapshotMessage } from "./protocol";
import type { SnapshotSource } from "./snapshotFeed";

interface SlabCanvas {
  setSlabs(terrain: Uint8Array, slab: Uint8Array): void;
}

function layTile(level: LevelTerrain, tile: number): boolean {
  if (level.slab[tile] === 1) return false;
  level.slab[tile] = 1;
  return true;
}

function layAt(level: LevelTerrain, x: unknown, y: unknown): boolean {
  if (typeof x !== "number" || typeof y !== "number") return false;
  if (!Number.isInteger(x) || !Number.isInteger(y)) return false;
  if (x < 0 || y < 0 || x >= level.width || y >= level.height) return false;
  return layTile(level, y * level.width + x);
}

function layLayer(level: LevelTerrain, tiles: Int32Array): boolean {
  let changed = false;
  for (const tile of tiles) {
    if (tile >= 0 && tile < level.slab.length && layTile(level, tile)) changed = true;
  }
  return changed;
}

export function applySlabEvents(level: LevelTerrain, snapshot: SnapshotMessage): boolean {
  let changed = layLayer(level, snapshot.slabs);
  for (const event of snapshot.events) {
    if (event.type === "slabPlaced" && layAt(level, event.x, event.y)) changed = true;
  }
  return changed;
}

export function mountSlabView(
  source: SnapshotSource,
  level: LevelTerrain,
  canvas: SlabCanvas,
): () => void {
  return source.onSnapshot((snapshot) => {
    if (applySlabEvents(level, snapshot)) canvas.setSlabs(level.terrain, level.slab);
  });
}
