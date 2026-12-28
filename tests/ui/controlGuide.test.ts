import { describe, expect, it } from "vitest";
import { PAN_KEYS, ROTATE_KEYS } from "../../src/render/cameraKeys";
import { HELP_KEYS, STOP_KEY } from "../../src/ui/bindings";
import { CONTROL_GUIDE, keyLabel } from "../../src/ui/controlGuide";

const rows = CONTROL_GUIDE.flatMap((section) => section.rows);
const guideText = rows.map((row) => `${row.action} ${row.keys}`).join("\n");

function keysOf(action: string): string {
  return rows.find((row) => row.action === action)?.keys ?? "";
}

describe("keyLabel", () => {
  it("strips the code prefixes", () => {
    expect(keyLabel("KeyW")).toBe("W");
    expect(keyLabel("ArrowLeft")).toBe("Left arrow");
    expect(keyLabel("Slash")).toBe("?");
    expect(keyLabel("Escape")).toBe("Esc");
  });
});

describe("control guide", () => {
  it("lists every camera pan and rotate key the camera binds", () => {
    for (const code of [...PAN_KEYS.keys(), ...ROTATE_KEYS.keys()]) {
      expect(guideText).toContain(keyLabel(code));
    }
  });

  it("lists the stop and help keys from the binding table", () => {
    expect(keysOf("Stop")).toBe(keyLabel(STOP_KEY));
    for (const code of HELP_KEYS) {
      expect(keysOf("Show or hide this help")).toContain(keyLabel(code));
    }
  });

  it("pins the current bindings so a change must be reviewed here", () => {
    expect(STOP_KEY).toBe("KeyX");
    expect([...HELP_KEYS]).toEqual(["KeyH", "Slash"]);
    expect(keysOf("Pan forward")).toBe("W, Up arrow");
    expect(keysOf("Rotate")).toBe("Q (left), E (right)");
  });

  it("covers selecting, ordering, camera and the minimap", () => {
    for (const word of ["Select", "Box select", "Move or attack", "Zoom", "Minimap"]) {
      expect(guideText).toContain(word);
    }
  });
});
