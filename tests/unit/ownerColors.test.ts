import { describe, expect, it } from "vitest";
import { LOCAL_PLAYER, minimapOwnerColors } from "../../src/game/ownerColors";
import { FACTION_PALETTE } from "../../src/render/meshes";

describe("owner colours", () => {
  it("seats the local player first, matching the init faction order", () => {
    expect(LOCAL_PLAYER).toBe(0);
  });

  it("scales each palette entry from 0..1 to 0..255", () => {
    const colors = minimapOwnerColors();
    expect(colors).toHaveLength(FACTION_PALETTE.length);
    FACTION_PALETTE.forEach(([r, g, b], owner) => {
      expect(colors[owner]).toEqual([r * 255, g * 255, b * 255]);
    });
  });
});
