import { describe, expect, it } from "vitest";
import { VISIBLE, HIDDEN } from "../../src/shared/fogState";
import { fromInt } from "../../src/sim/fixed";
import { despawnEntity } from "../../src/sim/world";
import type { Sim } from "../../src/sim/tick";
import { FORT, HALL, SCOUT, setup, withFog } from "./support/fogFixture";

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

const FORT_SIZE = { w: 3, h: 3 };
const HALL_SIZE = { w: 5, h: 1 };

function litTiles(
  fog: NonNullable<Sim["fog"]>,
  anchor: { x: number; y: number },
  size: { w: number; h: number },
): string[] {
  const lit: string[] = [];
  for (let dy = 0; dy < size.h; dy++) {
    for (let dx = 0; dx < size.w; dx++) {
      const [x, y] = [anchor.x + dx, anchor.y + dy];
      if (fog.isVisible(0, x, y)) lit.push(`${String(x)},${String(y)}`);
    }
  }
  return lit;
}

describe("sim.view axes and footprints", () => {
  it("tests the enemy's y coordinate, not its x", () => {
    const { sim, add } = withFog();
    add(0, SCOUT, 10, 10);
    const edge = add(1, SCOUT, 10, 13);
    const beyond = add(1, SCOUT, 10, 14);
    sim.step();
    expect(sim.view(0)?.entityIds).toContain(edge);
    expect(sim.view(0)?.entityIds).not.toContain(beyond);
  });

  it("tests the enemy's x coordinate, not its y", () => {
    const { sim, add } = withFog();
    add(0, SCOUT, 10, 10);
    const edge = add(1, SCOUT, 13, 10);
    const beyond = add(1, SCOUT, 14, 10);
    sim.step();
    expect(sim.view(0)?.entityIds).toContain(edge);
    expect(sim.view(0)?.entityIds).not.toContain(beyond);
  });

  it("shows a 3x3 structure lit only through its top-right tile, and hides one with no lit tile", () => {
    const { sim, fog, add } = withFog();
    add(0, SCOUT, 10, 10);
    const seen = add(1, FORT, 8, 13);
    const unseen = add(1, FORT, 13, 13);
    sim.step();
    expect(litTiles(fog, { x: 8, y: 13 }, FORT_SIZE)).toEqual(["10,13"]);
    expect(litTiles(fog, { x: 13, y: 13 }, FORT_SIZE)).toEqual([]);
    expect(sim.view(0)?.entityIds).toContain(seen);
    expect(sim.view(0)?.entityIds).not.toContain(unseen);
  });

  it("shows a 5x1 structure lit only through its last two tiles, and hides one with none", () => {
    const { sim, fog, add } = withFog();
    add(0, SCOUT, 10, 10);
    const seen = add(1, HALL, 4, 10);
    const unseen = add(1, HALL, 14, 10);
    sim.step();
    expect(litTiles(fog, { x: 4, y: 10 }, HALL_SIZE)).toEqual(["7,10", "8,10"]);
    expect(litTiles(fog, { x: 14, y: 10 }, HALL_SIZE)).toEqual([]);
    expect(sim.view(0)?.entityIds).toContain(seen);
    expect(sim.view(0)?.entityIds).not.toContain(unseen);
  });

  it("shows a 5x1 structure lit only through its first tile", () => {
    const { sim, fog, add } = withFog();
    add(0, SCOUT, 10, 10);
    const hall = add(1, HALL, 13, 10);
    sim.step();
    expect(litTiles(fog, { x: 13, y: 10 }, HALL_SIZE)).toEqual(["13,10"]);
    expect(sim.view(0)?.entityIds).toContain(hall);
  });

  it("shows a 3x3 structure lit only through its bottom-right tile", () => {
    const { sim, fog, add } = withFog();
    add(0, SCOUT, 21, 21);
    const fort = add(1, FORT, 17, 17);
    sim.step();
    expect(litTiles(fog, { x: 17, y: 17 }, FORT_SIZE)).toEqual(["19,19"]);
    expect(sim.view(0)?.entityIds).toContain(fort);
  });

  it("shows a 3x3 structure lit only through its bottom-left tile", () => {
    const { sim, fog, add } = withFog();
    add(0, SCOUT, 10, 22);
    const fort = add(1, FORT, 10, 17);
    sim.step();
    expect(litTiles(fog, { x: 10, y: 17 }, FORT_SIZE)).toEqual(["10,19"]);
    expect(sim.view(0)?.entityIds).toContain(fort);
  });

  it("hides a 3x3 structure whose lit neighbour tile lies just right of its footprint", () => {
    const { sim, fog, add } = withFog();
    add(0, SCOUT, 10, 10);
    const fort = add(1, FORT, 4, 10);
    sim.step();
    expect(fog.isVisible(0, 7, 10)).toBe(true);
    expect(litTiles(fog, { x: 4, y: 10 }, FORT_SIZE)).toEqual([]);
    expect(sim.view(0)?.entityIds).not.toContain(fort);
  });

  it("hides a 3x3 structure whose lit neighbour tile lies just below its footprint", () => {
    const { sim, fog, add } = withFog();
    add(0, SCOUT, 10, 10);
    const fort = add(1, FORT, 10, 4);
    sim.step();
    expect(fog.isVisible(0, 10, 7)).toBe(true);
    expect(litTiles(fog, { x: 10, y: 4 }, FORT_SIZE)).toEqual([]);
    expect(sim.view(0)?.entityIds).not.toContain(fort);
  });

  it("always includes own structures even when their tiles are fogged", () => {
    const { sim, add } = withFog();
    const fort = add(0, FORT, 20, 20);
    sim.fog?.update(0, []);
    expect(sim.view(0)?.entityIds).toContain(fort);
  });
});
