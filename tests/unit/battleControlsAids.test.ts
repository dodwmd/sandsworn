// @vitest-environment happy-dom
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createBattleHost, type BattleHost } from "../../src/game/battleHost";
import type { ClientMessage } from "../../src/game/protocol";
import { createProjector } from "../../src/render/scenePicking";
import { EntityKind } from "../../src/sim/defs";
import { HUD_COVER_SELECTORS } from "../../src/game/hudCover";
import { LAST_BUILT_KEY } from "../../src/ui/bindings";
import { press, sizedElement } from "../ui/support/pointerFixture";
import { stubCanvasContext } from "./support/controlsHooks";
import { defIndexOf } from "./support/defIndex";
import { engineHarness } from "./support/engineHarness";
import { transportFactory, type FakeWorkerTransport } from "./support/fakeWorkerTransport";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const TANK = defIndexOf(data, "medium-tank");
const HARVESTER = defIndexOf(data, "harvester");
const CANVAS_LEFT = 10;
const CANVAS_TOP = 20;
const OWN = 0;
const ENEMY = 1;

const harness = engineHarness();
let canvas: HTMLCanvasElement;
let host: BattleHost;
let transport: FakeWorkerTransport;

const unit = (id: number, x: number, y: number, def = TANK): Row => ({
  id,
  x,
  y,
  owner: OWN,
  def,
  kind: EntityKind.unit,
});

const START = [unit(1, 48.5, 48.5), unit(2, 50.5, 48.5), unit(3, 48.5, 50.5, HARVESTER)];

function deliver(tick: number, rows: Row[]): void {
  transport.deliver(snapshotOfRows(tick, rows));
  harness.frame();
}

function deliverWithoutFrame(tick: number, rows: Row[], events: object[] = []): void {
  transport.deliver({ ...snapshotOfRows(tick, rows), events: events as never });
}

function pixelOf(x: number, z: number): [number, number] {
  const at = createProjector(harness.engine.scenes[0], harness.engine)({ x, z });
  if (!at) throw new Error("off screen");
  return [at.sx, at.sy];
}

function click(x: number, z: number, detail: number): void {
  const [px, py] = pixelOf(x, z);
  const at = (type: string): MouseEvent =>
    new MouseEvent(type, {
      bubbles: true,
      clientX: px + CANVAS_LEFT,
      clientY: py + CANVAS_TOP,
      detail,
    });
  canvas.dispatchEvent(at("mousedown"));
  window.dispatchEvent(at("mouseup"));
}

function stoppedUnits(): number[][] {
  return transport.posted
    .filter((message: ClientMessage) => message.type === "commands")
    .flatMap((message) => message.cmds)
    .filter((cmd) => cmd.type === "stop")
    .map((cmd) => cmd.unitIds as number[]);
}

beforeEach(() => {
  stubCanvasContext();
  canvas = sizedElement(
    "canvas",
    harness.engine.getRenderWidth(),
    harness.engine.getRenderHeight(),
  );
  const workers = transportFactory();
  host = createBattleHost({
    engine: harness.engine,
    canvas,
    root: document.body,
    data,
    createTransport: workers.create,
    onError: vi.fn(),
    onOutcome: vi.fn(),
  });
  host.start("level-01", "meridian");
  transport = workers.created[0];
  deliver(1, START);
});

afterEach(() => {
  host.end();
  document.body.replaceChildren();
});

