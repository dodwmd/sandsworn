import { describe, expect, it, vi } from "vitest";
import { createViewReporter } from "../../src/game/minimapViewReporter";
import { createCameraState } from "../../src/render/cameraMath";

function fixture(): {
  camera: { state: ReturnType<typeof createCameraState>; camera: { fov: number } };
  canvas: { clientWidth: number; clientHeight: number };
  setView: ReturnType<typeof vi.fn>;
  report: () => void;
} {
  const bounds = { width: 96, height: 96 };
  const camera = { state: createCameraState(bounds), bounds, camera: { fov: 0.8 } };
  const canvas = { clientWidth: 1280, clientHeight: 720 };
  const setView = vi.fn();
  const report = createViewReporter(camera, canvas, setView);
  return { camera, canvas, setView, report };
}

describe("createViewReporter", () => {
  it("reports the ground footprint of the camera on the first call", () => {
    const { setView, report } = fixture();
    report();
    expect(setView).toHaveBeenCalledTimes(1);
    const corners = setView.mock.calls[0][0] as { x: number; y: number }[];
    expect(corners.length).toBeGreaterThanOrEqual(4);
    for (const corner of corners) {
      expect(corner.x).toBeGreaterThanOrEqual(0);
      expect(corner.x).toBeLessThanOrEqual(96);
    }
  });

  it("stays quiet while the camera does not move", () => {
    const { setView, report } = fixture();
    report();
    report();
    expect(setView).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      "pans",
      (c: ReturnType<typeof fixture>) => (c.camera.state = { ...c.camera.state, targetX: 40 }),
    ],
    [
      "zooms",
      (c: ReturnType<typeof fixture>) => (c.camera.state = { ...c.camera.state, zoom: 20 }),
    ],
    [
      "rotates",
      (c: ReturnType<typeof fixture>) => (c.camera.state = { ...c.camera.state, rotation: 1 }),
    ],
    ["is resized", (c: ReturnType<typeof fixture>) => (c.canvas.clientWidth = 1920)],
  ])("reports again when the camera %s", (_what, change) => {
    const f = fixture();
    f.report();
    change(f);
    f.report();
    expect(f.setView).toHaveBeenCalledTimes(2);
  });

  it("skips a canvas with no size", () => {
    const { canvas, setView, report } = fixture();
    canvas.clientHeight = 0;
    report();
    expect(setView).not.toHaveBeenCalled();
  });
});
