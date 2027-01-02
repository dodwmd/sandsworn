import { describe, expect, it } from "vitest";
import { Occupancy } from "../../src/sim/avoidance";
import { speedOfDef } from "../../src/sim/speedLookup";
import { ReachView } from "../../src/sim/reachView";
import { NO_FLIERS } from "./support/noFliers";
import {
  HARVESTER_DEF,
  SPEEDS,
  TANK_DEF,
  makeEconomySim,
  spawnAt,
  TABLES,
} from "./helpers/economyFixture";
import { footprintTable } from "../../src/sim/footprints";
import { createDefLookup } from "../../src/sim/defs";

const OUTSIDE_TABLE = SPEEDS.length;
const FOOTPRINTS = footprintTable(TABLES, createDefLookup(TABLES));

function sceneWithUnknownFriend(): {
  sim: ReturnType<typeof makeEconomySim>;
  mover: number;
  friend: number;
} {
  const sim = makeEconomySim({ movement: false });
  const mover = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
  const friend = spawnAt(sim, TANK_DEF, 0, [6, 6]);
  sim.world.store.def[friend] = OUTSIDE_TABLE;
  return { sim, mover, friend };
}

describe("the shared speed lookup", () => {
  it.each([-1, OUTSIDE_TABLE])("throws for def %i", (def) => {
    expect(() => speedOfDef(SPEEDS, def)).toThrow(`def ${String(def)}`);
  });

  it("returns the speed of a known def", () => {
    expect(speedOfDef(SPEEDS, TANK_DEF)).toBe(SPEEDS[TANK_DEF]);
  });

  it("throws on the mover path when a friend's def has no entry", () => {
    const { sim, mover, friend } = sceneWithUnknownFriend();
    const occupancy = Occupancy.from(sim.world, FOOTPRINTS, NO_FLIERS);
    expect(() => occupancy.isShovable(mover, friend, SPEEDS)).toThrow(
      `def ${String(OUTSIDE_TABLE)}`,
    );
  });

  it("throws on the reach path when a friend's def has no entry", () => {
    const { sim, mover } = sceneWithUnknownFriend();
    const view = new ReachView(sim.world, { footprints: FOOTPRINTS, isFlier: NO_FLIERS }, SPEEDS);
    expect(() => view.reacher(mover, "now")).toThrow(`def ${String(OUTSIDE_TABLE)}`);
  });
});
