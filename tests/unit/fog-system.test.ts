import { describe, expect, it } from "vitest";
import { EXPLORED, HIDDEN, VISIBLE } from "../../src/shared/fogState";
import { fromInt } from "../../src/sim/fixed";
import { installFog } from "../../src/sim/fogSystem";
import { sightTable } from "../../src/sim/sight";
import {
  defs,
  FORT,
  HALL,
  HUT,
  SCOUT,
  SHAPES,
  SHAPE_RADIUS,
  setup,
  tables,
  withFog,
  withShapes,
} from "./support/fogFixture";

describe("fog system", () => {
  it("reveals cells within a unit's sight radius for its owner only", () => {
    const { sim, fog, add } = withFog();
    add(0, SCOUT, 10, 10);
    sim.step();
    expect(fog.stateAt(0, 13, 10)).toBe(VISIBLE);
    expect(fog.stateAt(0, 14, 10)).toBe(HIDDEN);
    expect(fog.stateAt(1, 10, 10)).toBe(HIDDEN);
  });

  it("reveals for the last player too and for neither when unowned", () => {
    const { sim, fog, add } = withFog();
    add(1, HUT, 20, 20);
    add(-1, SCOUT, 5, 5);
    add(2, SCOUT, 5, 5);
    sim.step();
    expect(fog.stateAt(1, 22, 20)).toBe(VISIBLE);
    expect(fog.stateAt(1, 23, 20)).toBe(HIDDEN);
    expect(fog.stateAt(1, 5, 5)).toBe(HIDDEN);
    expect(fog.stateAt(0, 5, 5)).toBe(HIDDEN);
  });

  it("does not reveal for an owner past the last player", () => {
    const { sim, fog, add } = withFog();
    add(2, SCOUT, 5, 5);
    sim.step();
    expect(fog.snapshotGrid(0).every((cell) => cell === HIDDEN)).toBe(true);
    expect(fog.snapshotGrid(1).every((cell) => cell === HIDDEN)).toBe(true);
  });

  it("keeps cells explored after the viewer dies", () => {
    const { sim, fog, add } = withFog();
    const id = add(0, SCOUT, 10, 10);
    sim.step();
    sim.world.store.owner[id] = -1;
    sim.step();
    expect(fog.stateAt(0, 10, 10)).toBe(EXPLORED);
  });

  it("follows a unit as it moves", () => {
    const { sim, fog, add } = withFog();
    const id = add(0, SCOUT, 10, 10);
    sim.step();
    sim.world.store.x[id] = fromInt(20);
    sim.step();
    expect(fog.stateAt(0, 10, 10)).toBe(EXPLORED);
    expect(fog.stateAt(0, 20, 10)).toBe(VISIBLE);
  });

  it("reveals each player's own grid", () => {
    const { sim, fog, add } = withFog();
    add(0, SCOUT, 4, 4);
    add(1, SCOUT, 25, 25);
    sim.step();
    expect(fog.snapshotGrid(1)).not.toEqual(fog.snapshotGrid(0));
    expect(fog.snapshotGrid(1)[25 * 32 + 25]).toBe(VISIBLE);
    expect(fog.snapshotGrid(0)[25 * 32 + 25]).toBe(HIDDEN);
  });
});

describe("fog on a non-square map", () => {
  it("indexes cells by the map width and height", () => {
    const { sim, fog, add } = withFog(20, 6);
    add(0, SCOUT, 18, 5);
    sim.step();
    expect(fog.snapshotGrid(0)).toHaveLength(120);
    expect(fog.stateAt(0, 18, 5)).toBe(VISIBLE);
    expect(fog.snapshotGrid(0)[5 * 20 + 18]).toBe(VISIBLE);
    expect(fog.stateAt(0, 19, 5)).toBe(VISIBLE);
  });
});

describe("structure sight from the footprint centre", () => {
  it("reveals around the centre of a multi-tile structure", () => {
    const { sim, fog, add } = withFog();
    add(0, FORT, 14, 6);
    sim.step();
    expect(fog.stateAt(0, 17, 7)).toBe(VISIBLE);
    expect(fog.stateAt(0, 12, 7)).toBe(HIDDEN);
    expect(fog.stateAt(0, 15, 5)).toBe(VISIBLE);
    expect(fog.stateAt(0, 15, 4)).toBe(HIDDEN);
  });

  it("uses width for x and height for y on a non-square footprint", () => {
    const { sim, fog, add } = withFog();
    add(0, HALL, 14, 6);
    sim.step();
    expect(fog.stateAt(0, 18, 6)).toBe(VISIBLE);
    expect(fog.stateAt(0, 16, 4)).toBe(VISIBLE);
    expect(fog.stateAt(0, 16, 3)).toBe(HIDDEN);
    expect(fog.stateAt(0, 16, 9)).toBe(HIDDEN);
  });

  it("reveals a one-tile structure from its own tile", () => {
    const { sim, fog, add } = withFog();
    add(0, HUT, 14, 6);
    sim.step();
    expect(fog.stateAt(0, 16, 6)).toBe(VISIBLE);
    expect(fog.stateAt(0, 12, 6)).toBe(VISIBLE);
    expect(fog.stateAt(0, 17, 6)).toBe(HIDDEN);
  });
});

