import { describe, expect, it } from "vitest";
import { ThinEngine } from "@babylonjs/core/Engines/thinEngine";
import "../../src/render/createEngine";

const REQUIRED_BY_RENDERING = [
  "getInputElement",
  "createUniformBuffer",
  "getStencilBuffer",
  "setAlphaMode",
  "createDynamicVertexBuffer",
  "updateDynamicVertexBuffer",
  "createRawTexture",
  "updateRawTexture",
] as const;

describe("createEngine extensions", () => {
  it.each(REQUIRED_BY_RENDERING)("equips ThinEngine with %s", (name) => {
    expect(typeof (ThinEngine.prototype as unknown as Record<string, unknown>)[name]).toBe(
      "function",
    );
  });
});
