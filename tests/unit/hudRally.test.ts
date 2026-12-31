import { describe, expect, it } from "vitest";
import { buildHud } from "../../src/worker/hudRecord";
import { addStructure, send, stepAll, withWorks } from "./support/productionFixture";

const SPOT = { x: 18, y: 12 } as const;

describe("hud rally points", () => {
  it("lists the viewer's own rally points", () => {
    const { sim, works } = withWorks();
    send(sim, { type: "setRally", producerId: works, ...SPOT });
    expect(buildHud(sim.world, 0).rallies).toEqual([{ producer: works, ...SPOT }]);
  });

  it("is empty when nothing is set or after a clear", () => {
    const { sim, works } = withWorks();
    expect(buildHud(sim.world, 0).rallies).toEqual([]);
    send(sim, { type: "setRally", producerId: works, ...SPOT });
    send(sim, { type: "clearRally", producerId: works });
    expect(buildHud(sim.world, 0).rallies).toEqual([]);
  });

  it("never sends the opponent's rally point", () => {
    const { sim } = withWorks();
    const theirs = addStructure(sim, "works", 1, [14, 14]);
    send(sim, { type: "setRally", producerId: theirs, ...SPOT }, 1);
    expect(sim.world.production.rally.size).toBe(1);
    expect(buildHud(sim.world, 0).rallies).toEqual([]);
    expect(buildHud(sim.world, 1).rallies).toEqual([{ producer: theirs, ...SPOT }]);
  });

  it("drops the entry of a producer that is gone or whose id was reused", () => {
    const { sim, works } = withWorks();
    send(sim, { type: "setRally", producerId: works, ...SPOT });
    sim.world.store.free(works);
    expect(buildHud(sim.world, 0).rallies).toEqual([]);
    addStructure(sim, "works", 0, [10, 2]);
    stepAll(sim, 1);
    expect(buildHud(sim.world, 0).rallies).toEqual([]);
  });

  it("does not hand a freed producer's rally to a structure on the same id before the next tick", () => {
    const { sim, works } = withWorks();
    send(sim, { type: "setRally", producerId: works, ...SPOT });
    sim.world.store.free(works);
    expect(addStructure(sim, "works", 0, [10, 2])).toBe(works);
    expect(buildHud(sim.world, 0).rallies).toEqual([]);
  });

  it("lists rally points in producer id order", () => {
    const { sim, works } = withWorks();
    const second = addStructure(sim, "works", 0, [14, 2]);
    send(sim, { type: "setRally", producerId: second, ...SPOT });
    send(sim, { type: "setRally", producerId: works, x: 3, y: 3 });
    expect(buildHud(sim.world, 0).rallies.map((entry) => entry.producer)).toEqual([works, second]);
  });
});
