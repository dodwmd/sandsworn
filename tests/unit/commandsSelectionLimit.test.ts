import { describe, expect, it } from "vitest";
import { MAX_COMMAND_ARRAY_LENGTH } from "../../src/sim/sanitize";
import { ENTITY_CAPACITY } from "../../src/sim/world";
import { MAX_SELECTION } from "../../src/ui/commands";

describe("selection limit", () => {
  it("matches the sim entity capacity and command array limit", () => {
    expect(MAX_SELECTION).toBe(ENTITY_CAPACITY);
    expect(MAX_SELECTION).toBe(MAX_COMMAND_ARRAY_LENGTH);
  });
});
