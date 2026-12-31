import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { createRenderScene } from "./renderScene";
import { bindCameraInput, createRtsCamera, type RtsCamera } from "./camera";
import { createTerrainMesh, updateGround } from "./terrain";
import { buildTerrainGeometry, type GlintShade } from "./terrainData";

export interface GameSceneOptions {
  readonly engine: AbstractEngine;
  readonly canvas: HTMLCanvasElement;
  readonly width: number;
  readonly height: number;
  readonly terrain: Uint8Array;
  readonly slab: Uint8Array;
}

export interface GameScene {
  readonly scene: Scene;
  readonly rts: RtsCamera;
  readonly camera: ArcRotateCamera;
  readonly terrain: Mesh;
  readonly light: HemisphericLight;
  readonly step: (seconds: number) => void;
  setGround(terrain: Uint8Array, slab: Uint8Array, shade?: GlintShade): void;
  dispose(): void;
}

function assertMapSize(width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError(
      `map size must be positive integers, got ${String(width)}x${String(height)}`,
    );
  }
}

function createSun(scene: Scene): HemisphericLight {
  return new HemisphericLight("sun", new Vector3(0.3, 1, 0.2), scene);
}

function assembleScene(options: GameSceneOptions, scene: Scene): GameScene {
  const { canvas, width, height, terrain, slab } = options;
  const geometry = buildTerrainGeometry(width, height, terrain, slab);
  const light = createSun(scene);
  const rts = createRtsCamera(scene, { width, height });
  const mesh = createTerrainMesh(scene, geometry);
  const input = bindCameraInput(rts, canvas);
  let disposed = false;
  return {
    scene,
    rts,
    camera: rts.camera,
    terrain: mesh,
    light,
    step: (seconds) => {
      input.step(seconds);
    },
    setGround: (nextTerrain, nextSlab, shade) => {
      if (disposed) throw new Error("scene disposed");
      updateGround(mesh, nextTerrain, nextSlab, shade);
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      input.dispose();
      scene.dispose();
    },
  };
}

function disposeAfterFailure(scene: Scene): void {
  try {
    scene.dispose();
  } catch {
    // a cleanup failure must not replace the original construction error
  }
}

export function createGameScene(options: GameSceneOptions): GameScene {
  assertMapSize(options.width, options.height);
  const scene = createRenderScene(options.engine);
  try {
    return assembleScene(options, scene);
  } catch (error) {
    disposeAfterFailure(scene);
    throw error;
  }
}
