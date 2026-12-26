import { describe, expect, it } from "vitest";
import { EXPLORED, HIDDEN, VISIBLE } from "../../src/shared/fogState";

describe("shared fog state codes", () => {
  it("keep the literal values used by the snapshot protocol", () => {
    expect([HIDDEN, EXPLORED, VISIBLE]).toEqual([0, 1, 2]);
  });
});
