// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { EntityKind } from "../../src/sim/defs";
import { IDLE_HARVESTER_KEY } from "../../src/ui/bindings";
import { press, typeKey } from "../ui/support/pointerFixture";
import {
  battle,
  deliverMore,
  harness,
  HARVESTER,
  OWN,
  startBattleFixture,
} from "./support/battleFixture";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

startBattleFixture();

const HARVESTER_ID = 31;
const SECOND_ID = 32;
const panel = (): string => battle.root.querySelector(".ui-selection")?.textContent ?? "";

function cameraTarget(): [number, number] {
  const camera = harness.engine.scenes[0].activeCamera as unknown as {
    target: { x: number; z: number };
  };
  return [camera.target.x, camera.target.z];
}

const harvesterRow = (id: number, x: number, y: number): Row => ({
  id,
  x,
  y,
  owner: OWN,
  def: HARVESTER,
  kind: EntityKind.unit,
});

describe("the idle harvester key in the battle", () => {
  it("selects the idle harvester, shows it in the panel and centres the camera on it", () => {
    deliverMore([harvesterRow(HARVESTER_ID, 30.5, 20.5)]);
    press(IDLE_HARVESTER_KEY);
    expect(panel()).toContain("Glint Harvester");
    expect(cameraTarget()).toEqual([30.5, 20.5]);
  });

  it("moves to the next idle harvester on the second press", () => {
    deliverMore([harvesterRow(HARVESTER_ID, 30.5, 20.5), harvesterRow(SECOND_ID, 40.5, 25.5)]);
    press(IDLE_HARVESTER_KEY);
    press(IDLE_HARVESTER_KEY);
    expect(cameraTarget()).toEqual([40.5, 25.5]);
  });

  it("does nothing while every harvester is working", () => {
    const base = snapshotOfRows(2, [{ ...harvesterRow(HARVESTER_ID, 30.5, 20.5), order: 1 }]);
    battle.transport.deliver(base);
    const before = cameraTarget();
    press(IDLE_HARVESTER_KEY);
    expect(cameraTarget()).toEqual(before);
    expect(panel()).not.toContain("Glint Harvester");
  });

  it("does nothing while the help overlay is open", () => {
    deliverMore([harvesterRow(HARVESTER_ID, 30.5, 20.5)]);
    const before = cameraTarget();
    typeKey("?");
    press(IDLE_HARVESTER_KEY);
    expect(cameraTarget()).toEqual(before);
    expect(panel()).not.toContain("Glint Harvester");
  });

  it("stops listening when the battle ends", () => {
    deliverMore([harvesterRow(HARVESTER_ID, 30.5, 20.5)]);
    const camera = harness.engine.scenes[0].activeCamera as unknown as { target: { x: number } };
    const before = camera.target.x;
    battle.host.end();
    press(IDLE_HARVESTER_KEY);
    expect(camera.target.x).toBe(before);
  });
});
