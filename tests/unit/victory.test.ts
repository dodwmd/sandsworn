import { describe, expect, it } from "vitest";
import { hashWorld } from "../../src/sim/hash";
import { Outcome } from "../../src/sim/battle";
import { despawnEntity } from "../../src/sim/world";
import { combatRig, eventsOf, playerOf, type CombatRig } from "./support/combatFixture";

const PLAYER = 0;
const ENEMY = 1;

function shootsYard(rig: CombatRig, x: number, y: number, hp = 1): number {
  const yard = rig.spawn("yard", ENEMY, x, y);
  rig.sim.world.store.hp[yard] = hp;
  rig.spawn("infantry", PLAYER, x - 4, y + 1);
  return yard;
}

describe("victory", () => {
  it("emits victory once when the last enemy structure falls", () => {
    const rig = combatRig();
    rig.spawn("yard", PLAYER, 20, 22);
    shootsYard(rig, 10, 8);
    const events = rig.run(30);
    expect(eventsOf(events, "victory")).toEqual([{ type: "victory", player: PLAYER }]);
    expect(eventsOf(events, "defeat")).toEqual([]);
    expect(rig.sim.world.battle.outcome).toBe(Outcome.Victory);
  });

  it("emits victory on the tick of the last kill", () => {
    const rig = combatRig();
    rig.spawn("yard", PLAYER, 20, 22);
    shootsYard(rig, 10, 8);
    const events = rig.run(1);
    expect(eventsOf(events, "structureDestroyed")).toHaveLength(1);
    expect(eventsOf(events, "victory")).toHaveLength(1);
  });

  it("waits for every enemy structure, not only yards", () => {
    const rig = combatRig();
    rig.spawn("yard", PLAYER, 20, 22);
    shootsYard(rig, 10, 8);
    rig.spawn("barracks", ENEMY, 24, 4);
    const events = rig.run(5);
    expect(eventsOf(events, "structureDestroyed")).toHaveLength(1);
    expect(eventsOf(events, "victory")).toEqual([]);
    expect(rig.sim.world.battle.outcome).toBe(Outcome.Running);
  });

  it("waits for the second of two enemy yards", () => {
    const rig = combatRig();
    rig.spawn("yard", PLAYER, 20, 22);
    shootsYard(rig, 10, 8);
    shootsYard(rig, 24, 5, 3);
    const first = rig.run(2);
    expect(eventsOf(first, "victory")).toEqual([]);
    const later = rig.run(200);
    expect(eventsOf(later, "victory")).toHaveLength(1);
  });

  it("is not triggered by enemy units alone", () => {
    const rig = combatRig();
    rig.spawn("yard", PLAYER, 20, 22);
    rig.spawn("yard", ENEMY, 4, 4);
    rig.spawn("infantry", ENEMY, 12, 12);
    expect(eventsOf(rig.run(5), "victory")).toEqual([]);
  });

  it("counts a structure spawned after the first tick", () => {
    const rig = combatRig();
    rig.spawn("yard", PLAYER, 20, 22);
    rig.run(3);
    shootsYard(rig, 10, 8);
    expect(eventsOf(rig.run(1), "victory")).toHaveLength(1);
  });
});

describe("sides with several players", () => {
  it("waits until every AI player has lost its structures", () => {
    const rig = combatRig(undefined, [playerOf(0, false), playerOf(1, true), playerOf(2, true)]);
    rig.spawn("yard", PLAYER, 20, 22);
    shootsYard(rig, 10, 8);
    rig.spawn("yard", 2, 24, 4);
    const events = rig.run(5);
    expect(eventsOf(events, "structureDestroyed")).toHaveLength(1);
    expect(eventsOf(events, "victory")).toEqual([]);
  });

  it("announces defeat only to humans who owned a structure", () => {
    const rig = combatRig(undefined, [playerOf(0, false), playerOf(1, false), playerOf(2, true)]);
    rig.spawn("yard", 2, 20, 22);
    const yard = rig.spawn("yard", PLAYER, 5, 6);
    rig.sim.world.store.hp[yard] = 1;
    rig.spawn("infantry", 2, 9, 7);
    expect(eventsOf(rig.run(1), "defeat")).toEqual([{ type: "defeat", player: PLAYER }]);
  });

  it("announces victory to every human", () => {
    const rig = combatRig(undefined, [playerOf(0, false), playerOf(1, true), playerOf(2, false)]);
    shootsYard(rig, 10, 8);
    rig.spawn("yard", PLAYER, 20, 22);
    expect(eventsOf(rig.run(1), "victory")).toEqual([
      { type: "victory", player: 0 },
      { type: "victory", player: 2 },
    ]);
  });
});

