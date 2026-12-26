import { describe, expect, it } from "vitest";
import { VISIBLE, HIDDEN } from "../../src/shared/fogState";
import { fromInt } from "../../src/sim/fixed";
import { despawnEntity } from "../../src/sim/world";
import type { Sim } from "../../src/sim/tick";
import { footprintCases } from "./support/footprintCases";
import {
  FORT,
  PEBBLE,
  SCOUT,
  SHAPES,
  SHAPE_SCOUT,
  setup,
  withFog,
  withShapes,
} from "./support/fogFixture";

describe("sim.view", () => {
  it("is undefined until fog is installed", () => {
    expect(setup().sim.view(0)).toBeUndefined();
  });

  it("includes own entities, visible enemies and omits enemies in fog", () => {
    const { sim, add } = withFog();
    const mine = add(0, SCOUT, 10, 10);
    const near = add(1, SCOUT, 12, 10);
    const far = add(1, SCOUT, 25, 25);
    sim.step();
    expect([...(sim.view(0)?.entityIds ?? [])]).toEqual([mine, near]);
    expect([...(sim.view(1)?.entityIds ?? [])]).toEqual([mine, near, far]);
  });

  it("applies the same rule to the AI player", () => {
    const { sim, add } = withFog();
    const human = add(0, SCOUT, 10, 10);
    const ai = add(1, SCOUT, 11, 10);
    sim.step();
    expect(sim.view(1)?.entityIds).toContain(human);
    sim.world.store.x[ai] = fromInt(30);
    sim.step();
    expect(sim.view(1)?.entityIds).not.toContain(human);
  });

  it("shows neutral entities only on visible cells", () => {
    const { sim, add } = withFog();
    add(0, SCOUT, 10, 10);
    const near = add(-1, SCOUT, 11, 10);
    const far = add(-1, SCOUT, 25, 25);
    sim.step();
    expect(sim.view(0)?.entityIds).toContain(near);
    expect(sim.view(0)?.entityIds).not.toContain(far);
    expect(sim.view(1)?.entityIds).not.toContain(near);
  });

  it("hides an enemy that leaves sight while the cell it stood on remains visible to the viewer", () => {
    const { sim, fog, add } = withFog();
    add(0, SCOUT, 10, 10);
    const enemy = add(1, SCOUT, 12, 10);
    sim.step();
    expect(fog.stateAt(0, 12, 10)).toBe(VISIBLE);
    sim.world.store.x[enemy] = fromInt(28);
    sim.step();
    expect(sim.view(0)?.entityIds).not.toContain(enemy);
    expect(fog.stateAt(0, 12, 10)).toBe(VISIBLE);
  });

  it("omits dead and out-of-map entities but keeps the player's own", () => {
    const { sim, add } = withFog();
    add(0, SCOUT, 10, 10);
    const dead = add(0, SCOUT, 11, 10);
    const outside = add(1, SCOUT, 40, 40);
    const own = add(0, SCOUT, 40, 40);
    despawnEntity(sim.world, dead);
    sim.step();
    const ids = sim.view(0)?.entityIds;
    expect(ids).not.toContain(dead);
    expect(ids).not.toContain(outside);
    expect(ids).toContain(own);
  });

  it("exposes the player's own grid as vis", () => {
    const { sim, add } = withFog(8, 8);
    add(0, SCOUT, 1, 1);
    sim.step();
    expect(sim.view(0)?.vis[9]).toBe(VISIBLE);
    expect(sim.view(0)?.vis[63]).toBe(HIDDEN);
    expect(sim.view(1)?.vis[9]).toBe(HIDDEN);
  });
});

function litTiles(
  fog: NonNullable<Sim["fog"]>,
  anchor: readonly [number, number],
  size: { w: number; h: number },
): string[] {
  const lit: string[] = [];
  for (let dy = 0; dy < size.h; dy++) {
    for (let dx = 0; dx < size.w; dx++) {
      const [x, y] = [anchor[0] + dx, anchor[1] + dy];
      if (fog.isVisible(0, x, y)) lit.push(`${String(x)},${String(y)}`);
    }
  }
  return lit;
}

describe("sim.view axes and footprints", () => {
  it("tests the enemy's y coordinate, not its x", () => {
    const { sim, add } = withFog();
    add(0, SCOUT, 10, 4);
    const edge = add(1, SCOUT, 10, 7);
    const beyond = add(1, SCOUT, 10, 8);
    sim.step();
    expect(sim.view(0)?.entityIds).toContain(edge);
    expect(sim.view(0)?.entityIds).not.toContain(beyond);
  });

  it("tests the enemy's x coordinate, not its y", () => {
    const { sim, add } = withFog();
    add(0, SCOUT, 10, 4);
    const edge = add(1, SCOUT, 13, 4);
    const beyond = add(1, SCOUT, 14, 4);
    sim.step();
    expect(sim.view(0)?.entityIds).toContain(edge);
    expect(sim.view(0)?.entityIds).not.toContain(beyond);
  });

  it.each(footprintCases)("$name", ({ shape, anchor, viewer, outside, expectedLit, inView }) => {
    const { sim, fog, add } = withShapes();
    add(0, SHAPE_SCOUT, viewer[0], viewer[1]);
    const id = add(1, SHAPES[shape].def, anchor[0], anchor[1]);
    sim.step();
    expect(fog.isVisible(0, outside[0], outside[1])).toBe(true);
    expect(litTiles(fog, anchor, SHAPES[shape])).toEqual(expectedLit);
    expect(sim.view(0)?.entityIds.includes(id)).toBe(inView);
  });

  it("counts an interior tile: a radius-0 viewer on the centre of a 3x3 sees it", () => {
    const { sim, fog, add } = withShapes();
    add(0, PEBBLE, 13, 13);
    const fort = add(1, SHAPES.fort.def, 12, 12);
    sim.step();
    expect(litTiles(fog, [12, 12], SHAPES.fort)).toEqual(["13,13"]);
    expect(sim.view(0)?.entityIds).toContain(fort);
  });

  it("always includes own structures even when their tiles are fogged", () => {
    const { sim, add } = withFog();
    const fort = add(0, FORT, 20, 20);
    sim.fog?.update(0, []);
    expect(sim.view(0)?.entityIds).toContain(fort);
  });
});
