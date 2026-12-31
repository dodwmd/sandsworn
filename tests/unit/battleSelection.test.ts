// @vitest-environment happy-dom
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { describe, expect, it, vi } from "vitest";
import { levelTerrain } from "../../src/game/levelTerrain";
import { Order } from "../../src/sim/orderState";
import { GLINT_CODE } from "../../src/shared/terrainCodes";
import { mouse, press } from "../ui/support/pointerFixture";
import { snapshotOfRows } from "./support/snapshotFixtures";
import {
  battle,
  commandsPosted,
  data,
  deliverMore,
  FAR_TANK,
  HARVESTER,
  harness,
  OWN,
  OWN_TANK,
  pixelOf,
  REFINERY,
  rightClickAt,
  startBattleFixture,
  structureRow,
  unitRow,
} from "./support/battleFixture";

startBattleFixture();

function glintCell(): { x: number; y: number } {
  const level = data.levels.get("level-01");
  if (!level) throw new Error("no level-01");
  const { terrain, width } = levelTerrain(level);
  const index = terrain.findIndex((code) => code === GLINT_CODE);
  return { x: index % width, y: Math.floor(index / width) };
}

interface Modifiers {
  shiftKey?: boolean;
  ctrlKey?: boolean;
}

function clickUnit(x: number, z: number, modifiers: Modifiers = {}): void {
  const at = pixelOf(x, z);
  mouse(battle.canvas, "mousedown", at);
  mouse(window, "mouseup", at, modifiers);
}

function boxSelect(from: [number, number], to: [number, number]): void {
  mouse(battle.canvas, "mousedown", pixelOf(...from));
  mouse(window, "mouseup", pixelOf(...to));
}

function ringInstances(): number {
  const rings = harness.engine.scenes[0].getMeshByName("selection-rings") as Mesh | null;
  return rings?.thinInstanceCount ?? 0;
}

const panel = (): HTMLElement | null => battle.root.querySelector(".ui-selection");
const marker = (): Mesh | null =>
  harness.engine.scenes[0].getMeshByName("destination-marker") as Mesh | null;

