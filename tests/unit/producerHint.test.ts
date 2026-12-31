import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createProducerHint } from "../../src/game/producerHint";
import { createDefLookup } from "../../src/sim/defs";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const PLAYER = 0;
const ENEMY = 1;
const defs = createDefLookup(loadGameData(rawGameContent));
const barracks = defs.structure("barracks")?.index ?? -1;
const factory = defs.structure("factory")?.index ?? -1;
const power = defs.structure("power")?.index ?? -1;

const row = (def: number, owner = PLAYER): Row => ({ id: 5, x: 3, y: 3, owner, def });
const at = (rows: Row[]): ReturnType<typeof snapshotOfRows> => snapshotOfRows(1, rows);

describe("the producer hint", () => {
  it("names the first own producer until one has been selected", () => {
    const hint = createProducerHint(defs, PLAYER);
    expect(hint.observe(at([row(barracks)]), false)).toBe("Select your Barracks to train units");
    expect(hint.observe(at([row(barracks)]), true)).toBe("");
    expect(hint.observe(at([row(barracks)]), false)).toBe("");
  });

  it("names whichever producer the player owns, not a fixed one", () => {
    const hint = createProducerHint(defs, PLAYER);
    expect(hint.observe(at([row(power), row(factory)]), false)).toBe(
      "Select your Vehicle Factory to train units",
    );
  });

  it("stays empty without an own structure that trains units", () => {
    const hint = createProducerHint(defs, PLAYER);
    expect(hint.observe(at([row(power), row(barracks, ENEMY)]), false)).toBe("");
  });
});
