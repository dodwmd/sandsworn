import { describe, expect, it } from "vitest";
import { Sim } from "../../src/sim/tick";
import type { Command } from "../../src/sim/commands";
import { createWorld, spawnEntity, type Player } from "../../src/sim/world";

const players: Player[] = [
  { id: 0, factionId: "a", supplies: 100, powerProduced: 10, powerUsed: 4, isAI: false },
  { id: 1, factionId: "b", supplies: 50, powerProduced: 0, powerUsed: 0, isAI: true },
];

function makeSim(): { sim: Sim; mine: number; mine2: number; theirs: number } {
  const sim = new Sim(createWorld({ width: 8, height: 8, seed: 7, players }));
  const spawn = (owner: number, x: number): number =>
    spawnEntity(sim.world, { def: 3, kind: 1, owner, x, y: 5, hp: 90 });
  return { sim, mine: spawn(0, 11), mine2: spawn(0, 12), theirs: spawn(1, 13) };
}

function rejections(sim: Sim, command: unknown, player: number): string[] {
  sim.submit(command as Command, player);
  const events = sim.step();
  expect(sim.log).toHaveLength(0);
  return events.flatMap((e) => (e.type === "commandRejected" ? [e.reason] : []));
}

describe("command application", () => {
  it("applies commands at the start of a tick in submission order", () => {
    const { sim, mine, mine2 } = makeSim();
    let loggedWhenSystemRan = -1;
    sim.systems.push(() => (loggedWhenSystemRan = sim.log.length));
    sim.submit({ type: "move", unitIds: [mine], x: 3, y: 4 }, 0);
    sim.submit({ type: "stop", unitIds: [mine2] }, 0);
    sim.submit({ type: "holdPosition", unitIds: [mine] }, 0);
    sim.step();
    expect(sim.log.map((entry) => entry.command.type)).toEqual(["move", "stop", "holdPosition"]);
    expect(loggedWhenSystemRan).toBe(3);
  });

  it("stamps applied commands with the tick they were applied on", () => {
    const { sim, mine } = makeSim();
    sim.submit({ type: "stop", unitIds: [mine] }, 0);
    sim.step();
    sim.step();
    sim.submit({ type: "holdPosition", unitIds: [mine] }, 0);
    sim.step();
    expect(sim.log.map((entry) => entry.tick)).toEqual([0, 2]);
    expect(sim.log[1]).toEqual({
      tick: 2,
      player: 0,
      command: { type: "holdPosition", unitIds: [mine] },
    });
  });

  it("empties the queue after a step", () => {
    const { sim, mine } = makeSim();
    sim.submit({ type: "stop", unitIds: [mine] }, 0);
    sim.step();
    sim.step();
    expect(sim.log).toHaveLength(1);
  });

  it("returns a copy of the log", () => {
    const { sim, mine } = makeSim();
    sim.submit({ type: "stop", unitIds: [mine] }, 0);
    sim.step();
    sim.log.pop();
    expect(sim.log).toHaveLength(1);
  });
});

