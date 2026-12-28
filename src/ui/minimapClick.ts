import type { Size } from "../shared/size";
import { minimapToWorld, type Point } from "./minimap";
import type { Dispose } from "./dom";

export interface MinimapGeometry {
  readonly map: Size;
  readonly minimap: Size;
}

const PRIMARY_BUTTON = 0;

function minimapPixel(element: HTMLElement, event: MouseEvent, minimap: Size): Point | null {
  const bounds = element.getBoundingClientRect();
  if (bounds.width <= 0 || bounds.height <= 0) return null;
  return {
    x: ((event.clientX - bounds.left) * minimap.width) / bounds.width,
    y: ((event.clientY - bounds.top) * minimap.height) / bounds.height,
  };
}

export function bindMinimapClick(
  element: HTMLElement,
  geometry: MinimapGeometry,
  onCell: (cell: Point) => void,
): Dispose {
  const lifetime = new AbortController();
  const onDown = (event: MouseEvent): void => {
    if (event.button !== PRIMARY_BUTTON) return;
    const pixel = minimapPixel(element, event, geometry.minimap);
    if (pixel) onCell(minimapToWorld(pixel, geometry.map, geometry.minimap));
  };
  element.addEventListener("mousedown", onDown, { signal: lifetime.signal });
  return () => {
    lifetime.abort();
  };
}
