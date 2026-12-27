import { FACTION_PALETTE } from "../render/meshes";

export const LOCAL_PLAYER = 0;
const COLOR_MAX = 255;

export function minimapOwnerColors(): readonly (readonly [number, number, number])[] {
  return FACTION_PALETTE.map(([r, g, b]) => [r * COLOR_MAX, g * COLOR_MAX, b * COLOR_MAX]);
}
