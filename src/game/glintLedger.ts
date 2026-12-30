import type { LevelDef } from "../data/schema";
import { seedGlintFields } from "../sim/glintSeeding";
import { GLINT_CODE } from "../sim/terrain";
import type { Dispose } from "../ui/dom";
import { levelGrid, type LevelTerrain } from "./levelTerrain";
import type { SnapshotSource } from "./snapshotFeed";

export const UNKNOWN_GLINT = -1;
const SAND_CODE = 0;
const PAIR = 2;

export interface GlintLedger {
  readonly width: number;
  readonly amounts: Int32Array;
  readonly full: Int32Array;
}

export function fullGlintOf(level: Pick<LevelDef, "map" | "glintFields">): Int32Array {
  const grid = levelGrid(level);
  seedGlintFields(grid, level.glintFields);
  return grid.glints;
}

export function createGlintLedger(level: LevelTerrain, full: Int32Array): GlintLedger {
  const amounts = Int32Array.from(level.terrain, (code) =>
    code === GLINT_CODE ? UNKNOWN_GLINT : 0,
  );
  return { width: level.width, amounts, full };
}

export function glintAt(ledger: GlintLedger, x: number, y: number): number {
  const inside = x >= 0 && y >= 0 && x < ledger.width;
  return (inside ? ledger.amounts[y * ledger.width + x] : undefined) ?? UNKNOWN_GLINT;
}

function record(ledger: GlintLedger, level: LevelTerrain, tile: number, amount: number): boolean {
  if (!Number.isInteger(tile) || tile < 0 || tile >= ledger.amounts.length) return false;
  if (ledger.amounts[tile] === amount) return false;
  ledger.amounts[tile] = amount;
  if (amount <= 0 && level.terrain[tile] === GLINT_CODE) level.terrain[tile] = SAND_CODE;
  return true;
}

export function applyGlintChanges(
  ledger: GlintLedger,
  level: LevelTerrain,
  changes: Int32Array,
): boolean {
  let changed = false;
  for (let at = 0; at + 1 < changes.length; at += PAIR) {
    if (record(ledger, level, changes[at], changes[at + 1])) changed = true;
  }
  return changed;
}

interface GlintGround {
  readonly ledger: GlintLedger;
  readonly level: LevelTerrain;
}

export function mountGlintView(
  source: SnapshotSource,
  ground: GlintGround,
  redraw: () => void,
): Dispose {
  return source.onSnapshot((snapshot) => {
    if (applyGlintChanges(ground.ledger, ground.level, snapshot.glint)) redraw();
  });
}