describe("selection aids mounted by the host", () => {
  it("double click selects every visible unit of the same type, not other types", () => {
    deliver(2, [...START, unit(4, 52.5, 48.5), { ...unit(5, 52.5, 52.5), owner: ENEMY }]);
    click(48.5, 48.5, 1);
    click(48.5, 48.5, 2);
    press("KeyX");
    expect(stoppedUnits()).toEqual([[1, 2, 4]]);
  });

  it("the last built key selects the newest own unit that appeared after the start", () => {
    deliver(2, [...START, unit(7, 52.5, 48.5)]);
    deliver(3, [...START, unit(7, 52.5, 48.5), unit(9, 54.5, 48.5)]);
    press(LAST_BUILT_KEY);
    press("KeyX");
    expect(stoppedUnits()).toEqual([[9]]);
  });

  it("control groups assign with Ctrl and recall with Shift", () => {
    click(48.5, 48.5, 1);
    press("Digit3", { ctrlKey: true });
    click(48.5, 50.5, 1);
    press("Digit3", { shiftKey: true });
    press("KeyX");
    expect(stoppedUnits()).toEqual([[1]]);
  });

  function assignUnitOne(): void {
    click(48.5, 48.5, 1);
    press("Digit3", { ctrlKey: true });
  }

  function recallAndStop(): void {
    harness.frame();
    click(50.5, 48.5, 1);
    press("Digit3", { shiftKey: true });
    press("KeyX");
  }

  it("a group does not take in an own unit that reuses a dead member's id between two frames", () => {
    assignUnitOne();
    deliverWithoutFrame(2, [START[1], START[2]]);
    deliverWithoutFrame(3, [unit(1, 48.5, 48.5), START[1], START[2]]);
    recallAndStop();
    expect(stoppedUnits()).toEqual([[2]]);
  });

  it("a group does not take in a unit whose death and id reuse arrive in one snapshot", () => {
    assignUnitOne();
    deliverWithoutFrame(2, [...START], [{ type: "unitDied", id: 1, owner: 0, x: 48, y: 48 }]);
    recallAndStop();
    expect(stoppedUnits()).toEqual([[2]]);
  });

  it("a group does not take back an id that an enemy unit now holds", () => {
    assignUnitOne();
    deliverWithoutFrame(2, [{ ...unit(1, 48.5, 48.5), owner: ENEMY }, START[1], START[2]]);
    recallAndStop();
    expect(stoppedUnits()).toEqual([[2]]);
  });

  it("the last built key does not select a new unit that reused a dead newest unit's id", () => {
    deliverWithoutFrame(2, [...START, unit(7, 52.5, 48.5)]);
    deliverWithoutFrame(3, [...START]);
    deliverWithoutFrame(4, [...START, { ...unit(7, 52.5, 48.5), owner: ENEMY }]);
    harness.frame();
    press(LAST_BUILT_KEY);
    press("KeyX");
    expect(stoppedUnits()).toEqual([]);
  });

  it("tapping a group twice centres the camera between its units", () => {
    const camera = harness.engine.scenes[0].activeCamera as unknown as { target: { x: number } };
    click(48.5, 48.5, 1);
    click(48.5, 48.5, 2);
    press("Digit3", { ctrlKey: true });
    camera.target.x = 10;
    press("Digit3", { shiftKey: true });
    press("Digit3", { shiftKey: true });
    harness.frame();
    expect(camera.target.x).toBeGreaterThan(49);
    expect(camera.target.x).toBeLessThan(50.5);
  });

  it("treats the side panel, the minimap, the help toggle and the speed bar as covering the canvas", () => {
    expect(HUD_COVER_SELECTORS).toEqual([
      ".ui-side",
      ".ui-minimap",
      ".ui-help-toggle",
      ".ui-speed",
    ]);
  });

  it.each(HUD_COVER_SELECTORS)("leaves out units under %s", (selector) => {
    deliver(2, [...START, unit(4, 52.5, 48.5)]);
    const [px, py] = pixelOf(52.5, 48.5);
    const covering = document.createElement("div");
    covering.className = selector.slice(1);
    document.body.append(covering);
    covering.getBoundingClientRect = () =>
      ({
        left: px + CANVAS_LEFT - 8,
        right: px + CANVAS_LEFT + 8,
        top: py + CANVAS_TOP - 8,
        bottom: py + CANVAS_TOP + 8,
        width: 16,
        height: 16,
      }) as DOMRect;
    click(48.5, 48.5, 1);
    click(48.5, 48.5, 2);
    press("KeyX");
    expect(stoppedUnits()).toEqual([[1, 2]]);
  });

  it("leaves out units past the right and bottom edges of the canvas", () => {
    deliver(2, [...START, unit(4, 52.5, 48.5), unit(5, 48.5, 52.5)]);
    const right = pixelOf(52.5, 48.5)[0] - 1;
    const bottom = pixelOf(48.5, 52.5)[1] - 1;
    canvas.getBoundingClientRect = () =>
      ({ left: CANVAS_LEFT, top: CANVAS_TOP, width: right, height: bottom }) as DOMRect;
    click(48.5, 48.5, 1);
    click(48.5, 48.5, 2);
    press("KeyX");
    expect(stoppedUnits()).toEqual([[1, 2]]);
  });

  it("recall, double click and the last built key draw rings and fill the selection panel", () => {
    const rings = (): number =>
      (harness.engine.scenes[0].getMeshByName("selection-rings") as Mesh | null)
        ?.thinInstanceCount ?? 0;
    const panel = (): string => document.body.querySelector(".ui-selection")?.textContent ?? "";
    deliver(2, [...START, unit(7, 52.5, 48.5)]);
    click(48.5, 48.5, 1);
    click(48.5, 48.5, 2);
    harness.frame();
    expect(rings()).toBe(3);
    expect(panel()).toBe("3 units selected");
    press("Digit3", { ctrlKey: true });
    click(44.5, 44.5, 1);
    harness.frame();
    expect(rings()).toBe(0);
    press("Digit3", { shiftKey: true });
    harness.frame();
    expect(rings()).toBe(3);
    press(LAST_BUILT_KEY);
    harness.frame();
    expect(rings()).toBe(1);
    expect(panel()).toContain("Medium Tank");
  });

  function selectBothTanks(): void {
    click(48.5, 48.5, 1);
    click(48.5, 48.5, 2);
  }

  it("a selection does not keep an own unit that reuses a dead member's id between two frames", () => {
    selectBothTanks();
    deliverWithoutFrame(2, [START[1], START[2]]);
    deliverWithoutFrame(3, [unit(1, 48.5, 48.5), START[1], START[2]]);
    harness.frame();
    press("KeyX");
    expect(stoppedUnits()).toEqual([[2]]);
  });

  it("a selection does not keep a unit whose death and id reuse arrive in one snapshot", () => {
    selectBothTanks();
    deliverWithoutFrame(2, [...START], [{ type: "unitDied", id: 1, owner: 0, x: 48, y: 48 }]);
    harness.frame();
    press("KeyX");
    expect(stoppedUnits()).toEqual([[2]]);
  });

  it("a selection does not keep an id that an enemy unit now holds", () => {
    selectBothTanks();
    deliverWithoutFrame(2, [{ ...unit(1, 48.5, 48.5), owner: ENEMY }, START[1], START[2]]);
    harness.frame();
    press("KeyX");
    expect(stoppedUnits()).toEqual([[2]]);
  });

  it("a selected unit that stays alive keeps being selected across snapshots", () => {
    selectBothTanks();
    deliverWithoutFrame(2, [...START]);
    deliverWithoutFrame(3, [...START, unit(4, 52.5, 48.5)]);
    harness.frame();
    press("KeyX");
    expect(stoppedUnits()).toEqual([[1, 2]]);
  });

  function coverLocalBox(box: { left: number; right: number; top: number; bottom: number }): void {
    const covering = document.createElement("div");
    covering.className = "ui-speed";
    document.body.append(covering);
    covering.getBoundingClientRect = () =>
      ({
        left: box.left + CANVAS_LEFT,
        right: box.right + CANVAS_LEFT,
        top: box.top + CANVAS_TOP,
        bottom: box.bottom + CANVAS_TOP,
      }) as DOMRect;
  }

  it("keeps a unit just beyond the right edge of a covering element", () => {
    deliver(2, [...START, unit(4, 52.5, 48.5)]);
    const [px, py] = pixelOf(52.5, 48.5);
    coverLocalBox({ left: px - 3, right: px - 1, top: py - 8, bottom: py + 8 });
    click(48.5, 48.5, 1);
    click(48.5, 48.5, 2);
    press("KeyX");
    expect(stoppedUnits()).toEqual([[1, 2, 4]]);
  });

  it("keeps a unit just beyond the bottom edge of a covering element", () => {
    deliver(2, [...START, unit(4, 52.5, 48.5)]);
    const [px, py] = pixelOf(52.5, 48.5);
    coverLocalBox({ left: px - 8, right: px + 8, top: py - 3, bottom: py - 1 });
    click(48.5, 48.5, 1);
    click(48.5, 48.5, 2);
    press("KeyX");
    expect(stoppedUnits()).toEqual([[1, 2, 4]]);
  });
});