describe("fog timing and failure", () => {
  it("is already revealed at install, before any step", () => {
    const { sim, add } = setup();
    add(0, SCOUT, 10, 10);
    const fog = installFog(sim, defs, sightTable(tables));
    expect(fog.stateAt(0, 10, 10)).toBe(VISIBLE);
  });

  it("runs after every other system however it was registered", () => {
    const { sim, fog, add } = withFog();
    const id = add(0, SCOUT, 10, 10);
    sim.step();
    sim.systems.push((world) => {
      world.store.x[id] = fromInt(20);
    });
    sim.step();
    expect(fog.stateAt(0, 20, 10)).toBe(VISIBLE);
    expect(fog.stateAt(0, 10, 10)).toBe(EXPLORED);
  });

  it("fails fast on an entity whose def has no sight entry", () => {
    const { sim, add } = withFog();
    const id = add(0, SCOUT, 5, 5);
    sim.world.store.def[id] = 99;
    expect(() => sim.step()).toThrow("no sight entry for def 99");
  });

  it("fails fast at install on an entity with a def the table lacks", () => {
    const { sim, add } = setup();
    add(0, 99, 5, 5);
    expect(() => installFog(sim, defs, sightTable(tables))).toThrow("no sight entry for def 99");
  });

  it("fails fast on a structure entity whose def is not a structure", () => {
    const { sim, add } = setup();
    const id = add(0, SCOUT, 5, 5);
    sim.world.store.kind[id] = 2;
    expect(() => installFog(sim, defs, sightTable(tables))).toThrow(
      "structure entity has no structure def",
    );
  });
});

describe("fog def -1", () => {
  it("fails fast instead of wrapping to the last entry", () => {
    const { sim, add } = withFog();
    const id = add(0, SCOUT, 5, 5);
    sim.world.store.def[id] = -1;
    expect(() => sim.step()).toThrow("no sight entry for def -1");
  });

  it("fails fast on the first def index past the table", () => {
    const { sim, add } = withFog();
    const id = add(0, SCOUT, 5, 5);
    sim.world.store.def[id] = SCOUT + 1;
    expect(() => sim.step()).toThrow("no sight entry for def 4");
  });
});

type Axis = "x" | "y";
type Centre = readonly [number, number];

const LOWER_RIGHT_CENTRE: Record<keyof typeof SHAPES, Centre> = {
  fort: [1, 1],
  barn: [1, 1],
  tall: [1, 1],
  hall: [2, 0],
  post: [0, 2],
  slab: [1, 1],
};
const REVEAL_ANCHORS: readonly Centre[] = [
  [12, 6],
  [6, 12],
];
const revealCases = (Object.keys(SHAPES) as (keyof typeof SHAPES)[]).flatMap((shape) =>
  REVEAL_ANCHORS.flatMap((anchor) =>
    (["x", "y"] as const).map((axis) => ({ shape, anchor, axis })),
  ),
);

function lineTile(centre: Centre, axis: Axis, offset: number): [number, number] {
  return axis === "x" ? [centre[0] + offset, centre[1]] : [centre[0], centre[1] + offset];
}

describe("structure sight uses the lower-right centre of an even footprint", () => {
  it.each(revealCases)("$shape at $anchor along $axis", ({ shape, anchor, axis }) => {
    const { sim, fog, add } = withShapes();
    add(0, SHAPES[shape].def, anchor[0], anchor[1]);
    sim.step();
    const centre: Centre = [
      anchor[0] + LOWER_RIGHT_CENTRE[shape][0],
      anchor[1] + LOWER_RIGHT_CENTRE[shape][1],
    ];
    const state = (offset: number): number => fog.stateAt(0, ...lineTile(centre, axis, offset));
    expect(state(-SHAPE_RADIUS)).toBe(VISIBLE);
    expect(state(-SHAPE_RADIUS - 1)).toBe(HIDDEN);
    expect(state(SHAPE_RADIUS)).toBe(VISIBLE);
    expect(state(SHAPE_RADIUS + 1)).toBe(HIDDEN);
  });
});
