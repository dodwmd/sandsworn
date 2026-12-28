// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createBattleHost, type BattleHost } from "../../src/game/battleHost";
import type { ClientMessage } from "../../src/game/protocol";
import { ownerColor } from "../../src/render/meshes";
import { createProjector } from "../../src/render/scenePicking";
import { defsInIndexOrder, EntityKind } from "../../src/sim/defs";
import { mouse, press, sizedElement } from "../ui/support/pointerFixture";
import { putImageData, stubCanvasContext } from "./support/controlsHooks";
import { engineHarness } from "./support/engineHarness";
import { transportFactory, type FakeWorkerTransport } from "./support/fakeWorkerTransport";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const ordered = defsInIndexOrder(data.structures, data.units);
const indexOf = (id: string): number => ordered.findIndex((entry) => entry.def.id === id);
const TANK = indexOf("medium-tank");
const YARD = indexOf("yard");
const HARVESTER = indexOf("harvester");
const OWN_TANK = 11;
const FAR_TANK = 12;
const ENEMY_TANK = 21;
const OWN = 0;
const ENEMY = 1;
const MAP_SIZE = 96;
const MINIMAP_CSS = 192;

const harness = engineHarness();
let root: HTMLElement;
let canvas: HTMLCanvasElement;
let host: BattleHost;
let transport: FakeWorkerTransport;
let workers: ReturnType<typeof transportFactory>;

function unitRow(id: number, owner: number, x: number, y: number): Row {
  return { id, x, y, owner, def: TANK, kind: EntityKind.unit };
}

function structureRow(id: number, owner: number, x: number, y: number): Row {
  return { id, x, y, owner, def: YARD, kind: EntityKind.structure };
}

const BASE_ROWS = (): Row[] => [
  unitRow(OWN_TANK, OWN, 48.5, 48.5),
  unitRow(FAR_TANK, OWN, 52.5, 44.5),
  unitRow(ENEMY_TANK, ENEMY, 44.5, 52.5),
];

function deliverMore(rows: Row[]): void {
  transport.deliver(snapshotOfRows(2, [...BASE_ROWS(), ...rows]));
}

function rightClickAt(x: number, z: number): void {
  mouse(canvas, "contextmenu", pixelOf(x, z), { button: 2 });
}

function pixelOf(x: number, z: number): [number, number] {
  const at = createProjector(harness.engine.scenes[0], harness.engine)({ x, z });
  if (!at) throw new Error("off screen");
  return [at.sx, at.sy];
}

function commandsPosted(): ClientMessage[] {
  return transport.posted.filter((message) => message.type === "commands");
}

function selectOwnTank(): void {
  const at = pixelOf(48.5, 48.5);
  mouse(canvas, "mousedown", at);
  mouse(window, "mouseup", at);
}

beforeEach(() => {
  stubCanvasContext();
  canvas = sizedElement(
    "canvas",
    harness.engine.getRenderWidth(),
    harness.engine.getRenderHeight(),
  );
  root = document.createElement("div");
  document.body.append(root);
  workers = transportFactory();
  host = createBattleHost({
    engine: harness.engine,
    canvas,
    root,
    data,
    createTransport: workers.create,
    onError: vi.fn(),
  });
  host.start("level-01", "meridian");
  transport = workers.created[0];
  transport.deliver(snapshotOfRows(1, BASE_ROWS()));
});

afterEach(() => {
  host.end();
  putImageData.mockClear();
  document.body.replaceChildren();
});

