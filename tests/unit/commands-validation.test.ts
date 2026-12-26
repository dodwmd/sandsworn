import { describe, expect, it } from "vitest";
import type { Command } from "../../src/sim/commands";
import { validateCommand } from "../../src/sim/validation";
import { spawnEntity } from "../../src/sim/world";
import { makeSim, rejections } from "./sim-fixture";

describe("untrusted payloads", () => {
  const prototypeKeys = ["toString", "constructor", "hasOwnProperty", "__proto__", "valueOf"];

  it("rejects unknown command types without throwing", () => {
    const { sim } = makeSim();
    for (const bad of [{ type: "fly" }, ...prototypeKeys.map((type) => ({ type }))]) {
      expect(rejections(sim, bad, 0)).toEqual(["unknownCommand"]);
    }
  });

  it("rejects non-object commands and non-string types", () => {
    const { sim, mine } = makeSim();
    for (const bad of [
      null,
      undefined,
      5,
      "stop",
      {},
      { type: 3 },
      { type: ["stop"], unitIds: [mine] },
    ]) {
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

describe("uncopyable payloads", () => {
  it("rejects commands holding functions or symbols as malformed", () => {
    const { sim, mine } = makeSim();
    const bad = [
      { type: "move", unitIds: [mine], x: () => 1, y: 1 },
      { type: "stop", unitIds: [Symbol("id")] },
      { type: "stop", unitIds: [() => mine] },
    ];
    for (const command of bad) expect(rejections(sim, command, 0)).toEqual(["malformedCommand"]);
  });

  it("rejects commands with throwing getters as malformed", () => {
    const { sim } = makeSim();
    const hostile = {
      type: "stop",
      get unitIds(): number[] {
        throw new Error("boom");
      },
    };
    expect(rejections(sim, hostile, 0)).toEqual(["malformedCommand"]);
  });

  it("rejects proxies whose traps throw as malformed", () => {
    const { sim, mine } = makeSim();
    const trap = {
      get(): never {
        throw new Error("boom");
      },
    };
    const proxy = new Proxy({ type: "stop", unitIds: [mine] }, trap);
    expect(rejections(sim, proxy, 0)).toEqual(["malformedCommand"]);
  });

  it("keeps applying later commands after a malformed one", () => {
    const { sim, mine } = makeSim();
    sim.submit({ type: "stop", unitIds: [Symbol("id")] } as unknown as Command, 0);
    sim.submit({ type: "stop", unitIds: [mine] }, 0);
    expect(sim.step()).toEqual([
      { type: "commandRejected", reason: "malformedCommand", player: 0 },
    ]);
    expect(sim.log).toHaveLength(1);
  });
});

describe("replay log content", () => {
  it("logs only known fields, as plain JSON data", () => {
    const { sim, mine } = makeSim();
    const cyclic: Record<string, unknown> = { type: "move", unitIds: [mine], x: 1, y: 2 };
    cyclic.self = cyclic;
    cyclic.when = new Date(0);
    sim.submit(cyclic as unknown as Command, 0);
    sim.step();
    expect(sim.log[0].command).toEqual({ type: "move", unitIds: [mine], x: 1, y: 2 });
    expect(JSON.parse(JSON.stringify(sim.log))).toEqual(sim.log);
  });

  it("reads each schema field exactly once", () => {
    const { sim, mine } = makeSim();
    const reads: Record<string, number> = {};
    const counted = (name: string, value: unknown): PropertyDescriptor => ({
      enumerable: true,
      get: () => {
        reads[name] = (reads[name] ?? 0) + 1;
        return value;
      },
    });
    const command = Object.defineProperties(
      {},
      {
        type: counted("type", "move"),
        unitIds: counted("unitIds", [mine]),
        x: counted("x", 1),
        y: counted("y", 2),
      },
    );
    sim.submit(command as Command, 0);
    sim.step();
    expect(reads).toEqual({ type: 1, unitIds: 1, x: 1, y: 1 });
  });

  it("rejects fields inherited from the prototype", () => {
    const { sim, mine } = makeSim();
    const inherited = Object.assign(Object.create({ unitIds: [mine] }) as object, { type: "stop" });
    expect(rejections(sim, inherited, 0)).toEqual(["malformedCommand"]);
    const inheritedType = Object.create({ type: "stop", unitIds: [mine] }) as object;
    expect(rejections(sim, inheritedType, 0)).toEqual(["unknownCommand"]);
  });

  it("logs unit lists as plain arrays without extra properties", () => {
    const { sim, mine } = makeSim();
    const ids = Object.assign([mine], { extra: 5n });
    sim.submit({ type: "stop", unitIds: ids }, 0);
    sim.step();
    const logged = sim.log[0].command as { unitIds: number[] };
    expect(Object.keys(logged.unitIds)).toEqual(["0"]);
    expect(structuredClone(sim.log)).toEqual(sim.log);
    expect(JSON.parse(JSON.stringify(sim.log))).toEqual(sim.log);
  });

  it("rejects known fields that carry non-plain values", () => {
    const { sim, mine } = makeSim();
    const dated = { type: "move", unitIds: [mine], x: new Date(0), y: 2 };
    expect(rejections(sim, dated, 0)).toEqual(["invalidTile"]);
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
      { type: "placeStructure", player: 0, structureId: "refinery", x, y },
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
    const asZero: Command = {
      type: "queueUnit",
      player: 0,
      producerId: theirs,
      unitId: "infantry",
    };
    const asOne: Command = { type: "queueUnit", player: 1, producerId: mine, unitId: "infantry" };
    expect(rejections(sim, asZero, 1)).toEqual(["wrongOwner"]);
    expect(rejections(sim, asOne, 0)).toEqual(["wrongOwner"]);
  });

  it("rejects a lifter picking itself up", () => {
    const { sim, mine } = makeSim();
    const cmd: Command = { type: "liftPickup", lifterId: mine, targetId: mine };
    expect(rejections(sim, cmd, 0)).toEqual(["invalidTarget"]);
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

  it("validates an unknown type directly as unknownCommand", () => {
    const { sim } = makeSim();
    expect(validateCommand(sim.world, { type: "bogus" }, 0)).toEqual({ reason: "unknownCommand" });
  });

  it("rejects a command with a missing field as malformed", () => {
    const { sim } = makeSim();
    expect(rejections(sim, { type: "stop" }, 0)).toEqual(["malformedCommand"]);
  });
});
