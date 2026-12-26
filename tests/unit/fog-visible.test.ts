import { describe, expect, it } from "vitest";
import { VISIBLE, HIDDEN } from "../../src/shared/fogState";
import { fromInt } from "../../src/sim/fixed";
import { despawnEntity } from "../../src/sim/world";
import { SCOUT, setup, withFog } from "./support/fogFixture";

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