describe("battle controls mounted by the host", () => {
  it("mounts the help overlay, toggles it with H and releases it when the battle ends", () => {
    const dialog = (): HTMLElement | null => root.querySelector('[role="dialog"]');
    expect(dialog()?.hidden).toBe(true);
    press("KeyH");
    expect(dialog()?.hidden).toBe(false);
    host.end();
    expect(dialog()).toBeNull();
    press("KeyH");
    expect(root.querySelector(".ui-help-toggle")).toBeNull();
  });

  it("click selects a unit and a right click on ground sends a move to the worker", () => {
    selectOwnTank();
    mouse(canvas, "contextmenu", pixelOf(44.5, 44.5), { button: 2 });
    expect(commandsPosted()).toEqual([
      { type: "commands", cmds: [{ type: "move", unitIds: [OWN_TANK], x: 44, y: 44 }] },
    ]);
  });

  it("box select takes every own unit inside the box and orders them together", () => {
    const [x0, y0] = pixelOf(46, 42);
    const [x1, y1] = pixelOf(55, 51);
    mouse(canvas, "mousedown", [x0, y0]);
    mouse(window, "mouseup", [x1, y1]);
    mouse(canvas, "contextmenu", pixelOf(40.5, 40.5), { button: 2 });
    expect(commandsPosted()[0]).toEqual({
      type: "commands",
      cmds: [{ type: "move", unitIds: [OWN_TANK, FAR_TANK], x: 40, y: 40 }],
    });
  });

  it("a right click on an enemy unit sends an attack", () => {
    selectOwnTank();
    mouse(canvas, "contextmenu", pixelOf(44.5, 52.5), { button: 2 });
    expect(commandsPosted()).toEqual([
      { type: "commands", cmds: [{ type: "attack", unitIds: [OWN_TANK], targetId: ENEMY_TANK }] },
    ]);
  });

  it("a right click on the body of an enemy structure attacks it from a corner cell", () => {
    deliverMore([structureRow(31, ENEMY, 44, 40)]);
    selectOwnTank();
    rightClickAt(44.5, 40.5);
    expect(commandsPosted()).toEqual([
      { type: "commands", cmds: [{ type: "attack", unitIds: [OWN_TANK], targetId: 31 }] },
    ]);
  });

  it("a right click on an own structure moves to the clicked cell", () => {
    deliverMore([structureRow(32, OWN, 40, 40)]);
    selectOwnTank();
    rightClickAt(42.5, 41.5);
    expect(commandsPosted()).toEqual([
      { type: "commands", cmds: [{ type: "move", unitIds: [OWN_TANK], x: 42, y: 41 }] },
    ]);
  });

  it("a right click on an own unit moves to the cell under its fractional position", () => {
    deliverMore([unitRow(13, OWN, 55.7, 41.3)]);
    selectOwnTank();
    rightClickAt(55.7, 41.3);
    expect(commandsPosted()).toEqual([
      { type: "commands", cmds: [{ type: "move", unitIds: [OWN_TANK], x: 55, y: 41 }] },
    ]);
  });

  it("a right click that lands off the map sends nothing", () => {
    selectOwnTank();
    const minimap = root.querySelector<HTMLCanvasElement>(".ui-minimap");
    if (!minimap) throw new Error("no minimap mounted");
    minimap.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: MINIMAP_CSS, height: MINIMAP_CSS }) as DOMRect;
    minimap.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, clientX: 1, clientY: 1 }));
    mouse(canvas, "contextmenu", [2, canvas.getBoundingClientRect().height / 2], { button: 2 });
    expect(commandsPosted()).toEqual([]);
  });

  it("an unarmed selection right-clicking an enemy moves to its cell", () => {
    deliverMore([{ ...unitRow(14, OWN, 50.5, 55.5), def: HARVESTER }]);
    const at = pixelOf(50.5, 55.5);
    mouse(canvas, "mousedown", at);
    mouse(window, "mouseup", at);
    rightClickAt(44.5, 52.5);
    expect(commandsPosted()).toEqual([
      { type: "commands", cmds: [{ type: "move", unitIds: [14], x: 44, y: 52 }] },
    ]);
  });

  it("X sends stop for the selection", () => {
    selectOwnTank();
    press("KeyX");
    expect(commandsPosted()).toEqual([
      { type: "commands", cmds: [{ type: "stop", unitIds: [OWN_TANK] }] },
    ]);
  });

  it("an enemy unit cannot be selected", () => {
    const at = pixelOf(44.5, 52.5);
    mouse(canvas, "mousedown", at);
    mouse(window, "mouseup", at);
    press("KeyX");
    expect(commandsPosted()).toEqual([]);
  });

  it("shows the selection box while dragging", () => {
    mouse(canvas, "mousedown", [20, 20]);
    mouse(window, "mousemove", [90, 80]);
    const box = root.querySelector<HTMLElement>(".ui-selection-box");
    expect(box?.hidden).toBe(false);
    mouse(window, "mouseup", [90, 80]);
    expect(box?.hidden).toBe(true);
  });

  it("clicking the minimap centres the camera on that cell", () => {
    const minimap = root.querySelector<HTMLCanvasElement>(".ui-minimap");
    if (!minimap) throw new Error("no minimap mounted");
    expect([minimap.width, minimap.height]).toEqual([MAP_SIZE, MAP_SIZE]);
    minimap.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: MINIMAP_CSS, height: MINIMAP_CSS }) as DOMRect;
    minimap.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, clientX: 48, clientY: 144 }),
    );
    const camera = harness.engine.scenes[0].activeCamera as unknown as {
      target: { x: number; z: number };
    };
    expect([camera.target.x, camera.target.z]).toEqual([24.5, 72.5]);
  });

  it("draws own units in their colour and hides unseen enemies on the minimap", () => {
    harness.frame();
    const image = putImageData.mock.calls.at(-1)?.[0] as { data: Uint8ClampedArray };
    const pixel = (x: number, y: number): number[] => [
      ...image.data.slice((y * MAP_SIZE + x) * 4, (y * MAP_SIZE + x) * 4 + 4),
    ];
    expect(pixel(48, 48)).toEqual([...ownerColor(0).map((v) => Math.round(v * 255)), 255]);
    expect(pixel(44, 52)).toEqual([0, 0, 0, 255]);
  });

  it("redraws the minimap only when a new tick arrives", () => {
    harness.frame();
    harness.frame();
    expect(putImageData).toHaveBeenCalledTimes(1);
    transport.deliver(snapshotOfRows(2, [unitRow(OWN_TANK, OWN, 48.5, 48.5)]));
    harness.frame();
    expect(putImageData).toHaveBeenCalledTimes(2);
  });

  it("stops handling minimap clicks once the battle ends", () => {
    const minimap = root.querySelector<HTMLCanvasElement>(".ui-minimap");
    const camera = harness.engine.scenes[0].activeCamera as unknown as { target: { x: number } };
    const before = camera.target.x;
    if (minimap)
      minimap.getBoundingClientRect = () => ({ left: 0, top: 0, width: 96, height: 96 }) as DOMRect;
    host.end();
    minimap?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, clientX: 1, clientY: 1 }));
    expect(camera.target.x).toBe(before);
  });

  it("removes the controls and stops listening when the battle ends", () => {
    selectOwnTank();
    host.end();
    expect(root.querySelector(".ui-minimap")).toBeNull();
    expect(root.querySelector(".ui-selection-box")).toBeNull();
    press("KeyX");
    expect(commandsPosted()).toEqual([]);
  });
});

describe("battle controls before the first snapshot", () => {
  it("ignore clicks, orders and the stop key", () => {
    host.start("level-01", "meridian");
    transport = workers.created[1];
    const at = pixelOf(48.5, 48.5);
    mouse(canvas, "mousedown", at);
    mouse(window, "mouseup", at);
    mouse(canvas, "contextmenu", at, { button: 2 });
    press("KeyX");
    expect(commandsPosted()).toEqual([]);
  });
});