describe("defeat", () => {
  it("emits defeat when the player's last structure falls", () => {
    const rig = combatRig();
    rig.spawn("yard", ENEMY, 20, 22);
    const yard = rig.spawn("yard", PLAYER, 5, 6);
    rig.sim.world.store.hp[yard] = 1;
    rig.spawn("infantry", ENEMY, 9, 7);
    const events = rig.run(1);
    expect(eventsOf(events, "defeat")).toEqual([{ type: "defeat", player: PLAYER }]);
    expect(eventsOf(events, "victory")).toEqual([]);
    expect(rig.sim.world.battle.outcome).toBe(Outcome.Defeat);
  });

  it("ignores a neutral structure when counting the player's structures", () => {
    const rig = combatRig();
    rig.spawn("yard", ENEMY, 20, 22);
    const neutral = rig.spawn("power", PLAYER, 25, 3);
    rig.sim.world.store.owner[neutral] = -1;
    const yard = rig.spawn("yard", PLAYER, 5, 6);
    rig.sim.world.store.hp[yard] = 1;
    rig.spawn("infantry", ENEMY, 9, 7);
    expect(eventsOf(rig.run(1), "defeat")).toEqual([{ type: "defeat", player: PLAYER }]);
  });

  it("does not defeat a player who still owns another structure", () => {
    const rig = combatRig();
    rig.spawn("yard", ENEMY, 20, 22);
    rig.spawn("power", PLAYER, 25, 3);
    const yard = rig.spawn("yard", PLAYER, 5, 6);
    rig.sim.world.store.hp[yard] = 1;
    rig.spawn("infantry", ENEMY, 9, 7);
    expect(eventsOf(rig.run(3), "defeat")).toEqual([]);
  });

  it("prefers defeat when both sides lose their last structure on the same tick", () => {
    const rig = combatRig();
    const mine = rig.spawn("yard", PLAYER, 5, 6);
    const theirs = rig.spawn("yard", ENEMY, 20, 22);
    rig.sim.world.store.hp[mine] = 1;
    rig.sim.world.store.hp[theirs] = 1;
    rig.spawn("infantry", ENEMY, 9, 7);
    rig.spawn("infantry", PLAYER, 16, 23);
    const events = rig.run(1);
    expect(eventsOf(events, "structureDestroyed")).toHaveLength(2);
    expect(eventsOf(events, "defeat")).toEqual([{ type: "defeat", player: PLAYER }]);
    expect(eventsOf(events, "victory")).toEqual([]);
    expect(rig.sim.world.battle.outcome).toBe(Outcome.Defeat);
  });

  it("reaches the same defeat hash on every run of the same-tick trade", () => {
    const hashOfRun = (): string => {
      const rig = combatRig();
      const mine = rig.spawn("yard", PLAYER, 5, 6);
      const theirs = rig.spawn("yard", ENEMY, 20, 22);
      rig.sim.world.store.hp[mine] = 1;
      rig.sim.world.store.hp[theirs] = 1;
      rig.spawn("infantry", ENEMY, 9, 7);
      rig.spawn("infantry", PLAYER, 16, 23);
      rig.run(3);
      return hashWorld(rig.sim.world);
    };
    expect(hashOfRun()).toBe(hashOfRun());
  });

  it("does not end a battle in which nobody has a structure", () => {
    const rig = combatRig();
    rig.spawn("infantry", PLAYER, 5, 5);
    rig.spawn("infantry", ENEMY, 7, 6);
    const events = rig.run(10);
    expect(eventsOf(events, "victory")).toEqual([]);
    expect(eventsOf(events, "defeat")).toEqual([]);
  });
});

describe("terminal state", () => {
  function finishedRig(): CombatRig {
    const rig = combatRig();
    rig.spawn("yard", PLAYER, 20, 22);
    shootsYard(rig, 10, 8);
    rig.run(1);
    return rig;
  }

  it("emits no further victory events", () => {
    const rig = finishedRig();
    expect(eventsOf(rig.run(40), "victory")).toEqual([]);
  });

  it("stops combat after the battle is decided", () => {
    const rig = finishedRig();
    const shooter = rig.spawn("infantry", PLAYER, 15, 15);
    const target = rig.spawn("infantry", ENEMY, 17, 16);
    const events = rig.run(30);
    expect(rig.hp(target)).toBe(80);
    expect(rig.hp(shooter)).toBe(80);
    expect(eventsOf(events, "unitDied")).toEqual([]);
  });

  it("does not turn a victory into a defeat afterwards", () => {
    const rig = finishedRig();
    despawnEntity(rig.sim.world, 0);
    expect(eventsOf(rig.run(5), "defeat")).toEqual([]);
    expect(rig.sim.world.battle.outcome).toBe(Outcome.Victory);
  });

  it("is part of the world hash", () => {
    const running = combatRig();
    const decided = combatRig();
    decided.sim.world.battle.outcome = Outcome.Defeat;
    expect(hashWorld(decided.sim.world)).not.toBe(hashWorld(running.sim.world));
  });

  it("hashes which players have owned a structure", () => {
    const plain = combatRig();
    const marked = combatRig();
    marked.sim.world.battle.seen[ENEMY] = 1;
    expect(hashWorld(marked.sim.world)).not.toBe(hashWorld(plain.sim.world));
  });
});
