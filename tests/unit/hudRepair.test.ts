import { describe, expect, it } from "vitest";
import { buildHud } from "../../src/worker/hudRecord";
import { addStructure, DEFS, send, withWorks } from "./support/productionFixture";

describe("hud repairs", () => {
  it("lists the viewer's own repairs with their paused state", () => {
    const { sim, works } = withWorks();
    sim.world.store.hp[works] = (DEFS.structure("works")?.def.hp ?? 0) - 100;
    send(sim, { type: "repair", structureId: works });
    expect(buildHud(sim.world, 0).repairs).toEqual([{ structure: works, paused: false }]);
  });

  it("never sends the opponent's repairs", () => {
    const { sim } = withWorks();
    const theirs = addStructure(sim, "works", 1, [14, 14]);
    sim.world.store.hp[theirs] = 1;
    send(sim, { type: "repair", structureId: theirs }, 1);
    expect(buildHud(sim.world, 0).repairs).toEqual([]);
    expect(buildHud(sim.world, 1).repairs).toEqual([{ structure: theirs, paused: false }]);
  });
});
