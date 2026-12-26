import { beforeEach, describe, expect, it, vi } from "vitest";
import { ThinEngine } from "@babylonjs/core/Engines/thinEngine";

const constructed = vi.hoisted(() => ({ args: [] as unknown[][] }));

vi.mock("@babylonjs/core/Engines/thinEngine", () => ({
  ThinEngine: vi.fn(function (this: object, ...args: unknown[]) {
    constructed.args.push(args);
  }),
}));

const { createEngine } = await import("../../src/render/createEngine");

describe("createEngine", () => {
  beforeEach(() => {
    constructed.args.length = 0;
  });

  it("builds an antialiased engine that does not scale the canvas to the device ratio", () => {
    const canvas = {} as HTMLCanvasElement;
    const engine = createEngine(canvas);
    expect(engine).toBeInstanceOf(ThinEngine);
    expect(constructed.args).toEqual([[canvas, true, undefined, false]]);
  });
});
