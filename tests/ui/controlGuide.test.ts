import { describe, expect, it } from "vitest";
import { PAN_KEYS, ROTATE_KEYS } from "../../src/render/cameraKeys";
import {
  BUILD_MENU_KEY,
  DISMISS_KEY,
  HELP_KEYS,
  PLACE_READY_KEY,
  PLAIN_MOVE_MODIFIER,
  SLAB_KEY,
  STOP_KEY,
} from "../../src/ui/bindings";
import { contextOrder, type ClickTarget, type SelectedUnit } from "../../src/ui/commands";
import { CONTROL_GUIDE, keyLabel } from "../../src/ui/controlGuide";

const rows = CONTROL_GUIDE.flatMap((section) => section.rows);
const guideText = rows.map((row) => `${row.action} ${row.keys}`).join("\n");

function keysOf(action: string): string {
  return rows.find((row) => row.action === action)?.keys ?? "";
}

function keyList(action: string): string[] {
  return keysOf(action)
    .split(", ")
    .map((part) => part.replace(/ \(.*\)$/, ""));
}

const PAN_ROWS: readonly [string, "right" | "forward", number][] = [
  ["Pan forward", "forward", 1],
  ["Pan back", "forward", -1],
  ["Pan left", "right", -1],
  ["Pan right", "right", 1],
];

describe("refinery order in the guide", () => {
  it("says harvesters unload at once at the refinery", () => {
    expect(keysOf("Unload harvesters")).toMatch(/refinery.*unload at once/);
  });

  it("says harvesters then stand idle rather than return to glint", () => {
    expect(keysOf("Unload harvesters")).toMatch(/then stand idle/);
    expect(keysOf("Unload harvesters")).not.toMatch(/return to glint/);
  });
});

describe("harvester orders in the guide", () => {
  it("says a harvester only mines on the harvest order and loops until given another order", () => {
    expect(keysOf("Harvest glint")).toMatch(/until you give another order/);
  });

  it("says a move leaves a harvester idle and never promises a move onto glint", () => {
    expect(keysOf("Move or attack")).toMatch(/harvesters stop there and stay idle/);
    expect(keysOf("Move or attack")).not.toMatch(/glint/);
  });

  it("says a harvester does nothing until it is ordered", () => {
    expect(keysOf("Harvest glint")).toMatch(/idle until ordered/);
  });
});

describe("keyLabel", () => {
  it("labels codes and typed keys", () => {
    expect(keyLabel("KeyW")).toBe("W");
    expect(keyLabel("ArrowLeft")).toBe("Left arrow");
    expect(keyLabel("?")).toBe("?");
    expect(keyLabel("Escape")).toBe("Esc");
  });
});

describe("control guide", () => {
  it.each(PAN_ROWS)("%s lists exactly the camera keys that pan that way", (action, axis, sign) => {
    const bound = [...PAN_KEYS].filter(([, step]) => step[axis] === sign).map(([code]) => code);
    expect(bound.length).toBeGreaterThan(0);
    expect(keyList(action)).toEqual(bound.map(keyLabel));
  });

  it("lists the rotate keys on the Rotate row", () => {
    for (const [code, sign] of ROTATE_KEYS) {
      const side = sign < 0 ? "left" : "right";
      expect(keysOf("Rotate")).toContain(`${keyLabel(code)} (${side})`);
    }
  });

  it("lists the stop key on the Stop row and the help keys on the help row", () => {
    expect(keysOf("Stop")).toBe(keyLabel(STOP_KEY));
    expect(keyList("Show or hide this help")).toEqual(HELP_KEYS.map(keyLabel));
  });

  it("pins the current bindings so a change must be reviewed here", () => {
    expect(STOP_KEY).toBe("KeyX");
    expect([...HELP_KEYS]).toEqual(["?", "F1"]);
    expect(keysOf("Pan forward")).toBe("W, Up arrow");
    expect(keysOf("Pan back")).toBe("S, Down arrow");
    expect(keysOf("Pan left")).toBe("A, Left arrow");
    expect(keysOf("Pan right")).toBe("D, Right arrow");
    expect(keysOf("Rotate")).toBe("Q (left), E (right)");
  });

  it("documents placing a structure with the keys and buttons the placement input really uses", () => {
    expect(keysOf("Build a structure")).toContain("Structures");
    expect(keysOf("Place the structure")).toContain("Left click");
    expect(keysOf("Cancel placing")).toBe(`Right click or ${keyLabel(DISMISS_KEY)}`);
    expect(DISMISS_KEY).toBe("Escape");
  });

  it("documents the build menu keys from the binding table", () => {
    expect([BUILD_MENU_KEY, PLACE_READY_KEY, SLAB_KEY]).toEqual(["KeyB", "KeyR", "KeyC"]);
    expect(keysOf("Focus build list")).toBe(`${keyLabel(BUILD_MENU_KEY)} (again for next item)`);
    expect(keysOf("Place ready structure")).toBe(keyLabel(PLACE_READY_KEY));
    expect(keysOf("Place concrete")).toBe(keyLabel(SLAB_KEY));
    expect(keysOf("Pick focused item")).toBe("Enter or Space");
  });

  it("keeps every Building action label short enough for the help grid", () => {
    const building = CONTROL_GUIDE.find((section) => section.title === "Building");
    const longest = Math.max(...(building?.rows ?? []).map((row) => row.action.length));
    expect(longest).toBeLessThanOrEqual(24);
  });

  it("covers selecting, ordering, camera and the minimap", () => {
    for (const word of ["Select", "Box select", "Move or attack", "Zoom", "Minimap"]) {
      expect(guideText).toContain(word);
    }
  });

  it("documents right click harvesting that the order code really issues", () => {
    expect(keysOf("Harvest glint")).toContain("Right click");
    const harvester: SelectedUnit = { id: 7, owner: 0, armed: false, lifts: false, harvests: true };
    const glint: ClickTarget = { kind: "glint", x: 3, y: 3 };
    expect(contextOrder([harvester], glint, 0)).toMatchObject({ type: "harvest" });
  });

  it("documents the lifter orders and the Meta plain move", () => {
    expect(keysOf("Lifter pick up")).toMatch(/your ground vehicles.*single lifter/);
    expect(keysOf("Lifter set down")).toMatch(/free ground.*carrying/);
    expect(keysOf("Lifter plain move")).toContain(PLAIN_MOVE_MODIFIER);
    expect(keysOf("Lifter plain move")).toMatch(/single lifter/);
  });
});
