import type { LevelDef } from "../data/schema";
import type { Grid } from "./terrain";

type GlintField = LevelDef["glintFields"][number];

function unseededGlintCells(grid: Grid, field: GlintField): number[] {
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
  const cells = unseededGlintCells(grid, field);
  const share = Math.floor(field.amount / cells.length);
  const remainder = field.amount % cells.length;
  cells.forEach((cell, order) => {
    const amount = share + (order < remainder ? 1 : 0);
    grid.setGlint(cell % grid.width, Math.floor(cell / grid.width), amount);
  });
}

export function seedGlintFields(grid: Grid, fields: readonly GlintField[]): void {
  fields.forEach((field) => {
    seedField(grid, field);
  });
}
