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

describe("untrusted payloads", () => {
  const prototypeKeys = ["toString", "constructor", "hasOwnProperty", "__proto__", "valueOf"];

  it("rejects unknown command types without throwing", () => {
    const { sim } = makeSim();
    for (const bad of [{ type: "fly" }, ...prototypeKeys.map((type) => ({ type }))]) {
      expect(rejections(sim, bad, 0)).toEqual(["unknownCommand"]);
    }
  });

  it("rejects non-object commands and non-string types", () => {
    const { sim } = makeSim();
    for (const bad of [null, undefined, 5, "stop", {}, { type: 3 }]) {
      expect(rejections(sim, bad, 0)).toEqual(["unknownCommand"]);
    }
  });

  it("rejects malformed unit lists", () => {
    const { sim, mine } = makeSim();
    const malformed = [
      { type: "stop" },
      { type: "stop", unitIds: mine },
      { type: "stop", unitIds: [] },
      { type: "move", unitIds: [], x: 1, y: 1 },
    ];
    for (const bad of malformed) expect(rejections(sim, bad, 0)).toEqual(["malformedCommand"]);
  });

  it("rejects non-integer entity ids", () => {
    const { sim, mine } = makeSim();
    const ids = [String(mine), mine + 0.5, Number.NaN, -1];
    for (const id of ids) {
      const reasons = rejections(sim, { type: "stop", unitIds: [id] }, 0);
      expect(reasons).toEqual(["unknownUnit"]);
    }
    expect(rejections(sim, { type: "sell", structureId: String(mine) }, 0)).toEqual([
      "unknownUnit",
    ]);
  });

  it("rejects attack targets that are not integer ids", () => {
    const { sim, mine, theirs } = makeSim();
    const bad = { type: "attack", unitIds: [mine], targetId: String(theirs) };
    expect(rejections(sim, bad, 0)).toEqual(["invalidTarget"]);
  });

  it("still applies and logs valid commands in the same tick as bad ones", () => {
    const { sim, mine } = makeSim();
    sim.submit({ type: "fly" } as unknown as Command, 0);
    sim.submit({ type: "stop", unitIds: [mine] }, 0);
    sim.submit({ type: "toString" } as unknown as Command, 0);
    sim.submit({ type: "stop" } as unknown as Command, 0);
    expect(sim.step().map((e) => e.type)).toEqual([
      "commandRejected",
      "commandRejected",
      "commandRejected",
    ]);
    expect(sim.log).toHaveLength(1);
    expect(sim.log[0].command).toEqual({ type: "stop", unitIds: [mine] });
  });
});

describe("tile validation", () => {
  const badTiles: [number, number][] = [
    [Number.NaN, 1],
    [1, Number.NaN],
    [1.5, 1],
    [1, 2.5],
    [-1, 0],
    [0, -1],
    [8, 0],
    [0, 8],
    [Number.POSITIVE_INFINITY, 0],
  ];

  function withTile(mine: number, x: number, y: number): Command[] {
    return [
      { type: "move", unitIds: [mine], x, y },
      { type: "attackMove", unitIds: [mine], x, y },
      { type: "harvest", unitIds: [mine], x, y },
      { type: "placeStructure", player: 0, structureId: 4, x, y },
      { type: "placeSlab", player: 0, x, y },
      { type: "liftDrop", lifterId: mine, x, y },
      { type: "setRally", producerId: mine, x, y },
    ];
  }

  it("rejects bad coordinates on every positional command", () => {
    const { sim, mine } = makeSim();
    for (const [x, y] of badTiles) {
      for (const command of withTile(mine, x, y)) {
        expect(rejections(sim, command, 0)).toEqual(["invalidTile"]);
      }
    }
  });

  it("rejects missing coordinates", () => {
    const { sim, mine } = makeSim();
    expect(rejections(sim, { type: "move", unitIds: [mine] }, 0)).toEqual(["invalidTile"]);
  });

  it("accepts the corner tiles of the map", () => {
    const { sim, mine } = makeSim();
    for (const [x, y] of [
      [0, 0],
      [7, 7],
    ]) {
      for (const command of withTile(mine, x, y)) sim.submit(command, 0);
    }
    expect(sim.step()).toEqual([]);
  });
});

describe("ownership from the other side", () => {
  it("rejects player 1 ordering player 0 units", () => {
    const { sim, mine, theirs } = makeSim();
    expect(rejections(sim, { type: "stop", unitIds: [mine] }, 1)).toEqual(["wrongOwner"]);
    expect(rejections(sim, { type: "stop", unitIds: [theirs, mine] }, 1)).toEqual(["wrongOwner"]);
  });

  it("accepts player 1 attacking player 0 targets", () => {
    const { sim, mine, theirs } = makeSim();
    const attackMine: Command = { type: "attack", unitIds: [theirs], targetId: mine };
    sim.submit(attackMine, 1);
    expect(sim.step()).toEqual([]);
    expect(sim.log).toHaveLength(1);
  });

  it("rejects player 1 attacking its own units", () => {
    const { sim, theirs } = makeSim();
    const second = spawnEntity(sim.world, { def: 3, kind: 1, owner: 1, x: 1, y: 1, hp: 9 });
    const own: Command = { type: "attack", unitIds: [theirs], targetId: second };
    expect(rejections(sim, own, 1)).toEqual(["invalidTarget"]);
  });

  it("rejects queueUnit when the command player is not the issuer", () => {
    const { sim, mine, theirs } = makeSim();
    const asZero: Command = { type: "queueUnit", player: 0, producerId: theirs, unitId: 2 };
    const asOne: Command = { type: "queueUnit", player: 1, producerId: mine, unitId: 2 };
    expect(rejections(sim, asZero, 1)).toEqual(["wrongOwner"]);
    expect(rejections(sim, asOne, 0)).toEqual(["wrongOwner"]);
  });

  it("rejects lift pickups of enemy vehicles", () => {
    const { sim, mine, theirs } = makeSim();
    const cmd: Command = { type: "liftPickup", lifterId: mine, targetId: theirs };
    expect(rejections(sim, cmd, 0)).toEqual(["wrongOwner"]);
  });

  it("logs the issuing player", () => {
    const { sim, theirs } = makeSim();
    sim.submit({ type: "stop", unitIds: [theirs] }, 1);
    sim.step();
    expect(sim.log[0].player).toBe(1);
  });

  it("includes the issuer in rejection events", () => {
    const { sim, mine } = makeSim();
    sim.submit({ type: "stop", unitIds: [mine] }, 1);
    expect(sim.step()).toEqual([{ type: "commandRejected", reason: "wrongOwner", player: 1 }]);
  });
});

describe("replay log isolation", () => {
  it("copies the command at submit", () => {
    const { sim, mine, mine2 } = makeSim();
    const command: Command = { type: "stop", unitIds: [mine] };
    sim.submit(command, 0);
    command.unitIds.push(999);
    command.unitIds[0] = mine2;
    sim.step();
    expect(sim.log[0].command).toEqual({ type: "stop", unitIds: [mine] });
  });

  it("does not let returned log entries alter internal state", () => {
    const { sim, mine } = makeSim();
    sim.submit({ type: "stop", unitIds: [mine] }, 0);
    sim.step();
    const entry = sim.log[0];
    entry.tick = 99;
    entry.player = 1;
    (entry.command as { unitIds: number[] }).unitIds.push(7);
    expect(sim.log[0]).toEqual({ tick: 0, player: 0, command: { type: "stop", unitIds: [mine] } });
  });
});
