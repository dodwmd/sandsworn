import { describe, expect, it } from "vitest";
import { Outcome, createBattleState, noteStructureOwner } from "../../src/sim/battle";
import { EntityKind } from "../../src/sim/defs";
import { createWorld, spawnEntity, type Player, type World } from "../../src/sim/world";

const ANY_DEF = 0;

const PLAYERS: Player[] = [0, 1, 2].map((id) => ({
  id,
  factionId: "f",
  supplies: 0,
  powerProduced: 0,
  powerUsed: 0,
  isAI: id > 0,
}));

function spawn(world: World, kind: number, owner: number): void {
  spawnEntity(world, { def: ANY_DEF, kind, owner, x: 0, y: 0, hp: 1 });
}

function newWorld(): World {
  return createWorld({ width: 8, height: 8, seed: 1, players: PLAYERS });
}

describe("battle state", () => {
  it("starts running with nobody having owned a structure", () => {
    const battle = createBattleState(3);
    expect(battle.outcome).toBe(Outcome.Running);
    expect([...battle.seen]).toEqual([0, 0, 0]);
  });

  it("notes an owner once and ignores owners outside the players", () => {
    const battle = createBattleState(3);
    noteStructureOwner(battle, 2);
    noteStructureOwner(battle, 2);
    noteStructureOwner(battle, -1);
    noteStructureOwner(battle, 3);
    expect([...battle.seen]).toEqual([0, 0, 1]);
  });

  it("records the owner when a structure spawns, not a unit", () => {
    const world = newWorld();
    spawn(world, EntityKind.unit, 1);
    expect([...world.battle.seen]).toEqual([0, 0, 0]);
    spawn(world, EntityKind.structure, 1);
    expect([...world.battle.seen]).toEqual([0, 1, 0]);
  });

  it("is created with one slot per player in a new world", () => {
    expect(newWorld().battle.seen).toHaveLength(3);
    expect(newWorld().battle.outcome).toBe(Outcome.Running);
  });
});
