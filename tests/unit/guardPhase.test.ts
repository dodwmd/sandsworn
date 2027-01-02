import { describe, expect, it } from "vitest";
import { GUARD_ORDER, Sim, type CommandHandler } from "../../src/sim/tick";
import { createWorld, spawnEntity, type SimEvent } from "../../src/sim/world";

const players = [
  { id: 0, factionId: "a", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
];

function newSim(): { sim: Sim; unit: number } {
  const sim = new Sim(createWorld({ width: 8, height: 8, seed: 1, players }));
  const unit = spawnEntity(sim.world, { def: 0, kind: 1, owner: 0, x: 0, y: 0, hp: 5 });
  return { sim, unit };
}

function reasons(events: SimEvent[]): string[] {
  return events.flatMap((event) => (event.type === "commandRejected" ? [event.reason] : []));
}

describe("the guard phase", () => {
  it("declares validation's successors in the order courier, then queue", () => {
    expect(GUARD_ORDER).toEqual(["courier", "queue"]);
  });

  it("runs the guards in the declared order whatever order they were set in", () => {
    const { sim, unit } = newSim();
    const seen: string[] = [];
    const record =
      (name: string): CommandHandler =>
      () => {
        seen.push(name);
        return null;
      };
    sim.setGuard("queue", record("queue"));
    sim.setGuard("courier", record("courier"));
    sim.handlers.push(record("handler"));
    sim.submit({ type: "stop", unitIds: [unit] }, 0);
    sim.step();
    expect(seen).toEqual(["courier", "queue", "handler"]);
  });

  it("stops at the first refusing guard and never runs the handlers", () => {
    const { sim, unit } = newSim();
    const seen: string[] = [];
    sim.setGuard("courier", () => "courierDuty");
    sim.setGuard("queue", () => {
      seen.push("queue");
      return "cannotQueue";
    });
    sim.handlers.push(() => {
      seen.push("handler");
      return null;
    });
    sim.submit({ type: "stop", unitIds: [unit] }, 0);
    expect(reasons(sim.step())).toEqual(["courierDuty"]);
    expect(seen).toEqual([]);
    expect(sim.log).toEqual([]);
  });

  it("lets a guard filter the command for the guards after it", () => {
    const { sim, unit } = newSim();
    let queueSaw: number[] = [];
    sim.setGuard("courier", (_world, _player, command) => {
      if (command.type === "stop") Reflect.set(command, "unitIds", [unit]);
      return null;
    });
    sim.setGuard("queue", (_world, _player, command) => {
      if (command.type === "stop") queueSaw = command.unitIds;
      return null;
    });
    sim.submit({ type: "stop", unitIds: [unit, unit] }, 0);
    sim.step();
    expect(queueSaw).toEqual([unit]);
  });
});
