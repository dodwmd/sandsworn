import { describe, expect, it } from "vitest";
import { EXPLORED, HIDDEN, VISIBLE } from "../../src/shared/fogState";
import * as simFog from "../../src/sim/fog";

describe("shared fog state codes", () => {
  it("keep the literal values used by the snapshot protocol", () => {
    expect([HIDDEN, EXPLORED, VISIBLE]).toEqual([0, 1, 2]);
  });

  it("are the same codes the sim exports", () => {
    expect([simFog.HIDDEN, simFog.EXPLORED, simFog.VISIBLE]).toEqual([HIDDEN, EXPLORED, VISIBLE]);
  });
});
