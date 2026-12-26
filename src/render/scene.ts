import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Scene } from "@babylonjs/core/scene";
import { bindCameraInput, createRtsCamera, type RtsCamera } from "./camera";
import { createTerrainMesh, updateSlabs } from "./terrain";
import { buildTerrainGeometry } from "./terrainData";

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
  setSlabs(terrain: Uint8Array, slab: Uint8Array): void;
  dispose(): void;
}

function assertMapSize(width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError(
      `map size must be positive integers, got ${String(width)}x${String(height)}`,
    );
  }
}

function addLight(scene: Scene): void {
  const light = new HemisphericLight("sun", new Vector3(0.3, 1, 0.2), scene);
  light.intensity = 1;
}

export function createGameScene(options: GameSceneOptions): GameScene {
  const { engine, canvas, width, height, terrain, slab } = options;
  assertMapSize(width, height);
  const geometry = buildTerrainGeometry(width, height, terrain, slab);
  const scene = new Scene(engine);
  addLight(scene);
  const rts = createRtsCamera(scene, { width, height });
  const mesh = createTerrainMesh(scene, geometry);
  const unbindInput = bindCameraInput(rts, canvas);
  let disposed = false;
  return {
    scene,
    rts,
    camera: rts.camera,
    terrain: mesh,
    setSlabs: (nextTerrain, nextSlab) => {
      updateSlabs(mesh, nextTerrain, nextSlab);
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      unbindInput();
      scene.dispose();
    },
  };
}
