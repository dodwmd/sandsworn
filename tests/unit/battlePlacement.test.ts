// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createBattleHost, type BattleHost } from "../../src/game/battleHost";
import type { ClientMessage, HudRecord } from "../../src/game/protocol";
import { createProjector } from "../../src/render/scenePicking";
import { EntityKind } from "../../src/sim/defs";
import { mouse, press, sizedElement, typeKey } from "../ui/support/pointerFixture";
import { putImageData, stubCanvasContext } from "./support/controlsHooks";
import { defIndexOf } from "./support/defIndex";
import { engineHarness } from "./support/engineHarness";
import { transportFactory, type FakeWorkerTransport } from "./support/fakeWorkerTransport";
import { EMPTY_HUD, snapshotOfRows } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const YARD = defIndexOf(data, "yard");
const POWER = defIndexOf(data, "power");
const STRUCTURE_PRODUCER = 4294967295;
const ON_SLAB = { x: 14, y: 78 };
const OFF_SLAB = { x: 30, y: 78 };

const onOutcome = vi.fn();
const harness = engineHarness();
let root: HTMLElement;
let canvas: HTMLCanvasElement;
let host: BattleHost;
let transport: FakeWorkerTransport;

const readyPower: HudRecord = {
  ...EMPTY_HUD,
  supplies: 500,
  queue: [
    {
      id: 1,
      producer: STRUCTURE_PRODUCER,
      kind: "structure",
      def: POWER,
      progress: 1,
      ready: true,
    },
  ],
};

function pixelOf(x: number, z: number): [number, number] {
  const at = createProjector(harness.engine.scenes[0], harness.engine)({ x, z });
  if (!at) throw new Error("off screen");
  return [at.sx, at.sy];
}

const overCell = (cell: { x: number; y: number }): [number, number] =>
  pixelOf(cell.x + 0.5, cell.y + 0.5);

function placeCommands(): unknown[] {
  return transport.posted
    .filter((message: ClientMessage) => message.type === "commands")
    .flatMap((message) => ("cmds" in message ? message.cmds : []))
    .filter((command) => command.type === "placeStructure");
}

function chooseReadyPower(): void {
  transport.deliver({
    ...snapshotOfRows(1, [
      { id: 5, x: 11, y: 77, owner: 0, kind: EntityKind.structure, def: YARD },
    ]),
    hud: readyPower,
  });
  const button = [...root.querySelectorAll<HTMLButtonElement>(".ui-structures button")].find((b) =>
    b.textContent.startsWith("Power Plant"),
  );
  button?.click();
}

function step(): void {
  harness.frame();
}

const ghostCount = (name: string): number =>
  harness.engine.scenes[0].getMeshByName(name)?.isVisible === true ? 1 : 0;

beforeEach(() => {
  stubCanvasContext();
  canvas = sizedElement(
    "canvas",
    harness.engine.getRenderWidth(),
    harness.engine.getRenderHeight(),
  );
  root = document.createElement("div");
  document.body.append(root);
  const workers = transportFactory();
  host = createBattleHost({
    engine: harness.engine,
    canvas,
    root,
    data,
    createTransport: workers.create,
    onError: vi.fn(),
    onOutcome,
  });
  host.start("level-01", "meridian");
  transport = workers.created[0];
});

afterEach(() => {
  host.end();
  putImageData.mockClear();
  document.body.replaceChildren();
});

describe("placing a finished structure through the battle host", () => {
  it("places one structure on a valid slab cell with a left click", () => {
    chooseReadyPower();
    mouse(canvas, "mousemove", overCell(ON_SLAB));
    mouse(canvas, "mousedown", overCell(ON_SLAB));
    mouse(window, "mouseup", overCell(ON_SLAB));
    expect(placeCommands()).toEqual([
      { type: "placeStructure", player: 0, structureId: "power", ...ON_SLAB },
    ]);
  });

  it("draws a green ghost over the slab and a red one off it", () => {
    chooseReadyPower();
    mouse(canvas, "mousemove", overCell(ON_SLAB));
    step();
    expect([ghostCount("ghost-valid"), ghostCount("ghost-invalid")]).toEqual([1, 0]);
    mouse(canvas, "mousemove", overCell(OFF_SLAB));
    step();
    expect([ghostCount("ghost-valid"), ghostCount("ghost-invalid")]).toEqual([0, 1]);
  });

  it("sends nothing for a click on an invalid cell and keeps the ghost", () => {
    chooseReadyPower();
    mouse(canvas, "mousemove", overCell(OFF_SLAB));
    mouse(canvas, "mousedown", overCell(OFF_SLAB));
    mouse(window, "mouseup", overCell(OFF_SLAB));
    step();
    expect(placeCommands()).toEqual([]);
    expect(ghostCount("ghost-invalid")).toBe(1);
  });

  it("cancels with Escape and removes the ghost", () => {
    chooseReadyPower();
    mouse(canvas, "mousemove", overCell(ON_SLAB));
    step();
    press("Escape");
    step();
    expect(ghostCount("ghost-valid")).toBe(0);
    mouse(canvas, "mousedown", overCell(ON_SLAB));
    mouse(window, "mouseup", overCell(ON_SLAB));
    expect(placeCommands()).toEqual([]);
  });

  it("cancels with a right click without issuing an order", () => {
    chooseReadyPower();
    mouse(canvas, "mousemove", overCell(ON_SLAB));
    mouse(canvas, "contextmenu", overCell(ON_SLAB), { button: 2 });
    step();
    expect(ghostCount("ghost-valid")).toBe(0);
    expect(placeCommands()).toEqual([]);
  });

  it("lets Escape close the help overlay first and cancels placement on the next press", () => {
    chooseReadyPower();
    mouse(canvas, "mousemove", overCell(ON_SLAB));
    typeKey("h");
    typeKey("Escape", "Escape");
    step();
    expect(ghostCount("ghost-valid")).toBe(1);
    typeKey("Escape", "Escape");
    step();
    expect(ghostCount("ghost-valid")).toBe(0);
  });

  it("drops the ghost and ignores clicks when an outcome ends the battle", () => {
    onOutcome.mockImplementation(() => {
      host.end();
    });
    chooseReadyPower();
    mouse(canvas, "mousemove", overCell(ON_SLAB));
    step();
    const [scene] = harness.engine.scenes;
    const click = overCell(ON_SLAB);
    transport.deliver({
      ...snapshotOfRows(2, []),
      events: [{ type: "victory", player: 0 }],
      hud: readyPower,
    });
    expect(onOutcome).toHaveBeenCalledWith("victory");
    expect(scene.getMeshByName("ghost-valid")).toBeNull();
    expect(root.querySelector(".ui-structures")).toBeNull();
    mouse(canvas, "mousedown", click);
    mouse(window, "mouseup", click);
    expect(placeCommands()).toEqual([]);
  });

  it("removes the ghost meshes when the battle ends", () => {
    chooseReadyPower();
    mouse(canvas, "mousemove", overCell(ON_SLAB));
    step();
    const [scene] = harness.engine.scenes;
    host.end();
    expect(scene.getMeshByName("ghost-valid")).toBeNull();
  });
});
