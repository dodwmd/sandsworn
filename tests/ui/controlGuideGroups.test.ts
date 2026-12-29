import { describe, expect, it } from "vitest";
import { LAST_BUILT_KEY } from "../../src/ui/bindings";
import { CONTROL_GUIDE, keyLabel } from "../../src/ui/controlGuide";

const rows = CONTROL_GUIDE.flatMap((section) => section.rows);
const keysOf = (action: string): string => rows.find((row) => row.action === action)?.keys ?? "";

describe("control guide: groups and selection aids", () => {
  it("lists the group keys the group binding really uses", () => {
    expect(keysOf("Assign a control group")).toBe("Ctrl and 1 to 9");
    expect(keysOf("Recall a control group")).toBe("Shift and 1 to 9");
    expect(keysOf("Centre on a control group")).toBe("Shift and 1 to 9, twice quickly");
  });

  it("lists double click and the select last built key", () => {
    expect(keysOf("Select every unit of a type in view")).toBe("Double click a unit");
    expect(keysOf("Add every unit of a type in view")).toBe("Shift and double click a unit");
    expect(keysOf("Select the newest unit")).toBe(keyLabel(LAST_BUILT_KEY));
    expect(LAST_BUILT_KEY).toBe("KeyL");
  });
});