describe("selecting units", () => {
  it("shift adds a unit to the selection and an unmodified click replaces it", () => {
    clickUnit(48.5, 48.5);
    clickUnit(52.5, 44.5, { shiftKey: true });
    rightClickAt(40.5, 40.5);
    expect(commandsPosted()[0]).toEqual({
      type: "commands",
      cmds: [{ type: "move", unitIds: [OWN_TANK, FAR_TANK], x: 40, y: 40 }],
    });
    clickUnit(52.5, 44.5);
    rightClickAt(41.5, 41.5);
    expect(commandsPosted()[1]).toEqual({
      type: "commands",
      cmds: [{ type: "move", unitIds: [FAR_TANK], x: 41, y: 41 }],
    });
  });

  it("ctrl toggles a unit out of the selection", () => {
    clickUnit(48.5, 48.5);
    clickUnit(52.5, 44.5, { shiftKey: true });
    clickUnit(48.5, 48.5, { ctrlKey: true });
    rightClickAt(40.5, 40.5);
    expect(commandsPosted()[0]).toEqual({
      type: "commands",
      cmds: [{ type: "move", unitIds: [FAR_TANK], x: 40, y: 40 }],
    });
  });

  it("a right click on glint sends harvest for the selected harvesters", () => {
    deliverMore([{ ...unitRow(14, OWN, 50.5, 55.5), def: HARVESTER }]);
    boxSelect([49, 54], [52, 57]);
    const cell = glintCell();
    rightClickAt(cell.x + 0.5, cell.y + 0.5);
    expect(commandsPosted()[0]).toEqual({
      type: "commands",
      cmds: [{ type: "harvest", unitIds: [14], x: cell.x, y: cell.y }],
    });
  });

  it("a right click on the own refinery unloads the harvesters", () => {
    deliverMore([
      { ...unitRow(14, OWN, 50.5, 55.5), def: HARVESTER },
      { ...structureRow(33, OWN, 40, 40), def: REFINERY },
    ]);
    boxSelect([49, 54], [52, 57]);
    rightClickAt(41.5, 41.5);
    expect(commandsPosted()[0]).toEqual({
      type: "commands",
      cmds: [{ type: "returnCargo", unitIds: [14] }],
    });
  });

  it("X stops a selected harvester", () => {
    deliverMore([{ ...unitRow(14, OWN, 50.5, 55.5), def: HARVESTER }]);
    boxSelect([49, 54], [52, 57]);
    press("KeyX");
    expect(commandsPosted()[0]).toEqual({
      type: "commands",
      cmds: [{ type: "stop", unitIds: [14] }],
    });
  });

  it("draws one ring per selected unit and updates the panel count", () => {
    expect(ringInstances()).toBe(0);
    expect(panel()?.hidden).toBe(true);
    boxSelect([46, 42], [55, 51]);
    harness.frame();
    expect(ringInstances()).toBe(2);
    expect(panel()?.textContent).toBe("2 units selected");
  });

  it("names the single selected unit with its health and order", () => {
    clickUnit(48.5, 48.5);
    harness.frame();
    expect(ringInstances()).toBe(1);
    expect(panel()?.textContent).toContain("Medium Tank");
    expect(panel()?.textContent).toContain("Order: Idle");
  });

  it("keeps the panel's order current as new snapshots arrive", () => {
    clickUnit(48.5, 48.5);
    battle.transport.deliver(
      snapshotOfRows(2, [{ ...unitRow(OWN_TANK, OWN, 48.5, 48.5), order: Order.Move }]),
    );
    expect(panel()?.textContent).toContain("Order: Moving");
  });

  it("does not select a new unit that reuses the id of a dead selected one", () => {
    clickUnit(48.5, 48.5);
    battle.transport.deliver(snapshotOfRows(2, [unitRow(FAR_TANK, OWN, 52.5, 44.5)]));
    harness.frame();
    battle.transport.deliver(
      snapshotOfRows(3, [unitRow(OWN_TANK, OWN, 40.5, 40.5), unitRow(FAR_TANK, OWN, 52.5, 44.5)]),
    );
    harness.frame();
    expect(ringInstances()).toBe(0);
    expect(panel()?.hidden).toBe(true);
  });

  it("drops the ring and panel when the selected unit leaves the snapshot", () => {
    clickUnit(48.5, 48.5);
    battle.transport.deliver(snapshotOfRows(2, [unitRow(FAR_TANK, OWN, 52.5, 44.5)]));
    harness.frame();
    expect(ringInstances()).toBe(0);
    expect(panel()?.hidden).toBe(true);
  });

  it("flashes a destination marker where a move is ordered", () => {
    clickUnit(48.5, 48.5);
    expect(marker()?.isVisible).toBe(false);
    rightClickAt(44.5, 44.5);
    expect(marker()?.isVisible).toBe(true);
    expect(Array.from(marker()?.thinInstanceGetWorldMatrices()[0].m.slice(12, 15) ?? [])).toEqual([
      44.5, 0, 44.5,
    ]);
  });

  it("fades the destination marker away as frames pass", () => {
    let clock = 1_000_000;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    harness.frame();
    clickUnit(48.5, 48.5);
    rightClickAt(44.5, 44.5);
    for (let frame = 0; frame < 6; frame++) {
      clock += 100;
      harness.frame();
    }
    expect(marker()?.isVisible).toBe(true);
    for (let frame = 0; frame < 6; frame++) {
      clock += 100;
      harness.frame();
    }
    expect(marker()?.isVisible).toBe(false);
    vi.restoreAllMocks();
  });

  it("right-clicking an own unit with a harvester selected does not unload it", () => {
    deliverMore([
      { ...unitRow(14, OWN, 50.5, 55.5), def: HARVESTER },
      unitRow(15, OWN, 55.5, 55.5),
    ]);
    boxSelect([49, 54], [52, 57]);
    rightClickAt(55.5, 55.5);
    expect(commandsPosted()[0]).toEqual({
      type: "commands",
      cmds: [{ type: "move", unitIds: [14], x: 55, y: 55 }],
    });
  });

  it("shows no marker when an attack is ordered", () => {
    clickUnit(48.5, 48.5);
    rightClickAt(44.5, 52.5);
    expect(marker()?.isVisible).toBe(false);
  });
});