describe("command rejection", () => {
  it("rejects unknown units", () => {
    const { sim } = makeSim();
    expect(rejections(sim, { type: "stop", unitIds: [999] }, 0)).toEqual(["unknownUnit"]);
  });

  it("rejects dead units", () => {
    const { sim, mine } = makeSim();
    sim.world.store.free(mine);
    expect(rejections(sim, { type: "stop", unitIds: [mine] }, 0)).toEqual(["unknownUnit"]);
  });

  it("rejects units owned by another player", () => {
    const { sim, theirs } = makeSim();
    const move: Command = { type: "move", unitIds: [theirs], x: 1, y: 2 };
    expect(rejections(sim, move, 0)).toEqual(["wrongOwner"]);
  });

  it("rejects the whole command when any unit is not owned", () => {
    const { sim, mine, theirs } = makeSim();
    expect(rejections(sim, { type: "stop", unitIds: [mine, theirs] }, 0)).toEqual(["wrongOwner"]);
  });

  it("rejects attacks on own or unknown targets", () => {
    const { sim, mine, mine2 } = makeSim();
    const own: Command = { type: "attack", unitIds: [mine], targetId: mine2 };
    const unknown: Command = { type: "attack", unitIds: [mine], targetId: 999 };
    expect(rejections(sim, own, 0)).toEqual(["invalidTarget"]);
    expect(rejections(sim, unknown, 0)).toEqual(["invalidTarget"]);
  });

  it("rejects attacks on dead targets even when their owner field is stale", () => {
    const { sim, mine, theirs } = makeSim();
    sim.world.store.free(mine);
    const cmd: Command = { type: "attack", unitIds: [theirs], targetId: mine };
    expect(rejections(sim, cmd, 1)).toEqual(["invalidTarget"]);
  });

  it("rejects attacks ordered with foreign units", () => {
    const { sim, mine, theirs } = makeSim();
    const cmd: Command = { type: "attack", unitIds: [theirs], targetId: mine };
    expect(rejections(sim, cmd, 0)).toEqual(["wrongOwner"]);
  });

  it("rejects unit-list commands with foreign units", () => {
    const { sim, theirs } = makeSim();
    const foreign: Command[] = [
      { type: "attackMove", unitIds: [theirs], x: 1, y: 2 },
      { type: "holdPosition", unitIds: [theirs] },
      { type: "harvest", unitIds: [theirs], x: 1, y: 2 },
    ];
    for (const command of foreign) expect(rejections(sim, command, 0)).toEqual(["wrongOwner"]);
  });

  it("rejects player commands issued for another player on every variant", () => {
    const { sim } = makeSim();
    const foreign: Command[] = [
      { type: "placeStructure", player: 1, structureId: 4, x: 1, y: 2 },
      { type: "placeSlab", player: 1, x: 1, y: 2 },
      { type: "cancelQueue", player: 1, itemId: 6 },
    ];
    for (const command of foreign) expect(rejections(sim, command, 0)).toEqual(["wrongOwner"]);
  });

  it("accepts attacks on enemies", () => {
    const { sim, mine, theirs } = makeSim();
    sim.submit({ type: "attack", unitIds: [mine], targetId: theirs }, 0);
    expect(sim.step()).toEqual([]);
    expect(sim.log).toHaveLength(1);
  });

  it("rejects player commands issued for another player", () => {
    const { sim } = makeSim();
    const cmd: Command = { type: "queueStructure", player: 1, structureId: 4 };
    expect(rejections(sim, cmd, 0)).toEqual(["wrongOwner"]);
  });

  it("accepts player commands for the issuer", () => {
    const { sim } = makeSim();
    sim.submit({ type: "placeSlab", player: 1, x: 2, y: 3 }, 1);
    expect(sim.step()).toEqual([]);
    expect(sim.log).toHaveLength(1);
  });

  it("rejects commands from unknown players", () => {
    const { sim } = makeSim();
    const cmd: Command = { type: "placeSlab", player: 5, x: 2, y: 3 };
    expect(rejections(sim, cmd, 5)).toEqual(["wrongOwner"]);
  });

  it("checks ownership of single-entity commands", () => {
    const { sim, mine, theirs } = makeSim();
    const foreign: Command[] = [
      { type: "setRally", producerId: theirs, x: 1, y: 1 },
      { type: "sell", structureId: theirs },
      { type: "queueUnit", player: 0, producerId: theirs, unitId: 2 },
      { type: "liftDrop", lifterId: theirs, x: 1, y: 1 },
      { type: "liftPickup", lifterId: theirs, targetId: mine },
    ];
    for (const command of foreign) expect(rejections(sim, command, 0)).toEqual(["wrongOwner"]);
    expect(rejections(sim, { type: "sell", structureId: 999 }, 0)).toEqual(["unknownUnit"]);
  });

  it("rejects lift pickups of unknown targets", () => {
    const { sim, mine } = makeSim();
    const cmd: Command = { type: "liftPickup", lifterId: mine, targetId: 999 };
    expect(rejections(sim, cmd, 0)).toEqual(["unknownUnit"]);
  });

  it("accepts every contract command from the owner", () => {
    const { sim, mine, mine2 } = makeSim();
    const commands: Command[] = [
      { type: "move", unitIds: [mine], x: 1, y: 2 },
      { type: "attackMove", unitIds: [mine], x: 1, y: 2 },
      { type: "harvest", unitIds: [mine], x: 1, y: 2 },
      { type: "queueStructure", player: 0, structureId: 4 },
      { type: "placeStructure", player: 0, structureId: 4, x: 1, y: 2 },
      { type: "placeSlab", player: 0, x: 1, y: 2 },
      { type: "cancelQueue", player: 0, itemId: 6 },
      { type: "liftPickup", lifterId: mine, targetId: mine2 },
      { type: "liftDrop", lifterId: mine, x: 1, y: 2 },
      { type: "setRally", producerId: mine, x: 1, y: 2 },
      { type: "sell", structureId: mine },
      { type: "queueUnit", player: 0, producerId: mine, unitId: 2 },
    ];
    for (const command of commands) sim.submit(command, 0);
    expect(sim.step()).toEqual([]);
    expect(sim.log.map((entry) => entry.command)).toEqual(commands);
  });

  it("emits rejections in submission order alongside world events", () => {
    const { sim, mine } = makeSim();
    sim.world.events.push({ type: "victory", player: 0 });
    sim.submit({ type: "stop", unitIds: [998] }, 0);
    sim.submit({ type: "stop", unitIds: [mine] }, 0);
    sim.submit({ type: "sell", structureId: mine + 100 }, 0);
    expect(sim.step()).toEqual([
      { type: "victory", player: 0 },
      { type: "commandRejected", reason: "unknownUnit", player: 0 },
      { type: "commandRejected", reason: "unknownUnit", player: 0 },
    ]);
    expect(sim.step()).toEqual([]);
  });
});
