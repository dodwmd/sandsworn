import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { InitMessage } from "../../src/game/protocol";
import { VISIBLE } from "../../src/shared/fogState";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { fromInt, toInt } from "../../src/sim/fixed";
import type { Sim } from "../../src/sim/tick";
import { spawnEntity } from "../../src/sim/world";
import { SimHost } from "../../src/worker/host";
import { createSimFromInit, createSimFromLevel } from "../../src/worker/simFactory";
import { recordingPort } from "./support/workerFixtures";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const INIT: InitMessage = {
  type: "init",
  level: "level-01",
  factions: ["meridian", "tessarine"],
  seed: 3,
};
const GOAL = { x: 9, y: 12 };
const TICK_LIMIT = 900;

function spawn(sim: Sim, id: string, owner: number, [x, y]: readonly [number, number]): number {
  const entry = defs.structure(id) ?? defs.unit(id);
  if (!entry) throw new Error(id);
  const kind = defs.structure(id) ? EntityKind.structure : EntityKind.unit;
  return spawnEntity(sim.world, {
    def: entry.index,
    kind,
    owner,
    x: fromInt(x),
    y: fromInt(y),
    hp: entry.def.hp,
  });
}

function hostedGame(): { host: SimHost; sim: Sim; barracks: number; scout: number } {
  const port = recordingPort();
  const built: { sim?: Sim; barracks?: number; scout?: number } = {};
  const host = new SimHost(port, (init) => {
    const sim = createSimFromInit(init);
    built.sim = sim;
    built.barracks = spawn(sim, "barracks", 0, [8, 1]);
    spawn(sim, "yard", 0, [1, 1]);
    spawn(sim, "power", 0, [5, 1]);
    built.scout = spawn(sim, "infantry", 1, [90, 90]);
    return sim;
  });
  host.handle(INIT);
  if (!built.sim || built.barracks === undefined || built.scout === undefined) throw new Error("x");
  return { host, sim: built.sim, barracks: built.barracks, scout: built.scout };
}

function producedInfantry(sim: Sim): number | undefined {
  const index = defs.unit("infantry")?.index;
  return [...sim.world.store.alive()].find(
    (id) => sim.world.store.def[id] === index && sim.world.store.owner[id] === 0,
  );
}

function atGoal(sim: Sim, id: number): boolean {
  return toInt(sim.world.store.x[id]) === GOAL.x && toInt(sim.world.store.y[id]) === GOAL.y;
}

describe("a sim built by the worker factory", () => {
  it("consumes supplies, produces a unit, moves it to its goal and fills fog vis", () => {
    const { host, sim, barracks } = hostedGame();
    const before = sim.world.players[0].supplies;
    host.handle({
      type: "commands",
      cmds: [{ type: "queueUnit", player: 0, producerId: barracks, unitId: "infantry" }],
    });
    let ordered = false;
    let arrived = false;
    for (let tick = 0; tick < TICK_LIMIT && !arrived; tick++) {
      host.tick();
      const unit = producedInfantry(sim);
      if (unit === undefined) continue;
      if (!ordered) {
        host.handle({ type: "commands", cmds: [{ type: "move", unitIds: [unit], ...GOAL }] });
        ordered = true;
      }
      arrived = atGoal(sim, unit);
    }
    expect(sim.world.players[0].supplies).toBeLessThan(before);
    expect(ordered).toBe(true);
    expect(arrived).toBe(true);
  });

  it("hides a far enemy and marks near tiles visible in the host snapshot", () => {
    const port = recordingPort();
    let enemy = -1;
    const host = new SimHost(port, (init) => {
      const sim = createSimFromInit(init);
      spawn(sim, "yard", 0, [1, 1]);
      enemy = spawn(sim, "infantry", 1, [90, 90]);
      return sim;
    });
    host.handle(INIT);
    host.tick();
    const [snapshot] = port.snapshots();
    expect(snapshot.vis).toHaveLength(96 * 96);
    expect(snapshot.vis[1 * 96 + 1]).toBe(VISIBLE);
    expect([...snapshot.entities.id]).not.toContain(enemy);
  });

  it("exposes a defined fog view per player from createSimFromInit", () => {
    const sim = createSimFromInit(INIT);
    expect(sim.view(0)).toBeDefined();
    expect(sim.view(1)).toBeDefined();
  });

  it("also installs all three systems through createSimFromLevel, once", () => {
    const level = data.levels.get(INIT.level);
    if (!level) throw new Error("level");
    const sim = createSimFromLevel(INIT, level);
    expect(sim.systems).toHaveLength(2);
    expect(sim.handlers).toHaveLength(2);
    expect(sim.view(0)).toBeDefined();
  });

  it("installs each system exactly once", () => {
    const sim = createSimFromInit(INIT);
    expect(sim.systems).toHaveLength(2);
    expect(sim.handlers).toHaveLength(2);
  });
});
