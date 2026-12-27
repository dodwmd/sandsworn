import { renderMinimap, type MinimapInput, type Size } from "./minimap";

export type MinimapFrame = Pick<MinimapInput, "fog" | "entities" | "viewerOwner" | "ownerColors">;

export interface MinimapView {
  update(frame: MinimapFrame): void;
}

export function createMinimapView(
  canvas: HTMLCanvasElement,
  map: Size,
  terrain: Uint8Array,
): MinimapView {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("minimap canvas has no 2d context");
  canvas.width = map.width;
  canvas.height = map.height;
  return {
    update(frame) {
      const pixels = renderMinimap({ map, size: map, terrain, ...frame });
      const image = context.createImageData(map.width, map.height);
      image.data.set(pixels);
      context.putImageData(image, 0, 0);
    },
  };
}
