import type { LevelDef } from "../data/schema";
import type { Grid } from "./terrain";

type GlintField = LevelDef["glintFields"][number];

function unclaimedGlintCells(grid: Grid, field: GlintField): number[] {
  const cells: number[] = [];
  for (let y = field.y - field.radius; y <= field.y + field.radius; y++) {
    for (let x = field.x - field.radius; x <= field.x + field.radius; x++) {
      if (grid.inBounds(x, y) && grid.terrain(x, y) === "glint" && grid.glint(x, y) === 0) {
        cells.push(grid.idx(x, y));
      }
    }
  }
  return cells;
}

function seedField(grid: Grid, field: GlintField): void {
  const cells = unclaimedGlintCells(grid, field);
  if (cells.length === 0) return;
  const share = Math.floor(field.amount / cells.length);
  const remainder = field.amount % cells.length;
  cells.forEach((cell, order) => {
    grid.glints[cell] = share + (order < remainder ? 1 : 0);
  });
}

export function seedGlintFields(grid: Grid, fields: readonly GlintField[]): void {
  fields.forEach((field) => {
    seedField(grid, field);
  });
}
