import { expect, it } from "vitest";
import { EntityKind } from "../../src/sim/defs";
import { ONE, fromInt } from "../../src/sim/fixed";
import { spawnEntity } from "../../src/sim/world";
import { STRUCTURE_DEF, makeSim, order, unit } from "./support/orderFixture";

const SIZE = 12;
const ROW = 5;
const TICKS = 60;

it("never frees the tile of a structure that was placed on a tile a unit is leaving", () => {
  const sim = makeSim(ONE / 4, SIZE);
  const walker = unit(sim, 5, ROW);
  const follower = unit(sim, 6, ROW);
  order(sim, { type: "move", unitIds: [walker], x: 1, y: ROW });
  order(sim, { type: "move", unitIds: [follower], x: 2, y: ROW });
  sim.step();
  spawnEntity(sim.world, {
    def: STRUCTURE_DEF,
    kind: EntityKind.structure,
    owner: 0,
    x: fromInt(5),
    y: fromInt(ROW),
    hp: 1,
  });
  const { x, y } = sim.world.store;
  let ticksOnStructure = 0;
  for (let tick = 0; tick < TICKS; tick++) {
    sim.step();
    if (x[follower] === fromInt(5) && y[follower] === fromInt(ROW)) ticksOnStructure++;
  }
  expect(ticksOnStructure).toBe(0);
});
