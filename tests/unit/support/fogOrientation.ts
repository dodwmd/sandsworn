import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { Scene } from "@babylonjs/core/scene";
import { vi } from "vitest";
import { EXPLORED_ALPHA, HIDDEN_ALPHA, VISIBLE_ALPHA } from "../../../src/render/fog";
import { createFogLayer } from "../../../src/render/fogLayer";
import { EXPLORED, HIDDEN, VISIBLE } from "../../../src/shared/fogState";
import type { Size } from "../../../src/shared/size";

export const ORIENTATION_MAP: Size = { width: 5, height: 3 };

const ALPHA_OF: Record<number, number> = {
  [HIDDEN]: HIDDEN_ALPHA,
  [EXPLORED]: EXPLORED_ALPHA,
  [VISIBLE]: VISIBLE_ALPHA,
};

function asymmetricVis({ width, height }: Size): Uint8Array {
  const vis = new Uint8Array(width * height).fill(HIDDEN);
  vis[width - 1] = EXPLORED;
  vis[(height - 1) * width] = VISIBLE;
  vis[height * width - 1] = EXPLORED;
  return vis;
}

export interface CornerTexel {
  readonly cell: { x: number; y: number };
  readonly expectedAlpha: number;
  readonly uploadedAlpha: number;
}

export interface FogOrientation {
  readonly corners: CornerTexel[];
  readonly invertY: boolean;
  readonly uploadedLength: number;
}

export function fogOrientation(scene: Scene, size: Size = ORIENTATION_MAP): FogOrientation {
  const update = vi.spyOn(RawTexture.prototype, "update");
  const vis = asymmetricVis(size);
  createFogLayer(scene, size).update(vis);
  const uploaded = update.mock.calls.at(-1)?.[0] as Uint8ClampedArray;
  const mesh = scene.getMeshByName("fog");
  const positions = Array.from(mesh?.getVerticesData(VertexBuffer.PositionKind) ?? []);
  const uvs = Array.from(mesh?.getVerticesData(VertexBuffer.UVKind) ?? []);
  const texture = mesh?.material?.getActiveTextures()[0];
  const invertY = texture instanceof Texture && texture.invertY;
  const corners = [0, 1, 2, 3].map((i) => {
    const cell = {
      x: Math.min(positions[i * 3], size.width - 1),
      y: Math.min(positions[i * 3 + 2], size.height - 1),
    };
    const column = Math.round(uvs[i * 2] * (size.width - 1));
    const v = invertY ? 1 - uvs[i * 2 + 1] : uvs[i * 2 + 1];
    const row = Math.round(v * (size.height - 1));
    return {
      cell,
      expectedAlpha: ALPHA_OF[vis[cell.y * size.width + cell.x]],
      uploadedAlpha: uploaded[(row * size.width + column) * 4 + 3],
    };
  });
  return { corners, invertY, uploadedLength: uploaded.length };
}
