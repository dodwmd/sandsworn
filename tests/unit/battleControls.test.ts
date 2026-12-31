// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { ownerColor } from "../../src/render/meshes";
import { press, typeKey, mouse } from "../ui/support/pointerFixture";
import { putImageData } from "./support/controlsHooks";
import { defIndexOf } from "./support/defIndex";
import { snapshotOfRows } from "./support/snapshotFixtures";
import {
  battle,
  commandsPosted,
  data,
  deliverMore,
  ENEMY,
  ENEMY_TANK,
  FAR_TANK,
  HARVESTER,
  harness,
  OWN,
  OWN_TANK,
  pixelOf,
  rightClickAt,
  selectOwnTank,
  startBattleFixture,
  structureRow,
  unitRow,
} from "./support/battleFixture";

const MAP_SIZE = 96;
const MINIMAP_CSS = 192;

startBattleFixture();

describe("battle controls mounted by the battle.host", () => {
  it("mounts the help overlay, toggles it with ? and releases it when the battle ends", () => {
    const dialog = (): HTMLElement | null => battle.root.querySelector('[role="dialog"]');
    expect(dialog()?.hidden).toBe(true);
    typeKey("?");
    expect(dialog()?.hidden).toBe(false);
    battle.host.end();
    expect(dialog()).toBeNull();
    typeKey("?");
    expect(battle.root.querySelector(".ui-help-toggle")).toBeNull();
  });

  it("click selects a unit and a right click on ground sends a move to the worker", () => {
    selectOwnTank();
    mouse(battle.canvas, "contextmenu", pixelOf(44.5, 44.5), { button: 2 });
    expect(commandsPosted()).toEqual([
      { type: "commands", cmds: [{ type: "move", unitIds: [OWN_TANK], x: 44, y: 44 }] },
    ]);
  });

  it("box select takes every own unit inside the box and orders them together", () => {
    const [x0, y0] = pixelOf(46, 42);
    const [x1, y1] = pixelOf(55, 51);
    mouse(battle.canvas, "mousedown", [x0, y0]);
    mouse(window, "mouseup", [x1, y1]);
    mouse(battle.canvas, "contextmenu", pixelOf(40.5, 40.5), { button: 2 });
    expect(commandsPosted()[0]).toEqual({
      type: "commands",
      cmds: [{ type: "move", unitIds: [OWN_TANK, FAR_TANK], x: 40, y: 40 }],
    });
  });

  it("a right click on an enemy unit sends an attack", () => {
    selectOwnTank();
    mouse(battle.canvas, "contextmenu", pixelOf(44.5, 52.5), { button: 2 });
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

  it("a right click with a selected unit trainer sets its rally on the ground cell", () => {
    const barracks = { ...structureRow(33, OWN, 40, 40), def: defIndexOf(data, "barracks") };
    deliverMore([barracks]);
    const at = pixelOf(41, 41);
    mouse(battle.canvas, "mousedown", at);
    mouse(window, "mouseup", at);
    rightClickAt(46.5, 40.5);
    expect(commandsPosted()).toEqual([
      { type: "commands", cmds: [{ type: "setRally", producerId: 33, x: 46, y: 40 }] },
    ]);
  });

  it("a right click with a selected structure that trains nothing sets no rally", () => {
    deliverMore([structureRow(34, OWN, 40, 40)]);
    const at = pixelOf(41, 41);
    mouse(battle.canvas, "mousedown", at);
    mouse(window, "mouseup", at);
    rightClickAt(46.5, 40.5);
    expect(commandsPosted()).toEqual([]);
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
    const minimap = battle.root.querySelector<HTMLCanvasElement>(".ui-minimap");
    if (!minimap) throw new Error("no minimap mounted");
    minimap.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: MINIMAP_CSS, height: MINIMAP_CSS }) as DOMRect;
    minimap.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, clientX: 1, clientY: 1 }));
    mouse(battle.canvas, "contextmenu", [2, battle.canvas.getBoundingClientRect().height / 2], {
      button: 2,
    });
    expect(commandsPosted()).toEqual([]);
  });

  it("an unarmed selection right-clicking an enemy moves to its cell", () => {
    deliverMore([{ ...unitRow(14, OWN, 50.5, 55.5), def: HARVESTER }]);
    const at = pixelOf(50.5, 55.5);
    mouse(battle.canvas, "mousedown", at);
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
    mouse(battle.canvas, "mousedown", at);
    mouse(window, "mouseup", at);
    press("KeyX");
    expect(commandsPosted()).toEqual([]);
  });

  it("shows the selection box while dragging", () => {
    mouse(battle.canvas, "mousedown", [20, 20]);
    mouse(window, "mousemove", [90, 80]);
    const box = battle.root.querySelector<HTMLElement>(".ui-selection-box");
    expect(box?.hidden).toBe(false);
    mouse(window, "mouseup", [90, 80]);
    expect(box?.hidden).toBe(true);
  });

  it("clicking the minimap centres the camera on that cell", () => {
    const minimap = battle.root.querySelector<HTMLCanvasElement>(".ui-minimap");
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
    battle.transport.deliver(snapshotOfRows(2, [unitRow(OWN_TANK, OWN, 48.5, 48.5)]));
    harness.frame();
    expect(putImageData).toHaveBeenCalledTimes(2);
  });

  it("stops handling minimap clicks once the battle ends", () => {
    const minimap = battle.root.querySelector<HTMLCanvasElement>(".ui-minimap");
    const camera = harness.engine.scenes[0].activeCamera as unknown as { target: { x: number } };
    const before = camera.target.x;
    if (minimap)
      minimap.getBoundingClientRect = () => ({ left: 0, top: 0, width: 96, height: 96 }) as DOMRect;
    battle.host.end();
    minimap?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, clientX: 1, clientY: 1 }));
    expect(camera.target.x).toBe(before);
  });

  it("removes the controls and stops listening when the battle ends", () => {
    selectOwnTank();
    battle.host.end();
    expect(battle.root.querySelector(".ui-minimap")).toBeNull();
    expect(battle.root.querySelector(".ui-selection-box")).toBeNull();
    press("KeyX");
    expect(commandsPosted()).toEqual([]);
  });
});

describe("battle controls before the first snapshot", () => {
  it("ignore clicks, orders and the stop key", () => {
    battle.host.start("level-01", "meridian");
    battle.transport = battle.workers.created[1];
    const at = pixelOf(48.5, 48.5);
    mouse(battle.canvas, "mousedown", at);
    mouse(window, "mouseup", at);
    mouse(battle.canvas, "contextmenu", at, { button: 2 });
    press("KeyX");
    expect(commandsPosted()).toEqual([]);
  });
});
