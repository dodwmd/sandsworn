import { describe, expect, it } from "vitest";
import seatColorsJson from "../../src/data/seatColors.json";
import { hexToRgb, loadSeatColors } from "../../src/data/seatColors";
import { FACTION_PALETTE, NEUTRAL_COLOR, ownerColor } from "../../src/render/meshes";

describe("loadSeatColors", () => {
  it("loads the shipped colours for the player seat and the enemy seat", () => {
    const colors = loadSeatColors(seatColorsJson);
    expect(colors.player).toMatch(/^#[0-9a-f]{6}$/i);
    expect(colors.enemy).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it.each([
    ["a missing enemy", { player: "#3f8fe0" }],
    ["a short hex", { player: "#3f8", enemy: "#d93a2b" }],
    ["a seventh hex digit", { player: "#3f8fe0a", enemy: "#d93a2b" }],
    ["a colour name", { player: "blue", enemy: "#d93a2b" }],
    ["the same colour for both seats", { player: "#3f8fe0", enemy: "#3F8FE0" }],
    ["two near-identical seat colours", { player: "#3f8fe0", enemy: "#3f8fe1" }],
    ["blue-only colours 99 apart", { player: "#000000", enemy: "#000063" }],
    ["seat colours 99 apart", { player: "#000000", enemy: "#630000" }],
    ["two close seat colours", { player: "#3f8fe0", enemy: "#4f8fe0" }],
    ["an unknown seat", { player: "#3f8fe0", enemy: "#d93a2b", ally: "#00ff00" }],
  ])("rejects %s", (_name, raw) => {
    expect(() => loadSeatColors(raw)).toThrow(/Invalid seat colors/);
  });
});

describe("hexToRgb", () => {
  it("returns channels as fractions of one", () => {
    expect(hexToRgb("#ff8000")).toEqual([1, 128 / 255, 0]);
  });
});

describe("the rendered owner palette", () => {
  it("comes from the data: the player seat first, the enemy seat second", () => {
    const colors = loadSeatColors(seatColorsJson);
    expect(FACTION_PALETTE).toEqual([hexToRgb(colors.player), hexToRgb(colors.enemy)]);
  });

  it("tells the player's units from the enemy's by a wide channel gap", () => {
    const [pr, pg, pb] = ownerColor(0);
    const [er, eg, eb] = ownerColor(1);
    expect(Math.abs(pr - er) + Math.abs(pg - eg) + Math.abs(pb - eb)).toBeGreaterThan(0.8);
  });

  it("accepts blue-only colours 100 apart and upper case hex", () => {
    expect(loadSeatColors({ player: "#000000", enemy: "#000064" }).enemy).toBe("#000064");
    expect(loadSeatColors({ player: "#3F9BFF", enemy: "#E0392B" }).player).toBe("#3F9BFF");
  });

  it("accepts seat colours that are just far enough apart", () => {
    expect(loadSeatColors({ player: "#000000", enemy: "#640000" }).enemy).toBe("#640000");
  });

  it("keeps both seats away from the neutral grey", () => {
    for (const color of FACTION_PALETTE) {
      const gap = color.reduce((sum, channel, i) => sum + Math.abs(channel - NEUTRAL_COLOR[i]), 0);
      expect(gap).toBeGreaterThan(0.5);
    }
  });
});
