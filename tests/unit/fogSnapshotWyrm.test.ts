import { describe, expect, it } from "vitest";
import { ownerFromWire } from "../../src/game/protocol";
import { fromInt } from "../../src/sim/fixed";
import { hashWorld } from "../../src/sim/hash";
import type { Sim } from "../../src/sim/tick";
import { buildSnapshot } from "../../src/worker/snapshotMessage";
import { NEUTRAL, POST_RADIUS, SCOUT_RADIUS, wyrmFog } from "./support/wyrmFogFixture";

const ORIGIN = 10;

function snapshotIds(sim: Sim, player: number): number[] {
  return [...buildSnapshot(sim, [], player).message.entities.id];
}

describe("a wyrm under fog", () => {
  it.each([
    { offset: 0, shown: true },
    { offset: SCOUT_RADIUS, shown: true },
    { offset: SCOUT_RADIUS + 1, shown: false },
    { offset: 20, shown: false },
  ])("with the wyrm $offset tiles away, shown is $shown", ({ offset, shown }) => {
    const { sim, add } = wyrmFog();
    add("scout", 0, ORIGIN, ORIGIN);
    const wyrm = add("wyrm", NEUTRAL, ORIGIN + offset, ORIGIN);
    sim.step();
    const { entities } = buildSnapshot(sim, [], 0).message;
    expect(entities.id.includes(wyrm)).toBe(shown);
    expect(sim.view(0)?.entityIds.includes(wyrm)).toBe(shown);
    expect(entities.id).toHaveLength(shown ? 2 : 1);
    const owners = Array.from(entities.owner, ownerFromWire);
    expect(owners.includes(NEUTRAL)).toBe(shown);
  });

  it("appears the tick a friendly unit brings it into sight and leaves when the unit leaves", () => {
    const { sim, add } = wyrmFog();
    const scout = add("scout", 0, ORIGIN, ORIGIN);
    const wyrm = add("wyrm", NEUTRAL, ORIGIN + 8, ORIGIN);
    sim.step();
    expect(snapshotIds(sim, 0)).not.toContain(wyrm);
    sim.world.store.x[scout] = fromInt(ORIGIN + 6);
    sim.step();
    expect(snapshotIds(sim, 0)).toContain(wyrm);
    sim.world.store.x[scout] = fromInt(ORIGIN);
    sim.step();
    expect(snapshotIds(sim, 0)).not.toContain(wyrm);
  });

  it("is not revealed by the enemy's sight, which shows it to the enemy only", () => {
    const { sim, add } = wyrmFog();
    add("scout", 0, 30, 30);
    add("scout", 1, ORIGIN, ORIGIN);
    const wyrm = add("wyrm", NEUTRAL, ORIGIN + 2, ORIGIN);
    sim.step();
    expect(snapshotIds(sim, 0)).not.toContain(wyrm);
    expect(snapshotIds(sim, 1)).toContain(wyrm);
  });

  it("is revealed by a friendly structure's sight and no further", () => {
    const { sim, add } = wyrmFog();
    add("post", 0, ORIGIN, ORIGIN);
    const near = add("wyrm", NEUTRAL, ORIGIN + POST_RADIUS, ORIGIN);
    const far = add("wyrm", NEUTRAL, ORIGIN + POST_RADIUS + 1, ORIGIN);
    sim.step();
    expect(snapshotIds(sim, 0)).toContain(near);
    expect(snapshotIds(sim, 0)).not.toContain(far);
  });

  it("does not use its own sight to reveal anything to the player", () => {
    const { sim, add } = wyrmFog();
    const wyrm = add("wyrm", NEUTRAL, ORIGIN, ORIGIN);
    const enemy = add("scout", 1, ORIGIN + 5, ORIGIN);
    sim.step();
    expect(snapshotIds(sim, 0)).not.toContain(wyrm);
    expect(snapshotIds(sim, 0)).not.toContain(enemy);
  });

  it("leaves the world hash unchanged by who can see it", () => {
    const build = (): ReturnType<typeof wyrmFog> => {
      const setup = wyrmFog();
      setup.add("scout", 0, ORIGIN, ORIGIN);
      setup.add("wyrm", NEUTRAL, ORIGIN + 20, ORIGIN);
      setup.sim.step();
      return setup;
    };
    const watched = build();
    const unwatched = build();
    snapshotIds(watched.sim, 0);
    snapshotIds(watched.sim, 1);
    expect(hashWorld(watched.sim.world)).toBe(hashWorld(unwatched.sim.world));
  });
});
