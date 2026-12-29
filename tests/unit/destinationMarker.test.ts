import type { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createDestinationMarker,
  END_SCALE,
  MARKER_SECONDS,
  START_SCALE,
  markerLook,
} from "../../src/render/destinationMarker";

const engines: NullEngine[] = [];

function newScene(): Scene {
  const engine = new NullEngine();
  engines.push(engine);
  return new Scene(engine);
}

afterEach(() => {
  engines.splice(0).forEach((engine) => {
    engine.dispose();
  });
});

function markerMesh(scene: Scene): Mesh {
  const mesh = scene.getMeshByName("destination-marker") as Mesh | null;
  if (!mesh) throw new Error("no marker mesh");
  return mesh;
}

describe("marker look", () => {
  it("starts opaque and large, then ends small and clear", () => {
    expect(markerLook(0)).toEqual({ scale: START_SCALE, alpha: 1 });
    const nearEnd = markerLook(MARKER_SECONDS - 1e-9);
    expect(nearEnd?.scale).toBeCloseTo(END_SCALE, 6);
    expect(nearEnd?.alpha).toBeCloseTo(0, 6);
  });

  it("fades and shrinks toward the end", () => {
    const early = markerLook(MARKER_SECONDS * 0.2);
    const late = markerLook(MARKER_SECONDS * 0.9);
    expect(late?.alpha).toBeLessThan(early?.alpha ?? 0);
    expect(late?.scale).toBeLessThan(early?.scale ?? 0);
  });

  it("is gone once its time is up", () => {
    expect(markerLook(MARKER_SECONDS)).toBeUndefined();
    expect(markerLook(MARKER_SECONDS + 1)).toBeUndefined();
  });
});

describe("destination marker", () => {
  it("is hidden until an order is flashed", () => {
    const scene = newScene();
    createDestinationMarker(scene);
    expect(markerMesh(scene).isVisible).toBe(false);
  });

  it("appears at the centre of the ordered cell", () => {
    const scene = newScene();
    const marker = createDestinationMarker(scene);
    marker.flash(12, 30);
    const [matrix] = markerMesh(scene).thinInstanceGetWorldMatrices();
    expect([markerMesh(scene).isVisible, matrix.m[12], matrix.m[14]]).toEqual([true, 12.5, 30.5]);
  });

  it("stays through its time and then hides", () => {
    const scene = newScene();
    const marker = createDestinationMarker(scene);
    marker.flash(1, 1);
    marker.step(MARKER_SECONDS / 2);
    expect(markerMesh(scene).isVisible).toBe(true);
    marker.step(MARKER_SECONDS);
    expect(markerMesh(scene).isVisible).toBe(false);
  });

  it("draws at the start scale with a full tint", () => {
    const scene = newScene();
    const marker = createDestinationMarker(scene);
    const tint = vi.spyOn(markerMesh(scene).material as ShaderMaterial, "setColor4");
    marker.flash(1, 1);
    const [matrix] = markerMesh(scene).thinInstanceGetWorldMatrices();
    expect(matrix.m[0]).toBeCloseTo(START_SCALE, 5);
    expect(tint).toHaveBeenCalledWith(
      "tint",
      expect.objectContaining({ r: 0.95, g: 0.75, b: 0.3, a: 1 }),
    );
  });

  it("shrinks and fades the tint as it ages", () => {
    const scene = newScene();
    const marker = createDestinationMarker(scene);
    const tint = vi.spyOn(markerMesh(scene).material as ShaderMaterial, "setColor4");
    marker.flash(1, 1);
    marker.step(MARKER_SECONDS / 2);
    const [matrix] = markerMesh(scene).thinInstanceGetWorldMatrices();
    expect(matrix.m[0]).toBeCloseTo((START_SCALE + END_SCALE) / 2, 5);
    expect(tint.mock.lastCall?.[1]).toMatchObject({ a: expect.closeTo(0.5, 5) });
  });

  it("uploads nothing once it has faded", () => {
    const scene = newScene();
    const marker = createDestinationMarker(scene);
    marker.flash(1, 1);
    marker.step(MARKER_SECONDS * 2);
    const upload = vi.spyOn(markerMesh(scene), "thinInstanceBufferUpdated");
    marker.step(0.1);
    marker.step(0.1);
    expect(upload).not.toHaveBeenCalled();
  });

  it("restarts at the new cell when flashed again", () => {
    const scene = newScene();
    const marker = createDestinationMarker(scene);
    marker.flash(1, 1);
    marker.step(MARKER_SECONDS * 0.9);
    marker.flash(5, 6);
    marker.step(MARKER_SECONDS * 0.5);
    const [matrix] = markerMesh(scene).thinInstanceGetWorldMatrices();
    expect([markerMesh(scene).isVisible, matrix.m[12], matrix.m[14]]).toEqual([true, 5.5, 6.5]);
  });

  it("removes its mesh on dispose", () => {
    const scene = newScene();
    createDestinationMarker(scene).dispose();
    expect(scene.getMeshByName("destination-marker")).toBeNull();
  });
});
